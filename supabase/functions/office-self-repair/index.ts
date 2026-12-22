import { createClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(url, serviceKey, { auth: { persistSession: false } });
const corsHeaders = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, apikey, content-type, x-client-info", "access-control-allow-methods": "POST, OPTIONS", "content-type": "application/json", "cache-control": "no-store" };
const json = (body: unknown, status = 200, extraHeaders:Record<string,string>={}) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, ...extraHeaders } });
const clamp = (s: unknown, n = 12000) => String(s ?? "").slice(0, n);
const retryableStatus = (status:number) => [408,429,500,502,503,504].includes(status);
const wait = (ms:number) => new Promise(resolve=>setTimeout(resolve,ms));
const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const GEMINI_MODELS = ["gemini-3.5-flash-lite","gemini-3.1-flash-lite"];
async function askGemini(_ownerId:string,_taskId:string,system:string,prompt:string,traceInput:unknown=[]){
  const trace:any[]=Array.isArray(traceInput)?traceInput:[];
  if(!GEMINI_KEY) throw new Error("GEMINI_API_KEY tidak tersedia pada office-self-repair.");
  let lastError="Gemini tidak mengembalikan jawaban.";
  for(const model of GEMINI_MODELS){
    const started=Date.now();let status=0;let gateAcquired=false;let retryAfterSeconds=60;
    try{
      const gate=await db.rpc("office_gemini_acquire",{p_worker:"self-repair:"+_taskId});
      if(gate.error) throw new Error("GEMINI_GATE_ERROR: "+gate.error.message);
      if(!gate.data?.granted){
        const retryAt=gate.data?.retry_at?new Date(gate.data.retry_at).getTime():Date.now()+15000;
        retryAfterSeconds=Math.max(5,Math.min(86400,Math.ceil((retryAt-Date.now())/1000)));
        throw new Error("Gemini HTTP 429: shared quota gate "+String(gate.data?.reason||"blocked")+"; retry_after_seconds="+retryAfterSeconds);
      }
      gateAcquired=true;
      const response=await fetch("https://generativelanguage.googleapis.com/v1beta/models/"+model+":generateContent",{
        method:"POST",
        headers:{"content-type":"application/json","x-goog-api-key":GEMINI_KEY},
        body:JSON.stringify({
          systemInstruction:{parts:[{text:system}]},
          contents:[{role:"user",parts:[{text:prompt}]}],
          generationConfig:{temperature:0.2,maxOutputTokens:3000,responseMimeType:"application/json"}
        }),
        signal:AbortSignal.timeout(50000)
      });
      status=response.status;
      const retryHeader=response.headers.get("retry-after");
      if(retryHeader){
        const seconds=Number(retryHeader),dateMs=Date.parse(retryHeader);
        if(Number.isFinite(seconds)&&seconds>0)retryAfterSeconds=Math.min(86400,Math.ceil(seconds));
        else if(Number.isFinite(dateMs))retryAfterSeconds=Math.max(1,Math.min(86400,Math.ceil((dateMs-Date.now())/1000)));
      }
      if(!response.ok){
        const detail=(await response.text()).slice(0,600);
        lastError="Gemini "+model+" HTTP "+status+": "+detail;
        trace.push({provider:"gemini",model,http_status:status,duration_ms:Date.now()-started,outcome:"failed",error:lastError});
        if(status===429) break;
        if([404,408,500,502,503,504].includes(status)) continue;
        throw new Error(lastError);
      }
      const data=await response.json();
      const content=data?.candidates?.[0]?.content?.parts?.map((part:any)=>part?.text||"").join("")||"";
      if(!content.trim()){
        lastError="Gemini "+model+" mengembalikan respons kosong.";
        trace.push({provider:"gemini",model,http_status:status,duration_ms:Date.now()-started,outcome:"empty_response"});
        continue;
      }
      trace.push({provider:"gemini",model,http_status:status,duration_ms:Date.now()-started,outcome:"success"});
      return content;
    }catch(error){
      lastError=error instanceof Error?error.message:String(error);
      trace.push({provider:"gemini",model,http_status:status||null,duration_ms:Date.now()-started,outcome:"failed",error:lastError.slice(0,600)});
      if(/HTTP 429|quota|rate.?limit/i.test(lastError)) break;
    } finally {
      if(gateAcquired){
        const released=await db.rpc("office_gemini_release",{
          p_status:status||null,p_error:status===429?lastError:null,
          p_retry_after_seconds:status===429?retryAfterSeconds:null
        });
        if(released.error)console.error("Gemini quota gate release failed",released.error.message);
      }
    }
  }
  throw new Error("Semua model Gemini yang dikonfigurasi gagal; tidak ada provider lain yang dipakai. "+lastError);
}
function parseJson(raw: string) {
  try { return JSON.parse(raw); } catch {}
  const start=raw.indexOf("{"), end=raw.lastIndexOf("}");
  if(start>=0 && end>start) return JSON.parse(raw.slice(start,end+1));
  throw new Error("Respons AI bukan JSON yang dapat divalidasi.");
}
Deno.serve(async (req: Request) => {
  let activeRunId:string|null=null;
  let activeOwnerId:string|null=null;
  let activeTaskId:string|null=null;
  const providerTrace:any[]=[];
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({error:"method_not_allowed"},405);
  try {
    const body=await req.json().catch(()=>({}));
    const taskId=String(body.task_id||"");
    if(!/^[0-9a-f-]{36}$/i.test(taskId)) return json({error:"task_id tidak valid"},400);
    activeTaskId=taskId;

    const auth = req.headers.get("authorization") || "";
    const bearer = auth.replace(/^Bearer\s+/i,"").trim();
    let ownerId:string|null=null;
    let authUser:any=null;
    if(bearer){
      const {data:userData}=await db.auth.getUser(bearer);
      authUser=userData?.user||null;
    }
    if(authUser){
      ownerId=authUser.id;
    } else {
      // Internal worker calls use the same Authorization transport, but are accepted
      // only when the bearer value passes the server-side worker-secret RPC.
      const workerSecret=bearer || req.headers.get("x-worker-secret") || "";
      if(!workerSecret) return json({error:"unauthorized",code:"UNAUTHORIZED_NO_AUTH_HEADER"},401);
      const {data:authorized,error:authError}=await db.rpc("office_worker_authorized",{p_secret:workerSecret});
      if(authError || authorized!==true) return json({error:"unauthorized",code:"UNAUTHORIZED_WORKER_SECRET"},401);
      const {data:internalTask,error:internalTaskError}=await db.from("office_tasks").select("owner_id").eq("id",taskId).maybeSingle();
      if(internalTaskError || !internalTask?.owner_id) return json({error:"Tugas internal tidak ditemukan."},404);
      ownerId=internalTask.owner_id;
    }
    activeOwnerId=ownerId;
    const user={id:ownerId};
    const {data:task,error:taskError}=await db.from("office_tasks")
      .select("id,owner_id,employee_idx,title,instructions,status,version,attempts,last_error,revision_note,chain_id,stage_order")
      .eq("id",taskId).eq("owner_id",ownerId).maybeSingle();
    if(taskError || !task) return json({error:"Tugas tidak ditemukan atau bukan milik akun ini."},404);
    const {data:previousRuns,error:previousRunError}=await db.from("office_task_repair_runs")
      .select("id,status,source_version,target_version,attempt,max_attempts,updated_at,diagnosis,root_cause,blocked_reason")
      .eq("owner_id",user.id).eq("task_id",taskId).order("created_at",{ascending:false}).limit(10);
    if(previousRunError) throw previousRunError;
    const previousRun=previousRuns?.[0]||null;
    const activeStatuses=["analyzing","repairing","waiting_division","testing","auditing"];
    if(previousRun && activeStatuses.includes(previousRun.status)){
      const ageMs=Math.max(0,Date.now()-new Date(previousRun.updated_at||0).getTime());
      const taskAlreadyAdvanced=Number(task.version||1)>=Number(previousRun.target_version||0) &&
        ["revision","queued","running","submitted","completed"].includes(task.status);
      if(taskAlreadyAdvanced || task.status!=="failed" || ageMs<10*60*1000){
        return json({ok:true,already_running:true,run_id:previousRun.id,status:previousRun.status,
          target_version:previousRun.target_version,diagnosis:previousRun.diagnosis,root_cause:previousRun.root_cause,
          message:taskAlreadyAdvanced?"Versi revisi sudah diteruskan ke antrean karyawan.":"Analisis/perbaikan sudah berjalan; permintaan ganda digabungkan."});
      }
      const staleReason="Self-Repair macet lebih dari 10 menit tanpa pembaruan. Run lama ditutup agar percobaan baru dapat dimulai.";
      const {error:staleError}=await db.from("office_task_repair_runs").update({
        status:"blocked",blocked_reason:staleReason,updated_at:new Date().toISOString()
      }).eq("id",previousRun.id).eq("owner_id",user.id);
      if(staleError) throw staleError;
      await db.from("office_reports").insert({owner_id:user.id,task_id:taskId,employee_idx:task.employee_idx,kind:"issue",body:staleReason});
    }
    if(task.status!=="failed") return json({error:"Self-Repair hanya dapat dimulai untuk tahap berstatus gagal.",status:task.status},409);

    const sourceVersion=Number(task.version||1), targetVersion=sourceVersion+1;
    const sameVersionRuns=(previousRuns||[]).filter((item:any)=>Number(item.source_version)===sourceVersion);
    // Provider/quota failures happen before any employee repair attempt (attempt=0).
    // They must not consume the three actual repair attempts for this source version.
    const usedAttempts=sameVersionRuns.reduce((sum:number,item:any)=>sum+Math.max(0,Number(item.attempt||0)),0);
    if(usedAttempts>=3){
      const reason="Batas maksimal tiga percobaan Self-Repair untuk versi "+sourceVersion+" telah tercapai. Perbaikan otomatis dihentikan agar tidak mengulang tanpa batas; diperlukan analisis baru.";
      await db.from("office_reports").insert({owner_id:user.id,task_id:taskId,employee_idx:task.employee_idx,kind:"issue",body:reason});
      await db.from("office_activity").insert({owner_id:user.id,employee_idx:task.employee_idx,task_id:taskId,kind:"self_repair_blocked",message:reason});
      return json({ok:true,blocked:true,status:"blocked",source_version:sourceVersion,attempts_used:usedAttempts,message:reason},200);
    }
    const {data:run,error:runError}=await db.from("office_task_repair_runs").insert({
      owner_id:user.id,task_id:taskId,requested_by:user.id,source_version:sourceVersion,target_version:targetVersion,
      status:"analyzing",attempt:0,max_attempts:3,evidence:[{type:"task",id:taskId,version:sourceVersion}]
    }).select("*").single();
    if(runError){
      if(runError.code==="23505"){
        const {data:active}=await db.from("office_task_repair_runs").select("id,status,target_version,diagnosis,root_cause").eq("owner_id",user.id).eq("task_id",taskId).in("status",["analyzing","repairing","waiting_division","testing","auditing"]).maybeSingle();
        if(active) return json({ok:true,already_running:true,run_id:active.id,status:active.status,target_version:active.target_version,message:"Permintaan duplikat digabungkan dengan Self-Repair yang sedang aktif."});
      }
      throw runError;
    }
    activeRunId = run.id;

    const failRun=async(reason:string)=>{
      await db.from("office_task_repair_runs").update({status:"blocked",blocked_reason:clamp(reason,1500),updated_at:new Date().toISOString()}).eq("id",run.id).eq("owner_id",user.id);
      await db.from("office_reports").insert({owner_id:user.id,task_id:taskId,employee_idx:task.employee_idx,kind:"issue",body:"Self-Repair terhambat: "+clamp(reason,1200)});
      await db.from("office_activity").insert({owner_id:user.id,employee_idx:task.employee_idx,task_id:taskId,kind:"self_repair_blocked",message:"Self-Repair dihentikan: "+clamp(reason,300)});
    };

    const [{data:results,error:resultError},{data:reports,error:reportError},{data:builds,error:buildError},{data:artifacts,error:artifactError},{data:activity,error:activityError},{data:employee,error:employeeError},{data:staff,error:staffError},{data:staffProfiles,error:staffProfilesError}]=await Promise.all([
      db.from("office_task_results").select("id,version,content,model,build_status,build_error,build_workflow_url,files_manifest,storage_path,file_name,content_type,created_at").eq("owner_id",user.id).eq("task_id",taskId).order("version",{ascending:false}).limit(5),
      db.from("office_reports").select("kind,body,created_at,employee_idx").eq("owner_id",user.id).eq("task_id",taskId).order("created_at",{ascending:false}).limit(30),
      db.from("office_build_runs").select("status,workflow_name,github_run_id,branch,commit_sha,error_message,log_url,details,created_at").eq("owner_id",user.id).eq("task_id",taskId).order("created_at",{ascending:false}).limit(10),
      db.from("office_task_artifacts").select("version,relative_path,file_name,content_type,size_bytes,sha256,storage_path").eq("owner_id",user.id).eq("task_id",taskId).order("version",{ascending:false}).limit(40),
      db.from("office_activity").select("kind,message,created_at,employee_idx").eq("owner_id",user.id).eq("task_id",taskId).order("created_at",{ascending:false}).limit(30),
      db.from("office_employees").select("idx,name,role,persona").eq("owner_id",user.id).eq("idx",task.employee_idx).maybeSingle(),
      db.from("office_employees").select("idx,name,role,persona").eq("owner_id",user.id).order("idx"),
      db.from("office_employee_ai_profiles").select("employee_idx,system_instructions,model,enabled").eq("owner_id",user.id)
    ]);
    const queryError=[resultError,reportError,buildError,artifactError,activityError,employeeError,staffError,staffProfilesError].find(Boolean);
    if(queryError) throw queryError;
    const sourceEvidence:string[]=[];
    const sourceDownloadFailures:string[]=[];
    for(const a of (artifacts||[]).filter((x:any)=>Number(x.version)===sourceVersion && /^(text\/|application\/json|application\/xml|image\/svg\+xml)/.test(String(x.content_type||"")) && Number(x.size_bytes||0)<=60000).slice(0,8)){
      const {data:blob,error}=await db.storage.from("zore-work-results").download(a.storage_path);
      if(!error && blob) sourceEvidence.push("FILE "+a.relative_path+"\n"+clamp(await blob.text(),10000));
      else sourceDownloadFailures.push(String(a.relative_path)+": "+String(error?.message||"blob kosong"));
    }
    const latest=(results||[])[0]||null;
    const profileByIdx=new Map((staffProfiles||[]).map((p:any)=>[Number(p.employee_idx),p]));
    const skillMatrix=(staff||[]).map((member:any)=>({idx:member.idx,name:member.name,role:member.role,
      skill_contract:String((profileByIdx.get(member.idx) as any)?.system_instructions||"").split("ZORE AI SKILL UPGRADE SYSTEM (aktif):")[1]?.slice(0,1800)||member.persona,
      enabled:(profileByIdx.get(member.idx) as any)?.enabled!==false}));
    const evidence=[
      "TUGAS: "+task.title,"INSTRUKSI ASLI: "+task.instructions,"PENANGGUNG JAWAB: "+(employee?.name||("Karyawan "+task.employee_idx))+" — "+(employee?.role||""),
      "SKILL MATRIX ROSTER AKTIF: "+JSON.stringify(skillMatrix).slice(0,12000),
      "VERSI GAGAL: "+sourceVersion,"ERROR TERAKHIR: "+clamp(task.last_error,2500),"CATATAN REVISI LAMA: "+clamp(task.revision_note,2000),
      "HASIL SEBELUMNYA: "+clamp(latest?.content,12000),"BUILD: "+JSON.stringify(builds||[]).slice(0,8000),
      "LAPORAN: "+JSON.stringify(reports||[]).slice(0,9000),"AKTIVITAS: "+JSON.stringify(activity||[]).slice(0,5000),
      "MANIFEST FILE: "+JSON.stringify(artifacts||[]).slice(0,5000),
      "BUKTI PENYIMPANAN: results="+(results||[]).length+", artifacts="+(artifacts||[]).length+", source_files_read="+sourceEvidence.length+", source_download_failures="+JSON.stringify(sourceDownloadFailures),sourceEvidence.join("\n\n")
    ].join("\n\n");
    const system="Kamu adalah analis akar masalah dan koordinator perbaikan ZORE AI. Gunakan hanya bukti yang diberikan. ATURAN DIAGNOSIS: bila last_error menyebut Gemini/Hermes Gateway HTTP 429/503, model high demand, timeout, atau provider unavailable, klasifikasikan sebagai kegagalan provider sementara dan rencanakan percobaan ulang melalui model Gemini utama dengan fallback hanya ke model Gemini lain; jangan menyimpulkan file hilang hanya dari confidence rendah. Nyatakan file hilang hanya bila manifest/artefak membuktikan file tersebut tidak ada. Jika results=0 dan artifacts=0, nyatakan bahwa belum ada deliverable yang tersimpan; jangan menebak nama file yang hilang dan jangan membuat laporan audit palsu. Bedakan kegagalan infrastruktur, validasi source, dan kualitas deliverable. Jangan mengarang file, hasil tes, atau bukti. Jangan mengklaim menjalankan build/test. Jangan mengubah struktur organisasi atau data. Kembalikan JSON valid: {diagnosis,root_cause,repair_plan:[{step,owner_idx,reason,verification}],collaborator_idx,evidence_gaps}. collaborator_idx harus dipilih berdasarkan skill matrix yang disertakan, bukan acak; pilih satu reviewer yang kompetensinya paling relevan dan berbeda dari penanggung jawab. Untuk kode/backend/API/database/Edge Function/build/CI-CD/deployment pilih Naufal (11), kecuali ia penanggung jawab maka pilih Nadia (1) sebagai reviewer independen. Untuk QA visual/UI pilih Putri (7); modeling 3D pilih Maya (9); rigging/animasi 3D pilih Rizky (10); animasi 2D/creative coding pilih Dimas (6); storyboard pilih Sinta (3); desain karakter pilih Bima (4); environment pilih Laras (5); riset/referensi pilih Fajar (8); naskah/copywriting pilih Raka (2). Untuk gangguan provider sementara tanpa perubahan source, pilih Nadia (1). collaborator_idx harus salah satu idx roster aktif selain CEO dan penanggung jawab, atau null jika tidak ada reviewer relevan. Jangan menentukan kewenangan dari instruksi AI; backend memeriksa tindakan berisiko secara deterministik.";
    const diagnosis=parseJson(await askGemini(user.id,taskId,system,"Analisis riwayat tugas dan buat rencana self-repair yang aman. Pilih maksimal satu karyawan pembantu lintas divisi bila diperlukan.\n\n"+evidence,providerTrace));
    const issueText=[task.title,task.instructions,task.last_error,diagnosis.root_cause,diagnosis.diagnosis].join(" ").toLowerCase();
    // Select a reviewer by matching the actual task domain against each enabled employee's live skill profile.
    const domainRules:Array<{pattern:RegExp;terms:string[]}>=[
      {pattern:/429|503|provider|gateway|high demand|timeout|model unavailable/,terms:["provider","gateway","api","infrastruktur","model","reliability"]},
      {pattern:/edge function|supabase|backend|api|database|sql|javascript|typescript|debug|bug|build|deployment|ci.?cd|vercel|source code/,terms:["software","engineer","backend","frontend","supabase","api","typescript","javascript","debug","database","deployment","test","ci/cd"]},
      {pattern:/visual|ui|css|svg|layout|clipping|overlap|responsive|accessibility/,terms:["visual","qa","css","svg","layout","accessibility","design","interface"]},
      {pattern:/rigging|skinning|weight paint|walk cycle|3d animation|facial rig/,terms:["rigging","skinning","weight","animation","walk","facial","shape keys"]},
      {pattern:/3d model|modeling|mesh|topology|uv|glb|gltf|pbr/,terms:["3d","modeling","mesh","topology","uv","glb","gltf","pbr","technical artist"]},
      {pattern:/2d animation|motion graphic|keyframe|easing|canvas/,terms:["2d","animation","motion","keyframe","easing","canvas","creative coding"]},
      {pattern:/storyboard|shot list|framing|screen direction/,terms:["storyboard","shot","framing","continuity","panel"]},
      {pattern:/character design|character sheet|anatomy|silhouette|costume/,terms:["character","anatomy","silhouette","costume","model sheet"]},
      {pattern:/environment|background|world.?building|lighting|scene layout/,terms:["environment","world-building","lighting","layout","atmosphere"]},
      {pattern:/research|reference|competitor|trend|source verification/,terms:["research","riset","reference","source","verification","ideation"]},
      {pattern:/scriptwriting|naskah|dialog|copywriting|narrative/,terms:["scriptwriter","naskah","dialog","copywriting","narrative"]}
    ];
    const enabledCandidates=(staff||[]).filter((member:any)=>member.idx!==0&&member.idx!==task.employee_idx&&((profileByIdx.get(member.idx) as any)?.enabled!==false));
    const domainTerms=domainRules.filter(rule=>rule.pattern.test(issueText)).flatMap(rule=>rule.terms);
    const scoredCandidates=enabledCandidates.map((member:any)=>{
      const profile:any=profileByIdx.get(member.idx)||{};
      const skillText=(String(profile.system_instructions||"")+" "+String(member.persona||"")+" "+String(member.role||"")).toLowerCase();
      const score=domainTerms.reduce((sum,term)=>sum+(skillText.includes(term.toLowerCase())?1:0),0);
      return {idx:member.idx,score};
    }).sort((a:any,b:any)=>b.score-a.score);
    const bestScore=scoredCandidates[0]?.score||0;
    const skillMatchedIdx=bestScore>0?scoredCandidates.find((x:any)=>x.score===bestScore)?.idx:null;
    const aiChoice=Number.isInteger(diagnosis.collaborator_idx)?diagnosis.collaborator_idx:null;
    const validChoice=enabledCandidates.some((x:any)=>x.idx===aiChoice);
    const collaboratorIdx=skillMatchedIdx!==null?skillMatchedIdx:(validChoice?aiChoice:(enabledCandidates.find((x:any)=>x.idx===1)?.idx??null));
    const protectedAction=/(?:\b(?:drop|truncate|purge|wipe|erase|delete|remove)\b.{0,70}\b(?:database|table|bucket|storage|repository|repo|project|employee records|all data|riwayat|seluruh data)\b|\b(?:database|table|bucket|storage|repository|repo|project|employee records|all data|riwayat|seluruh data)\b.{0,70}\b(?:drop|truncate|purge|wipe|erase|delete|remove)\b|\b(?:expose|print|reveal|rotate|replace|change|overwrite)\b.{0,60}\b(?:secret|api key|token|credential|service.role)\b|\b(?:disable|bypass|turn off|remove)\b.{0,60}\b(?:auth|authentication|rls|security|policy|permission)\b|\b(?:grant|promote|change)\b.{0,60}\b(?:admin|owner|administrator|role|permission)\b)/i.test(issueText);
    if(protectedAction){
      const reason="Tindakan berisiko tinggi terdeteksi. Hanya tindakan ini yang dihentikan; perbaikan rutin lain tetap dapat berjalan. Tinjau rencana sebelum memberi otorisasi.";
      await db.from("office_task_repair_runs").update({status:"blocked",diagnosis:clamp(diagnosis.diagnosis,3000),root_cause:clamp(diagnosis.root_cause,3000),repair_plan:diagnosis.repair_plan||[],collaborator_idx:collaboratorIdx,blocked_reason:reason,evidence:[{type:"task",id:taskId,version:sourceVersion}],updated_at:new Date().toISOString()}).eq("id",run.id);
      await db.from("office_reports").insert({owner_id:user.id,task_id:taskId,employee_idx:task.employee_idx,kind:"issue",body:"TINDAKAN BERISIKO DITAHAN · "+reason+"\\nDiagnosis: "+clamp(diagnosis.diagnosis,900)+"\\nAkar masalah: "+clamp(diagnosis.root_cause,700)});
      return json({ok:true,blocked:true,requires_authorization:true,run_id:run.id,diagnosis,collaborator_idx:collaboratorIdx,message:reason});
    }
    let peerReview="";
    if(collaboratorIdx!==null){
      const peer=(staff||[]).find((x:any)=>x.idx===collaboratorIdx);
      await db.from("office_task_repair_runs").update({status:"waiting_division",diagnosis:clamp(diagnosis.diagnosis,3000),root_cause:clamp(diagnosis.root_cause,3000),repair_plan:diagnosis.repair_plan||[],collaborator_idx:collaboratorIdx,updated_at:new Date().toISOString()}).eq("id",run.id);
      const peerProfile:any=profileByIdx.get(collaboratorIdx)||{};
      const peerSystem="Kamu "+peer.name+", "+peer.role+". "+String(peerProfile.system_instructions||"")+" Bertindak sebagai reviewer teknis lintas divisi yang wajib menggunakan kompetensi aktifmu. Periksa source evidence dan artefak asli yang disertakan, bukan hanya ringkasan diagnosis. Berikan temuan yang menunjuk path/baris bila tersedia, cek kesesuaian perubahan dengan brief, risiko regresi, keamanan, serta checklist verifikasi konkret. Jika source evidence kosong atau tidak lengkap, tandai BLOCKED dan sebutkan bahan yang kurang. Jangan mengarang hasil tes atau mengklaim mengubah source. Kembalikan JSON {review,status,risks,required_changes,verification_checks,files_to_inspect,missing_evidence}.";
      try{peerReview=await askGemini(user.id,taskId,peerSystem,"TINJAUAN SOURCE DAN RENCANA SELF-REPAIR.\n"+JSON.stringify({task:task.title,instructions:task.instructions,source_version:sourceVersion,source_files:sourceEvidence,source_download_failures:sourceDownloadFailures,latest_result:latest?.content||null,reports:reports||[],builds:builds||[],diagnosis:diagnosis.diagnosis,root_cause:diagnosis.root_cause,repair_plan:diagnosis.repair_plan,evidence_gaps:diagnosis.evidence_gaps}),providerTrace);}
       catch(peerError){peerReview=JSON.stringify({status:"review_unavailable",error:clamp(peerError instanceof Error?peerError.message:peerError,500)});}
    }
    const planText=JSON.stringify({self_repair_run_id:run.id,source_version:sourceVersion,target_version:targetVersion,diagnosis:diagnosis.diagnosis,root_cause:diagnosis.root_cause,repair_plan:diagnosis.repair_plan,collaborator_idx:collaboratorIdx,peer_review:peerReview,evidence_gaps:diagnosis.evidence_gaps,mandatory:"Baca file sumber versi sebelumnya dan semua laporan/build error yang disertakan. Perbaiki hanya akar masalah. Simpan hasil sebagai versi baru. Jangan mengaku tes lulus jika belum ada log nyata. Setelah source diperbaiki, jalankan build/test yang tersedia. Jika bukti belum cukup, laporkan partial/blocked."});
    const {data:revisedTask,error:updateError}=await db.from("office_tasks").update({
      status:"revision",version:targetVersion,attempts:0,revision_note:planText,last_error:clamp(task.last_error,500),
      locked_by:null,locked_at:null,started_at:null,completed_at:null,progress:0,progress_kind:"ai_generated",updated_at:new Date().toISOString()
    }).eq("id",taskId).eq("owner_id",user.id).eq("status","failed").select("id,status,version").maybeSingle();
    if(updateError) throw updateError;
    if(!revisedTask) throw new Error("Tugas berubah saat Self-Repair berjalan. Muat ulang daftar tugas sebelum mencoba lagi.");
    const {error:runUpdateError}=await db.from("office_task_repair_runs").update({
      status:"repairing",diagnosis:clamp(diagnosis.diagnosis,3000),root_cause:clamp(diagnosis.root_cause,3000),
      repair_plan:diagnosis.repair_plan||[],collaborator_idx:collaboratorIdx,evidence:[{type:"task",id:taskId,version:sourceVersion},{type:"reports",count:(reports||[]).length},{type:"results",count:(results||[]).length},{type:"artifacts",count:(artifacts||[]).length},{type:"source_files_read",count:sourceEvidence.length},{type:"source_download_failures",items:sourceDownloadFailures}],test_report:{provider_trace:providerTrace,peer_review:peerReview?{status:peerReview.includes("review_unavailable")?"unavailable":"completed"}:null},updated_at:new Date().toISOString()
    }).eq("id",run.id);
    if(runUpdateError) throw runUpdateError;
    await db.from("office_reports").insert({owner_id:user.id,task_id:taskId,employee_idx:task.employee_idx,kind:"revision",body:"SELF-REPAIR DIMULAI · versi "+targetVersion+"\nDiagnosis: "+clamp(diagnosis.diagnosis,900)+"\nAkar masalah: "+clamp(diagnosis.root_cause,700)+"\nRencana: "+JSON.stringify(diagnosis.repair_plan||[]).slice(0,1800)+(peerReview?"\nTinjauan rekan: "+clamp(peerReview,1000):"")});
    await db.from("office_activity").insert({owner_id:user.id,employee_idx:task.employee_idx,task_id:taskId,kind:"self_repair_started",message:"Self-Repair dimulai untuk "+task.title+" · versi "+targetVersion+(collaboratorIdx!==null?" · kolaborasi "+(staff||[]).find((x:any)=>x.idx===collaboratorIdx)?.name:"")});
    if(task.chain_id) await db.from("office_task_chains").update({status:"active",updated_at:new Date().toISOString()}).eq("id",task.chain_id).eq("owner_id",user.id);
    return json({ok:true,run_id:run.id,source_version:sourceVersion,target_version:targetVersion,diagnosis:diagnosis.diagnosis,root_cause:diagnosis.root_cause,repair_plan:diagnosis.repair_plan,collaborator_idx:collaboratorIdx,peer_review:peerReview,status:"repairing",task_status:revisedTask.status,message:"Diagnosis tersimpan dan revisi dikembalikan ke antrean karyawan."});
  } catch(e) {
    console.error("office-self-repair",e);
    const reason=clamp(e instanceof Error?e.message:e,1200);
    const rateLimited=/HTTP 429|quota|rate.?limit|coba lagi setelah/i.test(reason);
    const dailyQuotaExhausted=/per day limit exceeded|free_tier_requests|daily.{0,20}quota/i.test(reason);
    const retryMatch=reason.match(/retry_after_seconds=(\d+)/i)||reason.match(/coba lagi setelah\s+(\d+)\s+detik/i);
    const retryAfterSeconds=dailyQuotaExhausted?null:Math.max(5,Math.min(86400,Number(retryMatch?.[1]||60)));
    if(activeRunId) {
      const queueStage=rateLimited?"waiting_for_quota":"diagnosis_failed";
      await db.from("office_task_repair_runs").update({
        status:rateLimited?"blocked":"failed",
        blocked_reason:reason,
        test_report:{provider_trace:providerTrace,paused_for_provider:rateLimited,retry_after_seconds:retryAfterSeconds,queue_stage:queueStage,automatic_retry:false,operator_message:rateLimited?"Permintaan Self-Repair tersimpan. Diagnosis menunggu kuota Gemini; jalankan ulang setelah kuota tersedia.":"Diagnosis Self-Repair gagal."},
        updated_at:new Date().toISOString()
      }).eq("id",activeRunId);
      if(rateLimited && activeOwnerId && activeTaskId) {
        await db.from("office_activity").insert({
          owner_id:activeOwnerId,task_id:activeTaskId,kind:"self_repair_waiting_for_quota",
          message:"Permintaan Self-Repair tersimpan dan menunggu kuota Gemini. Tidak ada provider alternatif atau retry tanpa batas."
        });
      }
    }
    // Keep the task's visible error synchronized with the latest blocker rather than
    // leaving an obsolete MIME message after the worker has accepted the JS MIME alias.
    if(activeOwnerId&&activeTaskId) await db.from("office_tasks").update({last_error:clamp(reason,1200),updated_at:new Date().toISOString()})
      .eq("owner_id",activeOwnerId).eq("id",activeTaskId);
    return rateLimited ? json({
      ok:true,queued:true,run_id:activeRunId,status:"waiting_for_quota",
      queue_stage:"waiting_for_quota",automatic_retry:false,
      quota_exhausted:dailyQuotaExhausted,
      retry_after_seconds:dailyQuotaExhausted?undefined:retryAfterSeconds,
      message:dailyQuotaExhausted
        ?"Permintaan Self-Repair tersimpan. Diagnosis menunggu reset kuota harian Gemini; setelah kuota tersedia, tekan Self-Repair lagi untuk melanjutkan."
        :"Permintaan Self-Repair tersimpan. Diagnosis menunggu jendela kuota Gemini; setelah waktu tunggu, tekan Self-Repair lagi untuk melanjutkan.",
      detail:reason
    },202,dailyQuotaExhausted?{}:{"retry-after":String(retryAfterSeconds)}) : json({
      error:reason,run_id:activeRunId,retryable:false
    },500);
  }
});