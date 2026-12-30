import "./styles.css";
import "./game-ui.css";
import "lenis/dist/lenis.css";
import "../office.css";
import { animate, hover, inView } from "motion";
import Lenis from "lenis";

/* Recover from stale Vite chunk references after a deployment.
   A single reload per 30 seconds lets the browser fetch the current HTML/manifest
   without creating an infinite reload loop on a genuine network outage. */
if(typeof window!=="undefined"){
  window.addEventListener("vite:preloadError",event=>{
    event.preventDefault();
    const key="zore-vite-preload-retry-at";
    let previous=0;
    try{previous=Number(sessionStorage.getItem(key)||0);}catch{}
    if(Date.now()-previous>30000){
      try{sessionStorage.setItem(key,String(Date.now()));}catch{}
      window.location.reload();
      return;
    }
    const notice=document.querySelector("#global-notice");
    if(notice){
      notice.textContent="Modul 3D gagal dimuat. Periksa koneksi lalu muat ulang halaman.";
      notice.className="notice error";
      notice.hidden=false;
    }
  });
}

import { supabase } from "./supabase.js";
import { EMPLOYEE_PROFILES, ORG_DEPARTMENTS, getCharacterState, getCollaborators } from "./employee-character-system.js";
import { buildEmployeeTaskBrief } from "./ai-agent-policy.js";
import { mountZoreCoinCenter } from "./zore-coin-center.js";

const app=document.querySelector("#app");
const prefersReducedMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches??false;
let zoreLenis=null;
function startZoreSmoothScroll(){
  if(prefersReducedMotion||zoreLenis)return;
  zoreLenis=new Lenis({autoRaf:true,anchors:true,smoothWheel:true,syncTouch:false,lerp:0.1});
}
// Lightweight depth parallax for the ZORE AI workspace.
const zoreParallaxSelector=".office-intro,.employee-card,.org-unit,.org-person,.activity-monitor,.work-card,.task-panel";
let zoreParallaxFrame=0;
function updateZoreParallax(){
  zoreParallaxFrame=0;
  if(prefersReducedMotion)return;
  const compact=window.matchMedia?.("(max-width: 760px)")?.matches??false;
  const nodes=app?.querySelectorAll?.(zoreParallaxSelector)||[];
  for(const el of nodes){
    const rect=el.getBoundingClientRect();
    if(rect.bottom < -120 || rect.top > window.innerHeight+120) continue;
    const center=rect.top+rect.height/2-window.innerHeight/2;
    const depth=el.matches(".office-intro")?0.035:el.matches(".activity-monitor,.task-panel")?0.012:0.018;
    const limit=compact?5:12;
    const offset=Math.max(-limit,Math.min(limit,-center*depth));
    el.style.setProperty("--zore-parallax-y",offset.toFixed(2)+"px");
  }
}
function requestZoreParallax(){
  if(!zoreParallaxFrame)zoreParallaxFrame=requestAnimationFrame(updateZoreParallax);
}
if(!prefersReducedMotion){
  window.addEventListener("scroll",requestZoreParallax,{passive:true});
  window.addEventListener("resize",requestZoreParallax,{passive:true});
}
const motionRevealSelector=".office-intro h2,.section-heading h2,.org-person,.org-unit,.team-stage,.work-card,.task-panel,.quick-task-helper,.activity-feed,.profile-panel";
const motionInitialized=new WeakSet();
function applyZoreMotion(root=document){
  if(prefersReducedMotion)return;
  const elements=[];
  if(root instanceof Element&&root.matches(motionRevealSelector))elements.push(root);
  root.querySelectorAll?.(motionRevealSelector).forEach(el=>elements.push(el));
  for(const el of elements){
    if(motionInitialized.has(el))continue;
    motionInitialized.add(el);
    const wordTargets=el.matches(".office-intro h2")?(()=>{
      const title=el.textContent.trim();
      const parts=title.split(/\s+/);
      el.setAttribute("aria-label",title);
      const spans=parts.map((word,index)=>{
        const span=document.createElement("span");
        span.className="motion-word";
        span.setAttribute("aria-hidden","true");
        span.textContent=word+(index<parts.length-1?" ":"");
        span.style.opacity="0";
        return span;
      });
      el.replaceChildren(...spans);
      return spans;
    })():null;
    if(!wordTargets){el.style.opacity="0";el.style.transform="translateY(18px)";}
    inView(el,()=>{
      if(wordTargets){
        wordTargets.forEach((word,index)=>animate(word,{opacity:[0,1],y:[14,0]},{duration:0.42,delay:index*0.075,ease:[0.22,1,0.36,1]}));
      }else{
        animate(el,{opacity:[0,1],y:[18,0]},{duration:0.52,ease:[0.22,1,0.36,1]});
      }
    },{amount:0.12});
    if(el.matches(".org-person,.team-stage,.work-card,.quick-task-helper")){
      hover(el,()=>{
        const effect=animate(el,{filter:"brightness(1.07)"},{duration:0.18,ease:"ease-out"});
        return ()=>effect.cancel();
      });
    }
  }
}
const zoreMotionObserver=new MutationObserver(records=>{
  for(const record of records){
    for(const node of record.addedNodes){
      if(node.nodeType===Node.ELEMENT_NODE)applyZoreMotion(node);
    }
  }
  requestZoreParallax();
});
if(app){
  zoreMotionObserver.observe(app,{childList:true,subtree:true});
  applyZoreMotion(app);
  requestZoreParallax();
}
const OWNER_EMAIL="rendareza83@gmail.com";

let currentUser=null, officeData={tasks:[],reports:[],activity:[]}, resultRows=[], repairRuns=[], resultArchive={files:[],loaded:false,error:null}, selectedEmployee=EMPLOYEE_PROFILES[0], syncTimer=null;
let googleNotebookAccessToken=null, notebookAutoSyncPaused=false, activeTaskFilter="queue", activeTaskPage=1;
supabase?.auth.onAuthStateChange((event,session)=>{if(session?.provider_token)googleNotebookAccessToken=session.provider_token;if(event==="SIGNED_OUT")googleNotebookAccessToken=null;});
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=v=>v?new Date(v).toLocaleString("id-ID",{dateStyle:"short",timeStyle:"short"}):"—";
const employeeByIdx=idx=>EMPLOYEE_PROFILES.find(e=>e.idx===Number(idx));
const statusLabel={queued:"Dalam antrean",in_progress:"Sedang dikerjakan",submitted:"Menunggu pemeriksaan",revision:"Perlu revisi",approved:"Disetujui",failed:"Gagal"};
function taskStatusLabel(task){
  const status=task.status||"queued";
  const latest=resultRows.filter(r=>String(r.task_id)===String(task.id)).sort((a,b)=>Number(b.version)-Number(a.version))[0];
  if(latest?.build_status==="failed"&&["revision","failed"].includes(status))return "Build gagal · perlu perbaikan";
  if(status!=="submitted")return statusLabel[status]||status;
  if(!task.chain_id||Number(task.stage_order||0)===0)return "Menunggu persetujuan awal";
  if(Number(task.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(task.title||""))return "Menunggu pemeriksaan akhir";
  return "Diserahkan · lanjut otomatis";
}
function showNotice(message,type="info"){
  const el=document.querySelector("#global-notice"); if(el){el.textContent=message;el.className="notice "+type;el.hidden=false;}
}
function renderAuth(message=""){
  app.innerHTML=`<main class="auth-shell"><section class="auth-card"><div class="auth-brand">ZORE <span>AI</span></div><p class="eyebrow">WORKFORCE MANAGEMENT</p><h1>Masuk ke kantor ZORE AI</h1><p class="auth-copy">Masuk menggunakan akun Google pemilik yang sudah ditetapkan untuk ZORE AI. Jangan membuat akun baru dengan email lain karena data perusahaan hanya dapat dibuka oleh anggota yang berwenang.</p><div class="auth-actions"><button class="primary" id="google-login" type="button">Masuk dengan Google</button></div><p id="auth-message" class="auth-message" role="status" aria-live="polite">${esc(message)}</p><p class="auth-foot">Akses kantor dan data karyawan diperiksa oleh server. Akun Google yang belum diberi peran CEO/anggota tidak akan memperoleh akses. Seluruh 12 profil karyawan dan data pekerjaan tetap terjaga; halaman login tidak membuat ulang data perusahaan.</p></section></main>`;
  document.querySelector("#google-login").addEventListener("click",async()=>{
    const button=document.querySelector("#google-login");
    const message=document.querySelector("#auth-message");
    button.disabled=true;button.textContent="Menghubungkan ke Google…";message.textContent="";
    const {error}=await supabase.auth.signInWithOAuth({
      provider:"google",
      options:{redirectTo:window.location.origin,queryParams:{login_hint:OWNER_EMAIL,prompt:"select_account"}}
    });
    if(error){message.textContent="Login Google gagal: "+error.message;button.disabled=false;button.textContent="Masuk dengan Google";}
  });
}
function renderOrganization(){
  const card=id=>{
    const e=EMPLOYEE_PROFILES.find(x=>x.id===id);
    if(!e)return "";
    const manager=e.reportsTo?EMPLOYEE_PROFILES.find(x=>x.id===e.reportsTo):null;
    const relation=manager?`Melapor langsung kepada ${manager.name}`:e.level===0?"Pimpinan tertinggi · keputusan akhir":"Belum ada atasan yang ditetapkan";
    return `<article class="org-person level-${e.level}" style="--accent:${e.accent}" data-employee-id="${e.id}">
      <span class="org-dept">${esc(e.department)}</span>
      <strong>${esc(e.name)}</strong>
      <span>${esc(e.title)}</span>
      <small>${esc(relation)}</small>
      <span class="org-ai-chip">AI inti · Gemini</span>
      <button type="button" data-org-profile="${e.id}">Lihat profil & AI</button>
    </article>`;
  };
  const departments=ORG_DEPARTMENTS.filter(d=>!["Direksi","Manajemen Operasional"].includes(d.name));
  const specialistProfiles=EMPLOYEE_PROFILES.filter(e=>e.level>=2&&e.workEligible!==false);
  const assignedIds=new Set(departments.flatMap(d=>d.members));
  const unassigned=specialistProfiles.filter(e=>!assignedIds.has(e.id));
  if(unassigned.length)departments.push({name:"Belum Dikelompokkan",description:"Karyawan spesialis yang belum memiliki unit khusus",members:unassigned.map(e=>e.id)});
  const specialistIds=new Set(specialistProfiles.map(e=>e.id));
  const manager=EMPLOYEE_PROFILES.find(e=>e.id==="office-employee-1");
  return `<section class="org-section">
    <div class="section-heading"><div><span>ORGANIZATION CHART</span><h2>Struktur Organisasi Karyawan</h2></div><span>${EMPLOYEE_PROFILES.length} PROFIL · ${specialistProfiles.length+2} PERSONEL DALAM SUSUNAN KERJA · ${departments.length} DIVISI</span></div>
    <p class="org-structure-note">Garis komando: Direktur Utama menetapkan arah dan keputusan akhir. Manajer Kreatif mengoordinasikan personel yang masuk susunan kerja, membagi pekerjaan, memeriksa hasil, lalu melaporkan hasil akhir. Satu profil karyawan tetap tersimpan di roster tetapi tidak menerima penugasan baru.</p>
    <div class="org-tree">
      <div class="org-top">${card("office-employee-0")}</div>
      <div class="org-connector" aria-hidden="true"></div>
      <div class="org-manager">
        <div class="org-tier-label">MANAJEMEN OPERASIONAL · 1 ORANG</div>
        ${card("office-employee-1")}
      </div>
      <div class="org-connector" aria-hidden="true"></div>
      <div class="org-departments">${departments.map(d=>{
        const members=d.members.filter(id=>specialistIds.has(id));
        return `<div class="org-unit"><h3>${esc(d.name)}</h3><p>${esc(d.description)}</p><span class="org-unit-count">${members.length} anggota</span><div>${members.map(card).join("")}</div></div>`;
      }).join("")}</div>
    </div>
    <p class="org-structure-footnote">Setiap kartu membuka profil, keahlian, atasan langsung, rekan kolaborasi, kepribadian, serta AI dan toolchain jabatan tersebut.</p>
  </section>`;
}
const EMPLOYEE_AI_TOOLS = {
  "CEO":["Gemini untuk analisis strategi, evaluasi, dan keputusan"],
  "AI Creative Manager":["Gemini untuk perencanaan, pembagian tugas, dan QA","Google Search grounding bila riset web diaktifkan"],
  "AI Scriptwriter":["Gemini untuk ide, struktur cerita, dialog, dan naskah","Google Search grounding bila riset web diaktifkan","Gemini Notebook opsional; perlu dokumen/hasil impor dari pemilik"],
  "AI Storyboard Artist":["Gemini untuk breakdown adegan, shot list, dan prompt panel","Krita untuk aset/panel 2D melalui runner produksi bila workflow dijalankan","Blender bila brief membutuhkan previs atau aset 3D","FFmpeg untuk animatic/video pratinjau bila workflow dijalankan"],
  "AI Character Designer":["Gemini untuk konsep, anatomi, kostum, ekspresi, dan model sheet","Krita untuk ilustrasi dan aset 2D melalui runner produksi","Blender bila desain perlu model 3D"],
  "AI Background Artist":["Gemini untuk environment, perspektif, lighting, dan color script","Krita untuk background 2D melalui runner produksi","Blender untuk environment 3D bila diminta"],
  "AI 2D Animator":["Gemini untuk arahan gerak, keyframe, timing, dan skrip produksi","Krita untuk aset/frame 2D melalui runner produksi","FFmpeg/FFprobe untuk ekspor dan pemeriksaan video","faster-whisper untuk transkripsi/subtitle bila diperlukan"],
  "AI Cleanup & Color Artist":["Gemini untuk arahan cleanup, warna, dan QA visual","Krita untuk cleanup/pewarnaan aset 2D melalui runner produksi","FFmpeg untuk encoding hasil video bila diperlukan"],
  "AI Graphic Designer & Video Editor":["Gemini untuk art direction, desain, dan rencana editing","FFmpeg/FFprobe untuk editing, encoding, dan QA video","Stitch opsional untuk referensi UI; perlu dijalankan dan diimpor manual"],
  "AI 3D Modeler":["Gemini untuk spesifikasi modeling dan skrip Blender Python","Blender Worker untuk modeling, material, render, dan ekspor .blend/.glb"],
  "AI 3D Animator":["Gemini untuk arahan rigging, gerak, dan skrip Blender Python","Blender Worker untuk rigging, animasi, dan render","FFmpeg untuk merangkai frame menjadi video bila diminta"],
  "AI Visual Reverse Engineer & Code Specialist":["Gemini untuk analisis kode, debugging, dan implementasi","Toolchain proyek: JavaScript/TypeScript, browser/build/test yang tersedia pada runner"]
};
function renderAiStack(employee){
  const tools=EMPLOYEE_AI_TOOLS[employee.role]||["Gemini untuk analisis dan perencanaan; alat produksi dipilih sesuai kebutuhan tugas."];
  const assigned=officeData.tasks.filter(t=>Number(t.employee_idx)===employee.idx);
  const recent=assigned.flatMap(t=>resultRows.filter(r=>String(r.task_id)===String(t.id)).map(r=>({task:t,result:r}))).sort((a,b)=>new Date(b.result.created_at||0)-new Date(a.result.created_at||0))[0];
  const toolTags=tools.map(tool=>'<li>'+esc(tool)+'</li>').join("");
  return `<section class="employee-ai-stack employee-ai-compact">
    <div class="employee-ai-heading"><span>PEMILIHAN ALAT KERJA OTOMATIS</span><h3>AI dan aplikasi sesuai tugas</h3></div>
    <div class="ai-tool-summary">
      <div><span class="ai-stack-label">MODEL AI BACKEND</span><strong>Gemini saja · dipanggil oleh worker ZORE AI</strong><small>Worker office-worker aktif · v107</small></div>
      <div><span class="ai-stack-label">ALAT KHUSUS JABATAN</span><ul>${toolTags}</ul></div>
      <div><span class="ai-stack-label">RUNNER PRODUKSI</span><strong>Blender · Krita · FFmpeg · FFprobe</strong><small>Dipasang di GitHub Actions saat workflow produksi video dijalankan; bukan aplikasi yang otomatis berjalan terus-menerus.</small></div>
    </div>
    <p class="ai-stack-usage"><strong>Aktivitas terakhir:</strong> ${recent?`${esc(recent.result.model||"Model tidak tercatat")} · “${esc(recent.task.title)}” · ${fmt(recent.result.created_at)}`:"Belum ada hasil tugas tersimpan untuk karyawan ini."}</p>
    <p class="ai-stack-disclaimer">Alat dipilih menurut jabatan dan kebutuhan brief. Status worker aktif tidak membuktikan setiap aplikasi telah dipakai pada tugas tertentu. Storyboarder, Stitch, dan Gemini Notebook tidak dianggap terhubung otomatis. Tidak ada API berbayar, pembelian kredit, atau langganan yang diaktifkan.</p>
  </section>`;
}
function renderProfile(employee){
  const colleagues=getCollaborators(employee.id);
  return `<div class="profile-heading"><span>PROFIL DAN TANGGUNG JAWAB</span><h2>${esc(employee.name)}</h2><p>${esc(employee.title)} · ${esc(employee.department)}</p></div><div class="profile-grid"><div><h3>Misi jabatan</h3><p>${esc(employee.signature)}.</p></div><div><h3>Keahlian utama</h3><p>${employee.skills.map(esc).join(" · ")}</p></div><div><h3>Melapor kepada</h3><p>${employee.reportsTo?esc(EMPLOYEE_PROFILES.find(e=>e.id===employee.reportsTo)?.name):"Pemilik / pemegang keputusan tertinggi"}</p></div><div><h3>Rekan kolaborasi</h3><p>${colleagues.map(e=>esc(e.name)).join(", ")||"Koordinasi langsung dengan tim."}</p></div><div><h3>Identitas karakter 3D</h3><p>${esc(employee.visual?.face||"wajah khas")} · rambut ${esc(employee.visual?.hair||"profesional")} · busana ${esc(employee.visual?.wardrobe||employee.outfit)} · ekspresi ${esc(employee.visual?.expression||employee.traits.join(", "))} · aksesori ${esc(employee.visual?.accessory||employee.accessory)}.</p></div><div><h3>Batas kewenangan</h3><p>Menjalankan pekerjaan sesuai jabatan, menyerahkan hasil untuk pemeriksaan manajer, dan tidak menyetujui pengeluaran atau tindakan eksternal tanpa persetujuan pemilik.</p></div></div>${renderAiStack(employee)}`;
}
function previewHtmlFor(result){
  const content=String(result?.content||"").trim();
  if(!content)return null;
  const fenced=content.match(/```(?:html|htm)\s*\n([\s\S]*?)\n```/i);
  if(fenced)return fenced[1];
  const looksLikeHtml=/^\s*(?:<!doctype\s+html|<html\b)/i.test(content);
  const htmlFile=/\.html?$/i.test(String(result?.file_name||""));
  const htmlType=/^text\/html(?:\s*;|$)/i.test(String(result?.content_type||""));
  return looksLikeHtml||htmlFile||htmlType?content:null;
}
function renderResultToolbar(result, approved=false, finalProduct=false, showDownload=false){
  const fileReady=!!(result.storage_path&&result.file_name);
  const canDownload=approved&&fileReady;
  const preview=canDownload&&previewHtmlFor(result)!==null&&["passed","not_required"].includes(result.build_status||"not_required")
    ?'<button type="button" class="secondary" data-preview-result="'+esc(result.id)+'">Lihat Pratinjau</button>':'';
  const buildStatus=result.build_status||"not_required";
  const isBrowserQA=String(result.build_workflow_url||"").includes("chrome-devtools-mcp.yml");
  const buildLabels=isBrowserQA?{queued:"MENUNGGU QA BROWSER",in_progress:"QA BROWSER BERJALAN",passed:"QA BROWSER LULUS",failed:"QA BROWSER GAGAL",cancelled:"QA BROWSER DIBATALKAN",not_required:"QA BROWSER TIDAK DIPERLUKAN"}:{queued:"MENUNGGU BUILD",in_progress:"BUILD BERJALAN",passed:"BUILD BERHASIL",failed:"BUILD GAGAL",cancelled:"BUILD DIBATALKAN",not_required:"BUILD TIDAK DIPERLUKAN"};
  const buildClass=buildStatus==="passed"?"passed":buildStatus==="failed"||buildStatus==="cancelled"?"failed":["queued","in_progress"].includes(buildStatus)?"pending":"neutral";
  const badge='<span class="build-status '+buildClass+'">'+(buildLabels[buildStatus]||esc(buildStatus))+'</span>';
  const fileCount=Array.isArray(result.files_manifest)?result.files_manifest.length:0;
  const files=showDownload&&canDownload?'<button type="button" class="secondary" data-open-artifacts="'+esc(result.task_id)+'" data-artifact-version="'+esc(result.version)+'">Lihat File ('+(fileCount+1)+')</button>':'';
  const download=showDownload?'<button type="button" class="'+(finalProduct?'primary':'secondary')+' download-result" data-download-result="'+esc(result.id)+'" '+(canDownload?'':'disabled title="Aktif setelah file tersimpan dan hasil diserahkan"')+'>'+(finalProduct?'UNDUH HASIL AKHIR':"Unduh File")+'</button>':'';
  const zip=showDownload&&!finalProduct?'<button type="button" class="secondary download-all-results" data-download-zip="'+esc(result.task_id)+'" data-zip-version="'+esc(result.version)+'" '+(canDownload?'':'disabled title="Aktif setelah file tersimpan dan hasil diserahkan"')+'>Unduh Semua Hasil (ZIP)</button>':'';
  const logs=result.build_workflow_url?'<a class="secondary build-log-link" href="'+esc(result.build_workflow_url)+'" target="_blank" rel="noopener noreferrer">'+(isBrowserQA?"Lihat laporan QA":"Lihat laporan build")+'</a>':'';
  const error=result.build_error?'<small class="build-error-inline">'+esc(result.build_error)+'</small>':'';
  const bytes=Number(result.main_file_size_bytes||0);
  const sizeLabel=fileReady&&bytes>0?'<small class="result-file-meta">Ukuran: '+(bytes>=1048576?(bytes/1048576).toFixed(2)+' MB':Math.max(1,Math.round(bytes/1024))+' KB')+'</small>':'';
  const verification=!fileReady?'<small class="build-error-inline">Produk utama belum tersimpan sebagai file nyata.</small>':buildStatus==='passed'?'<small class="build-stage-inline">VERIFIKASI BUILD LULUS · file utama tersedia.</small>':buildStatus==='failed'?'<small class="build-error-inline">VERIFIKASI GAGAL · perlu revisi.</small>':buildStatus==='not_required'?'<small class="build-stage-inline">FILE TERSIMPAN · pemeriksaan khusus belum tercatat.</small>':'<small class="build-stage-inline">MENUNGGU VERIFIKASI PRODUK.</small>';
  return '<div class="result-toolbar"><small>Versi '+esc(result.version)+' · '+fmt(result.created_at)+'</small>'+sizeLabel+badge+'<button type="button" class="secondary copy-report" data-copy-text="'+encodeURIComponent(result.content||"")+'">Salin Hasil</button>'+download+zip+preview+files+logs+verification+error+'</div>';
}
async function openTaskArtifacts(taskId,version,button){
  const original=button.textContent;button.disabled=true;button.textContent="Memuat file…";
  try{
    const {data,error}=await supabase.functions.invoke("office-artifact",{body:{task_id:taskId,version}});
    if(error)throw new Error(error.message||"Gagal membaca file.");
    if(!data?.ok)throw new Error(data?.error||"File hasil tidak tersedia.");
    document.querySelector("#artifact-browser-dialog")?.remove();
    const dialog=document.createElement("dialog");dialog.id="artifact-browser-dialog";dialog.className="result-preview-dialog";
    const header=document.createElement("div");header.className="result-preview-header";
    const title=document.createElement("strong");title.textContent="File hasil pekerjaan · versi "+version;
    const close=document.createElement("button");close.type="button";close.className="secondary";close.textContent="Tutup";close.addEventListener("click",()=>dialog.close());
    header.append(title,close);
    const summary=document.createElement("p");summary.className="result-preview-note";
    summary.textContent="Status produksi: "+String(data.build?.current_stage||data.build?.status||"belum diperiksa").toUpperCase()+(data.build?.video_metadata?" · "+Number(data.build.video_metadata.duration_seconds).toFixed(2)+" detik · "+data.build.video_metadata.width+"×"+data.build.video_metadata.height+" · "+Math.round(Number(data.build.video_metadata.size_bytes||0)/1024)+" KB":"")+(data.build?.error?" · "+data.build.error:"");
    const buildRun=Array.isArray(data.build_runs)?data.build_runs[0]:null;
    const progressBox=document.createElement("section");progressBox.className="artifact-build-progress";
    if(buildRun){
      const progressTitle=document.createElement("strong");progressTitle.textContent="Tahapan build · "+(buildRun.details?.progress_percent??0)+"%";
      progressBox.append(progressTitle);
      for(const job of (buildRun.details?.jobs||[])){
        const jobTitle=document.createElement("p");jobTitle.className="artifact-job-title";
        jobTitle.textContent=job.name+" · "+(job.conclusion||job.status||"menunggu");progressBox.append(jobTitle);
        for(const step of (job.steps||[])){
          const line=document.createElement("small");line.className="artifact-step";
          line.textContent=(step.conclusion==="success"?"✓ ":step.conclusion==="failure"?"✕ ":step.status==="in_progress"?"● ":"○ ")+step.name;
          progressBox.append(line);
        }
      }
      if(!buildRun.details?.jobs?.length){
        const wait=document.createElement("small");wait.textContent="Runner sedang menyiapkan tahapan build.";progressBox.append(wait);
      }
    }
    const list=document.createElement("div");list.className="artifact-file-list";
    const previewHost=document.createElement("div");previewHost.className="artifact-preview-host";
    const files=Array.isArray(data.artifacts)?data.artifacts:[];
    for(const file of files){
      const row=document.createElement("div");row.className="artifact-file-row";
      const info=document.createElement("div");info.className="artifact-file-info";
      const name=document.createElement("strong");name.textContent=file.path;
      const meta=document.createElement("small");meta.textContent=(file.content_type||"file")+" · "+Math.max(1,Math.round(Number(file.size_bytes||0)/1024))+" KB";
      info.append(name,meta);row.append(info);
      const actions=document.createElement("div");actions.className="artifact-file-actions";
      const download=document.createElement("a");download.href=file.download_url;download.target="_blank";download.rel="noopener noreferrer";download.textContent="Unduh";download.className="secondary";download.setAttribute("download",file.name||"hasil");
      actions.append(download);
      if(file.preview_url){
        const preview=document.createElement("button");preview.type="button";preview.className="secondary";preview.textContent="Preview";
        preview.addEventListener("click",()=>{
          previewHost.replaceChildren();
          const frame=document.createElement("iframe");frame.className="result-preview-frame";frame.title="Preview "+file.path;frame.setAttribute("sandbox","");frame.src=file.preview_url;previewHost.append(frame);
        });
        actions.append(preview);
      }
      if(/^text\//.test(file.content_type||"")||["application/json","image/svg+xml"].includes(file.content_type)){
        const source=document.createElement("button");source.type="button";source.className="secondary";source.textContent="Source Code";
        source.addEventListener("click",async()=>{
          source.disabled=true;source.textContent="Memuat…";
          try{
            const response=await fetch(file.download_url);if(!response.ok)throw new Error("HTTP "+response.status);
            const text=await response.text();
            previewHost.replaceChildren();
            const pre=document.createElement("pre");pre.className="artifact-source-view";pre.textContent=text.slice(0,500000);previewHost.append(pre);
          }catch(err){showNotice("Source code tidak dapat dibuka: "+(err?.message||err),"error");}
          finally{source.disabled=false;source.textContent="Source Code";}
        });
        actions.append(source);
      }
      row.append(actions);list.append(row);
    }
    if(!files.length){const empty=document.createElement("p");empty.className="report-empty";empty.textContent="Belum ada file source yang tersimpan untuk versi ini.";list.append(empty);}
    const log=document.createElement("p");log.className="artifact-build-log";
    if(buildRun?.preview_url){const previewLink=document.createElement("a");previewLink.href=buildRun.preview_url;previewLink.target="_blank";previewLink.rel="noopener noreferrer";previewLink.className="build-log-link";previewLink.textContent="Buka Preview hasil build di Vercel";log.append(previewLink);}
    if(data.build?.workflow_url){const a=document.createElement("a");a.href=data.build.workflow_url;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Buka log lengkap GitHub Actions";log.append(a);}
    dialog.append(header,summary,progressBox,list,previewHost,log);
    dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    document.body.appendChild(dialog);dialog.showModal();
  }catch(error){showNotice("File hasil belum dapat dibuka: "+(error?.message||error),"error");}
  finally{button.disabled=false;button.textContent=original;}
}
function openResultPreview(result){
  const html=previewHtmlFor(result);
  if(html===null){showNotice("Preview hanya tersedia untuk hasil HTML. Kode sumber tetap dapat dibaca dan diunduh.","error");return;}
  if(!["passed","not_required"].includes(result.build_status||"not_required")){showNotice("Preview baru dibuka setelah build berhasil.","error");return;}
  document.querySelector("#result-preview-dialog")?.remove();
  const dialog=document.createElement("dialog");
  dialog.id="result-preview-dialog";
  dialog.className="result-preview-dialog";
  const header=document.createElement("div");
  header.className="result-preview-header";
  const title=document.createElement("strong");
  title.textContent="Preview: "+(result.file_name||"hasil-website.html");
  const close=document.createElement("button");
  close.type="button";close.className="secondary";close.textContent="Tutup";
  close.addEventListener("click",()=>dialog.close());
  header.append(title,close);
  const note=document.createElement("p");
  note.className="result-preview-note";
  note.textContent="Mode pratinjau aman: JavaScript dinonaktifkan dan akses ke halaman utama ZORE AI dibatasi.";
  const frame=document.createElement("iframe");
  frame.className="result-preview-frame";
  frame.title="Pratinjau hasil pekerjaan";
  frame.setAttribute("sandbox","");
  const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: blob:; style-src \'unsafe-inline\'; font-src data:;">';
  const source=/<head\b[^>]*>/i.test(html)
    ?html.replace(/<head\b[^>]*>/i,match=>match+policy)
    :'<!doctype html><html><head><meta charset="utf-8">'+policy+'</head><body>'+html+'</body></html>';
  frame.srcdoc=source;
  dialog.append(header,note,frame);
  dialog.addEventListener("click",event=>{if(event.target===dialog)dialog.close();});
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});
  document.body.appendChild(dialog);
  dialog.showModal();
}
function renderEmployeeStage(stage){
  const employee=Number(stage.stage_order||0)===0?employeeByIdx(1):employeeByIdx(stage.employee_idx);
  const status=stage.status||"queued";
  const reports=officeData.reports.filter(r=>r.task_id===stage.id).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  const results=resultRows.filter(r=>r.task_id===stage.id).sort((a,b)=>b.version-a.version);
  const activities=officeData.activity.filter(a=>a.task_id===stage.id).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at));
  const repair=repairRuns.filter(r=>String(r.task_id)===String(stage.id)).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0];
  const repairLabels={analyzing:"Sedang dianalisis",repairing:"Sedang diperbaiki",waiting_division:"Menunggu bantuan divisi",testing:"Sedang diuji",auditing:"Sedang diaudit",completed:"Perbaikan selesai",blocked:"Terhambat · perlu pemeriksaan",failed:"Perbaikan gagal · lihat laporan",failed_ceo:"Riwayat lama · status persetujuan CEO"};
  const author=Number(stage.stage_order||0)===0?"Manajer / perencana alur":(employee?.name||"Karyawan");
  return `<article class="team-stage"><div class="team-stage-head"><div><span class="team-stage-number">TAHAP ${Number(stage.stage_order||0)+1} · ${esc(employee?.title||"Perencanaan manajer")}</span><h4>${esc(stage.title)}</h4><small>Penanggung jawab: ${esc(author)}</small></div><span class="task-status ${esc(status)}">${esc(taskStatusLabel(stage))}</span></div><p class="team-stage-summary">${esc((stage.instructions||"").slice(0,220))}</p>${repair?'<section class="self-repair-card"><strong>SELF-REPAIR · '+esc(repairLabels[repair.status]||repair.status)+'</strong><p>'+esc(repair.diagnosis||repair.blocked_reason||"Analisis sedang disiapkan.")+'</p>'+(repair.root_cause?'<small>Akar masalah: '+esc(repair.root_cause)+'</small>':"")+(repair.collaborator_idx!==null?'<small>Kolaborator: '+esc(employeeByIdx(repair.collaborator_idx)?.name||("Karyawan "+repair.collaborator_idx))+'</small>':"")+(repair.blocked_reason?'<p class="task-error">'+esc(repair.blocked_reason)+'</p>':"")+'</section>':""}<details class="stage-detail"><summary>Lihat detail pekerjaan, laporan, dan hasil</summary>
  <p class="team-stage-instructions">${esc(stage.instructions||"Instruksi tahap tidak tersedia.")}</p>
  <div class="team-stage-meta"><span>Mulai: ${fmt(stage.started_at||stage.locked_at)}</span><span>Diserahkan: ${fmt(stage.completed_at)}</span><span>Versi: ${esc(stage.version||1)}</span></div>
  <section class="employee-report-block"><h5>Laporan karyawan</h5>${reports.length?reports.map(r=>`<div class="employee-report-entry"><div class="report-entry-head"><strong>${esc(r.kind==="technical"?"Laporan teknis · JSON":r.kind==="final"?"Laporan hasil":r.kind==="issue"?"Kendala":r.kind==="revision"?"Catatan revisi":"Catatan sistem")}</strong><small>${fmt(r.created_at)} · ${esc(author)}</small></div>${r.kind==="technical"?'<pre class="employee-technical-report">'+esc(r.body)+'</pre>':'<p>'+esc(r.body)+'</p>'}<button type="button" class="secondary copy-report" data-copy-text="${encodeURIComponent(r.body)}">${r.kind==="technical"?"Salin JSON":"Salin laporan"}</button></div>`).join(""):'<p class="report-empty">Belum ada laporan dari tahap ini.</p>'}</section>
  <section class="employee-deliverables">${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||'')?'<h5>HASIL AKHIR · PRODUK UTAMA</h5>':'<h5>Hasil kerja tahap ini</h5>'}${results.length?results.map(r=>`<div class="result-body">${renderResultToolbar(r,["approved","submitted"].includes(status),Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||''))}${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||'')?'<p class="team-report-intro">Produk utama mengikuti format pada instruksi asli. Laporan, source code, aset, dan audit disimpan terpisah sebagai arsip tim.</p>':''}<pre>${esc(r.content)}</pre></div>`).join(""):'<p class="report-empty">Belum ada file produk akhir yang tersimpan.</p>'}</section>${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||'')&&results.length?'<section class="employee-activity-block"><h5>ARSIP PEKERJAAN TIM</h5><p>Laporan, source code, skrip, aset, dan catatan pemeriksaan tetap tersimpan sebagai arsip internal. Unduhan dari dashboard hanya tersedia untuk produk akhir.</p>'+results.map(r=>'<button type="button" class="secondary" data-open-artifacts="'+esc(r.task_id)+'" data-artifact-version="'+esc(r.version)+'">Lihat isi arsip</button>').join('')+'</section>':''}
  <section class="employee-activity-block"><h5>Jejak aktivitas</h5>${activities.length?activities.map(a=>`<p><time>${fmt(a.created_at)}</time> · ${esc(a.message)}</p>`).join(""):'<p class="report-empty">Belum ada aktivitas tercatat untuk tahap ini.</p>'}</section>
  </details>${stage.last_error?'<p class="task-error">Kendala sistem: '+esc(stage.last_error)+'</p>':""}${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||"")&&status==="submitted"?'<div class="review-actions"><button data-approve="'+esc(stage.id)+'" class="approve">Setujui hasil akhir</button><button data-revise="'+esc(stage.id)+'" class="secondary">Minta revisi akhir</button></div>':""}${status==="failed"&&!(repair&&["analyzing","repairing","waiting_division","testing","auditing"].includes(repair.status))?'<div class="review-actions"><button type="button" data-retry-task="'+esc(stage.id)+'" class="approve">Jalankan Self-Repair</button><small>Sistem menganalisis error, memperbaiki versi baru, lalu memverifikasi hasil. Riwayat lama tetap disimpan.</small></div>':""}</article>`;
}
function renderTeamReport(task,expanded=false){
  if(!task.chain_id||Number(task.stage_order||0)!==0)return "";
  const stages=officeData.tasks.filter(t=>t.chain_id===task.chain_id).sort((a,b)=>Number(a.stage_order||0)-Number(b.stage_order||0));
  if(!stages.length)return "";
  const completed=stages.filter(s=>["submitted","approved"].includes(s.status)).length;
  const running=stages.filter(s=>s.status==="in_progress").length;
  const failed=stages.filter(s=>s.status==="failed").length;
  if(!expanded)return `<details class="team-report-details" data-team-report-task="${esc(task.id)}"><summary>Alur kerja & laporan seluruh karyawan · ${stages.length} tahap</summary><div class="team-progress-summary"><strong>${completed}/${stages.length} tahap diserahkan</strong><span>${running} sedang dikerjakan</span><span>${failed} gagal</span></div><p class="team-report-intro">Rincian laporan, hasil kerja, dan aktivitas dimuat saat bagian ini dibuka.</p></details>`;
  return `<details class="team-report-details"><summary>Alur kerja & laporan seluruh karyawan · ${stages.length} tahap</summary><div class="team-progress-summary"><strong>${completed}/${stages.length} tahap diserahkan</strong><span>${running} sedang dikerjakan</span><span>${failed} gagal</span></div><p class="team-report-intro">Urutan kerja ditetapkan Manajer Kreatif. Tiap tahap menampilkan penanggung jawab, instruksi khusus, laporan individual, hasil lengkap yang benar-benar tersimpan, file unduhan bila tersedia, dan jejak aktivitas. Tahap spesialis berjalan otomatis berurutan tanpa persetujuan di setiap tahap. Anda cukup menyetujui rencana di awal dan hasil gabungan manajer di akhir. Aktivitas menampilkan nama karyawan, pekerjaan, status, dan ringkasan singkat.</p><section class="notebook-audit-note"><h5>Pemeriksaan sumber & Gemini Notebook</h5><p><strong>Status akses:</strong> Notebook hanya boleh dianggap sebagai sumber jika dokumen benar-benar tersedia melalui sinkronisasi atau akses yang berhasil. Koneksi OAuth saja tidak membuktikan bahwa karyawan telah membaca notebook.</p><p><strong>Standar laporan:</strong> Karyawan wajib memisahkan data internal, dokumen Notebook yang benar-benar dibaca, dan referensi eksternal yang diverifikasi. Cantumkan judul/sumber serta temuan yang digunakan; jika akses terbatas, tulis “belum dapat diakses”. Jangan mengarang kutipan, sumber, atau menyatakan literatur satir klasik digunakan bila tidak ada dokumen yang diperiksa.</p><p><strong>Audit manajer:</strong> Periksa kecocokan sumber dengan brief, keterlacakan klaim, kualitas hasil, bagian yang belum terverifikasi, serta apakah Notebook benar-benar digunakan. Tahan persetujuan atau minta revisi bila sumber tidak jelas.</p></section><div class="team-stage-list">${stages.map(renderEmployeeStage).join("")}</div></details>`;
}
function taskCard(task){
  const e=task.chain_id&&Number(task.stage_order||0)===0?employeeByIdx(1):employeeByIdx(task.employee_idx); const status=task.status||"queued"; const progress=Number(task.progress||0); const isAi=task.progress_kind==="ai_generated";
  const results=resultRows.filter(r=>String(r.task_id)===String(task.id)).sort((a,b)=>Number(b.version)-Number(a.version));
  const reports=officeData.reports.filter(r=>String(r.task_id)===String(task.id));
  const isMarketing=/pemasaran|marketing|kampanye|brand|promosi|iklan|caption|konten sosial/i.test((task.title||"")+" "+(task.instructions||""));
  const pomelliAction=isMarketing?'<div class="task-video-actions pomelli-handoff"><button type="button" class="secondary" data-pomelli-task="'+esc(task.id)+'">Siapkan brief karyawan untuk Pomelli</button><small>Nadia: strategi & brief. Fajar: arahan visual & kebutuhan aset. Brief dilengkapi hasil kerja tim yang sudah tersimpan; setelah membuat aset di Pomelli, unggah hasilnya kembali pada tugas ini untuk pemeriksaan Nadia.</small></div>':"";
  return `<article class="work-card"><div class="work-card-head"><div><span class="work-employee">${esc(e?.name||"Tim ZORE AI")} · Tahap ${Number(task.stage_order||0)+1}</span><h3>${esc(task.title)}</h3></div><span class="task-status ${esc(status)}">${esc(taskStatusLabel(task))}</span></div><p class="work-card-summary">${esc((task.instructions||"").replace(/\\s+/g," ").trim().slice(0,180))}${(task.instructions||"").length>180?"…":""}</p><details class="task-instructions-detail"><summary>Lihat instruksi lengkap</summary><p>${esc(task.instructions||"Instruksi tidak tersedia.")}</p></details><div class="task-meta"><span>Prioritas: ${esc(task.priority||"normal")}</span><span>Dibuat: ${fmt(task.created_at)}</span><span>${isAi?"Progres dari proses AI":"Status antrean"}</span></div><div class="progress-track"><i style="width:${Math.max(0,Math.min(100,progress*100))}%"></i></div><div class="progress-caption">${isAi?Math.round(progress*100)+"%":"Progres belum diverifikasi sebagai hasil AI"}</div>${task.last_error?'<p class="task-error">'+esc(task.last_error)+'</p>':""}${reports.length?'<details class="result-details"><summary>Laporan tahap ini ('+reports.length+')</summary>'+reports.map(r=>'<div class="manager-report-wrap"><p class="manager-report"><strong>'+esc(r.kind==="technical"?"Laporan teknis · JSON":r.kind==="final"?"Laporan hasil":r.kind==="issue"?"Kendala":r.kind==="revision"?"Revisi":"Catatan sistem")+' · '+fmt(r.created_at)+'</strong></p>'+(r.kind==="technical"?'<pre class="employee-technical-report">'+esc(r.body)+'</pre>':'<p>'+esc(r.body)+'</p>')+'<button type="button" class="secondary copy-report" data-copy-text="'+encodeURIComponent(r.body)+'">'+(r.kind==="technical"?"Salin JSON":"Salin laporan")+'</button></div>').join("")+'</details>':""}${results.length?'<details class="result-details"><summary>Hasil kerja AI ('+results.length+')</summary>'+results.map(r=>'<div class="result-body">'+renderResultToolbar(r,["approved","submitted"].includes(status))+'<pre>'+esc(r.content)+'</pre></div>').join("")+'</details>':""}${pomelliAction}${renderTeamReport(task)}${status==="submitted"&&(!task.chain_id||Number(task.stage_order||0)===0)?'<div class="review-actions"><button data-approve="'+esc(task.id)+'" class="approve">Setujui rencana kerja awal</button><button data-revise="'+esc(task.id)+'" class="secondary">Ubah rencana</button></div>':""}<div class="task-management"><button type="button" class="delete-task" data-delete-task="${esc(task.id)}" aria-label="Hapus tugas">Hapus tugas</button></div></article>`;
}
async function googleNotebookApi(path,options={}){
  if(!googleNotebookAccessToken)throw new Error("Akun Google Notebook belum dihubungkan. Tekan Hubungkan Google terlebih dahulu.");
  const response=await fetch("https://notebook.googleapis.com/v1"+path,{...options,headers:{"Authorization":"Bearer "+googleNotebookAccessToken,"Content-Type":"application/json",...(options.headers||{})}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data?.error?.message||("Google Notebook API gagal ("+response.status+"). Periksa izin OAuth dan aktivasi API."));
  return data;
}
async function connectGoogleNotebook(){
  if(googleNotebookAccessToken){showNotice("Akun Google sudah memberikan akses Notebook untuk sesi ini.","success");return;}
  const {error}=await supabase.auth.signInWithOAuth({provider:"google",options:{scopes:"https://www.googleapis.com/auth/notebook",redirectTo:window.location.origin,queryParams:{access_type:"offline",prompt:"consent"}}});
  if(error)showNotice("Koneksi Google gagal: "+error.message,"error");
}
async function syncFinalWorkToNotebook(automatic=false){
  if(automatic&&(!googleNotebookAccessToken||notebookAutoSyncPaused))return;
  const button=document.querySelector("#notebook-sync");
  if(button){button.disabled=true;button.textContent="Mengirim hasil…";}
  try{
    if(!googleNotebookAccessToken)throw new Error("Hubungkan akun Google terlebih dahulu.");
    const finals=officeData.tasks.filter(t=>t.chain_id&&Number(t.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(t.title||"")&&["submitted","approved"].includes(t.status)).sort((a,b)=>new Date(b.completed_at||b.created_at)-new Date(a.completed_at||a.created_at));
    const task=finals[0];
    if(!task){if(automatic)return;throw new Error("Belum ada hasil akhir gabungan yang sudah diserahkan. Selesaikan satu alur kerja karyawan terlebih dahulu.");}
    const result=resultRows.filter(r=>String(r.task_id)===String(task.id)).sort((a,b)=>Number(b.version)-Number(a.version))[0];
    if(!result?.content){if(automatic)return;throw new Error("Hasil akhir gabungan belum ditemukan di penyimpanan.");}
    const syncedIds=JSON.parse(localStorage.getItem("zoreNotebookSyncedResultIds")||"[]");
    if(syncedIds.includes(String(result.id))){if(!automatic)showNotice("Hasil gabungan ini sudah tersinkron ke Gemini Notebook.","success");return;}
    const list=await googleNotebookApi("/notebooks");
    let notebook=(list.notebooks||[]).find(n=>(n.display_name||n.displayName)==="ZORE AI — Pusat Riset dan Hasil Kerja");
    if(!notebook)notebook=await googleNotebookApi("/notebooks",{method:"POST",body:JSON.stringify({display_name:"ZORE AI — Pusat Riset dan Hasil Kerja"})});
    const content="# "+(task.title||"Hasil gabungan ZORE AI")+"\n\nStatus: "+task.status+"\n\n"+result.content.slice(0,950000);
    const source=await googleNotebookApi("/"+notebook.name+"/sources",{method:"POST",body:JSON.stringify({display_name:"Hasil gabungan ZORE AI — "+(task.title||"Tugas final")+" — "+new Date().toLocaleDateString("id-ID"),mime_type:"text/markdown",text_content:{content}})});
    syncedIds.push(String(result.id));
    localStorage.setItem("zoreNotebookSyncedResultIds",JSON.stringify(syncedIds.slice(-100)));
    notebookAutoSyncPaused=false;
    if(!automatic)showNotice("Berhasil mengirim hasil gabungan ke Gemini Notebook. Status sumber: "+(source.state||"diproses")+".","success");
  }catch(error){if(automatic){notebookAutoSyncPaused=true;console.warn("ZORE Notebook auto-sync paused:",error);}else showNotice("Sinkronisasi Notebook belum berhasil: "+(error?.message||error),"error");}
  finally{if(button){button.disabled=false;button.textContent="Kirim hasil gabungan terakhir ke Notebook";}}
}
let innovationIdeasCache=[];
let innovationVotesCache=[];
let innovationCommentsCache=[];
let innovationUser=null;
const innovationSeeds=[
  {title:"Pemeriksa website otomatis",category:"QA & Otomasi",description:"Jalankan pemeriksaan berkala untuk tautan rusak, tombol yang tidak merespons, tampilan ponsel, dan error JavaScript."},
  {title:"Laboratorium prototipe fitur",category:"Pemrograman",description:"Ubah ide terpilih menjadi prototipe kecil, jalankan pengujian, lalu tampilkan demo sebelum diterapkan."},
  {title:"Pusat ide kreatif karyawan",category:"Inovasi",description:"Kumpulkan ide lintas divisi, beri kritik yang membangun, skor dampak dan usaha, lalu pilih prioritas."}
];
function renderInnovationLab(){
  return `<section class="innovation-lab" id="innovation-lab">
    <div class="section-heading"><div><span>ZORE AI · INNOVATION LAB</span><h2>Pusat ide dan inovasi</h2></div><span class="innovation-live">TERSINKRON SUPABASE</span></div>
    <p class="innovation-intro">Ajukan gagasan, beri dukungan, diskusikan, dan tentukan prioritas bersama. Data tersimpan di Supabase untuk akun ZORE AI ini.</p>
    <form id="innovation-form" class="innovation-form">
      <label>Judul ide<input id="innovation-title" maxlength="100" required placeholder="Contoh: AI memeriksa website setiap hari"></label>
      <label>Divisi<select id="innovation-category"><option>Inovasi</option><option>Pemrograman</option><option>QA & Otomasi</option><option>UI/UX & Desain</option><option>Riset</option><option>Produksi Konten</option></select></label>
      <label>Penjelasan singkat<textarea id="innovation-description" maxlength="1000" rows="3" required placeholder="Masalah apa yang diselesaikan dan bagaimana cara kerjanya?"></textarea></label>
      <button class="primary" type="submit">＋ Kirim ide</button>
    </form>
    <div class="innovation-ideas" id="innovation-ideas"><p class="empty-state">Memuat ide dari Supabase…</p></div>
    <p class="innovation-footnote">Setiap akun dapat memberi satu dukungan per ide. Komentar dan status ide tersimpan bersama di database.</p>
  </section>`;
}
function renderInnovationIdeaCards(){
  const host=document.querySelector("#innovation-ideas");if(!host)return;
  const ideas=[...innovationIdeasCache].sort((a,b)=>(b.vote_count||0)-(a.vote_count||0));
  const employeeOptions=EMPLOYEE_PROFILES.filter(e=>e.idx>0&&e.workEligible!==false).map(e=>`<option value="${e.idx}" ${e.idx===1?"selected":""}>${esc(e.name)} — ${esc(e.title)}</option>`).join("");
  host.innerHTML=ideas.map(idea=>{
    const comments=innovationCommentsCache.filter(c=>c.idea_id===idea.id);
    const voted=innovationVotesCache.some(v=>v.idea_id===idea.id&&v.voter_id===innovationUser?.id);
    return `<article class="innovation-idea">
      <div class="innovation-idea-top"><span>${esc(idea.category)}</span><span class="innovation-state">${esc(idea.status||"Usulan")}</span></div>
      <h3>${esc(idea.title)}</h3><p>${esc(idea.description)}</p>
      <div class="innovation-idea-actions"><button type="button" data-idea-vote="${idea.id}" ${voted?"disabled":""}>${voted?"✓ Didukung":"▲ Dukung"} (${idea.vote_count||0})</button>
      <select aria-label="Status ide" data-idea-status="${idea.id}"><option ${idea.status==="Usulan"?"selected":""}>Usulan</option><option ${idea.status==="Diprioritaskan"?"selected":""}>Diprioritaskan</option><option ${idea.status==="Dalam pengerjaan"?"selected":""}>Dalam pengerjaan</option><option ${idea.status==="Selesai"?"selected":""}>Selesai</option><option ${idea.status==="Ditolak"?"selected":""}>Ditolak</option></select>
      ${idea.linked_task_id?`<a class="secondary" href="#work-monitor">✓ Tugas dibuat · lihat pemantauan</a>`:`<label class="innovation-assignee">Penanggung jawab<select data-idea-employee="${idea.id}">${employeeOptions}</select></label><button type="button" data-idea-create-task="${idea.id}">＋ Buat tugas sekarang</button>`}</div>
      <div class="innovation-comments"><strong>Diskusi (${comments.length})</strong>
      ${comments.slice(-3).map(c=>`<p><b>${esc(c.author_label||"Anggota")}:</b> ${esc(c.body)}</p>`).join("")}
      <div class="innovation-comment-form"><input maxlength="700" data-idea-comment-input="${idea.id}" placeholder="Tulis masukan…"><button type="button" data-idea-comment="${idea.id}">Kirim</button></div></div>
    </article>`;
  }).join("")||'<p class="empty-state">Belum ada ide. Kirim ide pertama tim.</p>';
}
async function refreshInnovationIdeas(){
  const host=document.querySelector("#innovation-ideas");if(!host)return;
  const {data:{user},error:userError}=await supabase.auth.getUser();
  if(userError||!user){host.innerHTML='<p class="empty-state">Silakan masuk untuk melihat papan inovasi bersama.</p>';return;}
  innovationUser=user;
  const {data:ideas,error}=await supabase.from("office_innovation_ideas").select("id,owner_id,author_id,author_label,title,category,description,status,linked_task_id,created_at").order("created_at",{ascending:false}).limit(80);
  if(error){host.innerHTML='<p class="empty-state">Gagal memuat ide: '+esc(error.message)+'</p>';return;}
  innovationIdeasCache=ideas||[];
  if(!innovationIdeasCache.length){
    let legacy=[];
    try{const saved=JSON.parse(localStorage.getItem("zoreInnovationIdeasV1")||"[]");if(Array.isArray(saved))legacy=saved.filter(x=>x&&x.title&&x.description).slice(0,60).map(x=>({title:String(x.title).slice(0,100),category:String(x.category||"Inovasi").slice(0,60),description:String(x.description).slice(0,1000),status:["Usulan","Diprioritaskan","Dalam pengerjaan","Selesai","Ditolak"].includes(x.status)?x.status:"Usulan"}));}catch{}
    const initial=(legacy.length?legacy:innovationSeeds).map(x=>({...x,owner_id:user.id,author_id:user.id,author_label:"ZORE AI"}));
    const seeded=await supabase.from("office_innovation_ideas").insert(initial).select("id,owner_id,author_id,author_label,title,category,description,status,created_at");
    if(!seeded.error)innovationIdeasCache=seeded.data||[];
  }
  const ids=innovationIdeasCache.map(x=>x.id);
  if(ids.length){
    const [votes,comments]=await Promise.all([
      supabase.from("office_innovation_votes").select("idea_id,voter_id").in("idea_id",ids),
      supabase.from("office_innovation_comments").select("id,idea_id,author_label,body,created_at").in("idea_id",ids).order("created_at",{ascending:true})
    ]);
    innovationVotesCache=votes.data||[];
    innovationCommentsCache=comments.data||[];
    if(votes.error||comments.error)showNotice("Sebagian data diskusi belum dapat dimuat.","error");
  }else{innovationVotesCache=[];innovationCommentsCache=[];}
  innovationIdeasCache=innovationIdeasCache.map(idea=>({...idea,vote_count:innovationVotesCache.filter(v=>v.idea_id===idea.id).length}));
  renderInnovationIdeaCards();
}
function bindInnovationLab(){
  const form=document.querySelector("#innovation-form");if(!form)return;
  refreshInnovationIdeas();
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const title=document.querySelector("#innovation-title").value.trim();
    const description=document.querySelector("#innovation-description").value.trim();
    if(!title||!description)return;
    const {data:{user}}=await supabase.auth.getUser();
    if(!user){showNotice("Silakan masuk kembali untuk mengirim ide.","error");return;}
    const {data,error}=await supabase.from("office_innovation_ideas").insert({owner_id:user.id,author_id:user.id,author_label:user.email||"Anggota ZORE AI",title,category:document.querySelector("#innovation-category").value,description}).select().single();
    if(error){showNotice("Gagal menyimpan ide: "+error.message,"error");return;}
    form.reset();await refreshInnovationIdeas();showNotice("Ide berhasil dibagikan ke papan inovasi.","success");
  });
  document.querySelector("#innovation-ideas")?.addEventListener("click",async event=>{
    const vote=event.target.closest("[data-idea-vote]");
    if(vote){
      const {data:{user}}=await supabase.auth.getUser();if(!user)return;
      const idea=vote.dataset.ideaVote;
      const {error}=await supabase.from("office_innovation_votes").insert({idea_id:idea,owner_id:user.id,voter_id:user.id});
      if(error&&error.code!=="23505")showNotice("Gagal memberi dukungan: "+error.message,"error");
      await refreshInnovationIdeas();return;
    }
    const comment=event.target.closest("[data-idea-comment]");
    if(comment){
      const {data:{user}}=await supabase.auth.getUser();if(!user)return;
      const idea=comment.dataset.ideaComment;
      const field=document.querySelector('[data-idea-comment-input="'+idea+'"]');
      const body=field?.value.trim();if(!body)return;
      const {error}=await supabase.from("office_innovation_comments").insert({idea_id:idea,owner_id:user.id,author_id:user.id,author_label:user.email||"Anggota ZORE AI",body});
      if(error){showNotice("Gagal mengirim komentar: "+error.message,"error");return;}
      await refreshInnovationIdeas();return;
    }
    const createTask=event.target.closest("[data-idea-create-task]");
    if(createTask){
      const idea=innovationIdeasCache.find(x=>x.id===createTask.dataset.ideaCreateTask);
      if(!idea)return;
      const employeeSelect=document.querySelector('[data-idea-employee="'+idea.id+'"]');
      const employeeIdx=Number(employeeSelect?.value||1);
      const original=createTask.textContent;
      createTask.disabled=true;createTask.textContent="Membuat tugas…";
      const {data:taskId,error}=await supabase.rpc("office_create_task_from_idea",{p_idea_id:idea.id,p_idx:employeeIdx});
      if(error){
        createTask.disabled=false;createTask.textContent=original;
        showNotice("Tugas belum berhasil dibuat: "+error.message,"error");
        return;
      }
      await Promise.all([refreshInnovationIdeas(),syncOffice(true)]);
      showNotice("Ide berhasil diubah menjadi tugas dan masuk antrean karyawan AI. ID tugas: "+taskId,"success");
      document.querySelector("#work-monitor")?.scrollIntoView({behavior:"smooth",block:"start"});
      return;
    }
  });
  document.querySelector("#innovation-ideas")?.addEventListener("change",async event=>{
    const select=event.target.closest("[data-idea-status]");if(!select)return;
    const {error}=await supabase.from("office_innovation_ideas").update({status:select.value,updated_at:new Date().toISOString()}).eq("id",select.dataset.ideaStatus);
    if(error)showNotice("Gagal memperbarui status: "+error.message,"error");else await refreshInnovationIdeas();
  });
}
function renderWorkspace(){
  document.body.classList.remove("zore-game-ui");
  document.body.classList.add("zore-task-ui");
  app.innerHTML=`<header class="task-topbar"><div class="task-topbar-inner"><a class="task-brand" href="#home"><span class="task-brand-mark">Z</span><span>ZORE AI<small>WORKFORCE CONTROL</small></span></a><nav class="task-nav" aria-label="Navigasi utama"><a class="active" href="#work-monitor">Ruang Tugas</a><a href="#organization">Karyawan AI</a><a href="#activity-feed">Aktivitas</a></nav><div class="task-top-actions"><a class="task-office-link" href="/virtual-office.html">▣ Masuk Kantor Virtual →</a><span class="signed-in">${esc(currentUser.email||"Pemilik")}</span><button id="signout" class="secondary">Keluar</button></div></div></header>
  <main id="home" class="task-home"><section class="task-home-intro"><span class="eyebrow">ZORE AI / WORKSPACE</span><h2>Pusat kendali pekerjaan AI.</h2><p>Semua pekerjaan karyawan ZORE dalam satu ruang. Pantau penugasan, progres, pemeriksaan hasil, dan file akhir tanpa berpindah halaman.</p><div class="task-home-actions"><a href="#task-panel">＋ Buat tugas</a><a href="#work-monitor">▤ Lihat papan tugas</a></div></section>
  <section class="task-home-summary" aria-label="Ringkasan pekerjaan"><div class="task-summary-card"><span>Total tugas</span><strong>${rootWorkTasks().length}</strong><small>Data antrean ZORE</small></div><div class="task-summary-card"><span>Sedang dikerjakan</span><strong>${rootWorkTasks().filter(t=>["queued","in_progress","revision"].includes(t.status)).length}</strong><small>Antrean dan proses aktif</small></div><div class="task-summary-card"><span>Pemeriksaan hasil</span><strong>${rootWorkTasks().filter(t=>t.status==="submitted").length}</strong><small>Menunggu pemeriksaan</small></div><div class="task-summary-card"><span>Selesai disetujui</span><strong>${rootWorkTasks().filter(t=>t.status==="approved").length}</strong><small>Persetujuan tercatat</small></div></section>
  ${renderArchivedResultFiles()}
  <section class="task-panel" id="task-panel"><div class="section-heading"><div><span>AI WORK QUEUE</span><h2>Buat tugas baru</h2></div><span>AI WORKER</span></div><p class="panel-copy">Kirim pekerjaan ke antrean server ZORE. Karyawan dan manajer AI memprosesnya melalui alur kerja yang sudah terpasang.</p><form id="task-form"><label>Judul pekerjaan<input id="task-title" maxlength="200" required placeholder="Contoh: Rancang halaman website responsif"></label><label>Instruksi dan kriteria hasil<textarea id="task-instructions" maxlength="4000" rows="4" placeholder="Jelaskan tujuan, format, audiens, bahan, dan hasil yang diharapkan."></textarea></label><div class="task-form-row"><label>Spesialis prioritas (opsional)<select id="task-employee">${EMPLOYEE_PROFILES.filter(e=>e.idx>0&&e.workEligible!==false).map(e=>'<option value="'+e.idx+'" '+(e.idx===1?"selected":"")+'>'+esc(e.name)+' — '+esc(e.title)+'</option>').join("")}</select></label></div><button class="primary" type="submit">Kirim ke sistem kerja AI</button><p id="task-message" class="auth-message"></p></form></section>
  <section class="work-monitor" id="work-monitor"><div class="section-heading"><div><span>LIVE WORK MONITOR</span><h2>Ruang Tugas</h2><p class="task-monitor-subtitle">Belum dikerjakan · Sedang dikerjakan · Pemeriksaan hasil · Selesai</p></div><button id="refresh-work" class="secondary">↻ Perbarui</button></div>${renderWorkMonitorContent()}</section>
  <section id="organization">${renderOrganization()}</section><section class="profile-panel" id="profile-panel">${renderProfile(selectedEmployee)}</section>
  <section class="activity-feed" id="activity-feed"><h2>Aktivitas pekerjaan</h2>${officeData.activity.slice(0,8).map(a=>'<p><span>'+fmt(a.created_at)+'</span> '+esc(a.message)+'</p>').join("")||'<p>Belum ada aktivitas tersimpan.</p>'}</section><div id="global-notice" class="notice" hidden></div></main><footer class="task-footer">ZORE AI · TASK-CENTERED WORKSPACE</footer>`;
  document.querySelector("#signout").addEventListener("click",async()=>{await supabase.auth.signOut();});
  document.removeEventListener("click",handleEmployeeProfileClick,true);
  document.addEventListener("click",handleEmployeeProfileClick,true);
  document.querySelector("#task-form").addEventListener("submit",assignTask);
  bindWorkMonitor();
  bindArchivePanel();
  const presets={
    video:{title:"Pembuatan video animasi",instructions:"Buat konsep video lengkap dengan ide cerita, naskah, storyboard per adegan, desain karakter dan latar, arahan animasi, serta hasil akhir yang siap ditinjau. Sertakan struktur adegan dan detail visual."},
    website:{title:"Perancangan website",instructions:"Rancang website yang modern, sederhana, responsif untuk ponsel dan desktop. Jelaskan struktur halaman, navigasi, fitur utama, tampilan UI, dan implementasi teknis. Sertakan kode yang lengkap bila memungkinkan."},
    research:{title:"Riset dan penyusunan dokumen",instructions:"Lakukan riset terstruktur berdasarkan sumber yang dapat diperiksa. Susun ringkasan, temuan utama, analisis, rekomendasi, dan daftar sumber. Tandai informasi yang belum dapat diverifikasi."},
    marketing:{title:"Pembuatan konten pemasaran dengan Pomelli",instructions:"Nadia mengoordinasikan pekerjaan pemasaran. Fajar Nugroho memimpin arahan visual. Siapkan strategi brand, target audiens, pesan utama, konsep visual, variasi konten, caption, CTA, dan arahan desain. Jangan mengklaim Pomelli sudah digunakan sebelum hasilnya benar-benar diimpor dan diperiksa."}
  };
  document.querySelectorAll("[data-task-preset]").forEach(button=>button.addEventListener("click",()=>{
    const preset=presets[button.dataset.taskPreset];if(!preset)return;
    document.querySelector("#task-title").value=preset.title;
    document.querySelector("#task-instructions").value=preset.instructions;
    document.querySelector("#task-panel").scrollIntoView({behavior:"smooth",block:"start"});
    document.querySelector("#task-title").focus({preventScroll:true});
  }));
  document.removeEventListener("click",handleWorkListClick,true);
  document.addEventListener("click",handleWorkListClick,true);
}
function openEmployeeProfile(employee){
  if(!employee)return;
  selectedEmployee=employee;
  let dialog=document.querySelector("#employee-profile-dialog");
  if(!dialog){
    document.body.insertAdjacentHTML("beforeend",`<dialog id="employee-profile-dialog" class="employee-profile-dialog" aria-labelledby="employee-profile-title">
      <div class="employee-profile-dialog__shell">
        <div class="employee-profile-dialog__toolbar">
          <span>PROFIL KARYAWAN ZORE AI</span>
          <button type="button" class="employee-profile-dialog__close" data-profile-close aria-label="Tutup profil">Tutup ✕</button>
        </div>
        <div id="employee-profile-dialog-content"></div>
      </div>
    </dialog>`);
    dialog=document.querySelector("#employee-profile-dialog");
    dialog.addEventListener("click",event=>{
      if(event.target===dialog)dialog.close();
    });
    dialog.addEventListener("close",()=>{
      const lastTrigger=document.querySelector('[data-org-profile="'+CSS.escape(selectedEmployee?.id||"")+'"]');
      lastTrigger?.focus({preventScroll:true});
    });
  }
  const content=dialog.querySelector("#employee-profile-dialog-content");
  content.innerHTML=renderProfile(employee);
  const heading=content.querySelector(".profile-heading h2");
  if(heading)heading.id="employee-profile-title";
  if(typeof dialog.showModal==="function"){
    if(!dialog.open)dialog.showModal();
  }else{
    dialog.setAttribute("open","");
  }
  dialog.querySelector("[data-profile-close]")?.focus({preventScroll:true});
}
function selectEmployee(id){
  const employee=EMPLOYEE_PROFILES.find(e=>e.id===String(id));
  if(!employee){
    showNotice("Profil karyawan tidak ditemukan. Muat ulang halaman dan coba lagi.","error");
    return;
  }
  openEmployeeProfile(employee);
}
function handleEmployeeProfileClick(event){
  const trigger=event.target?.closest?.("[data-org-profile]");
  if(trigger){
    event.preventDefault();
    event.stopImmediatePropagation();
    selectEmployee(trigger.dataset.orgProfile);
    return;
  }
  const close=event.target?.closest?.("[data-profile-close]");
  if(close){
    const dialog=close.closest("dialog");
    if(dialog?.open)dialog.close();
    else dialog?.removeAttribute("open");
  }
}
async function performOfficeSync(redraw=false){
  if(!supabase||!currentUser)return;
  const {data,error}=await supabase.rpc("office_sync");
  if(error){showNotice("Gagal membaca ruang kerja: "+error.message,"error");return;}
  officeData={tasks:data?.tasks||[],reports:data?.reports||[],activity:data?.activity||[]};
  // Archive loading runs independently so a slow/private Storage request cannot block Workforce Control rendering.
  void loadResultArchive();
  const ids=officeData.tasks.map(t=>t.id).filter(Boolean);
  if(ids.length){
    const {data:repairRows}=await supabase.from("office_task_repair_runs").select("id,task_id,source_version,target_version,status,diagnosis,root_cause,collaborator_idx,blocked_reason,test_report,created_at,updated_at").in("task_id",ids).order("created_at",{ascending:false});
    repairRuns=repairRows||[];
    const resultQuery=()=>supabase.from("office_task_results")
      .select("id,task_id,version,content,model,created_at,storage_path,file_name,content_type,build_status,build_run_id,build_workflow_url,build_branch,build_commit_sha,build_error,build_updated_at,build_attempt,files_manifest")
      .in("task_id",ids).order("version",{ascending:false});
    const {data:rows,error:resultError}=await resultQuery();
    if(!resultError){
      const {data:artifactRows}=await supabase.from("office_task_artifacts")
        .select("result_id,file_name,content_type,size_bytes,sha256,relative_path")
        .in("task_id",ids);
      const mainMeta=new Map((artifactRows||[]).filter(a=>a.file_name&&a.size_bytes>0).map(a=>[String(a.result_id)+":"+String(a.file_name),a]));
      resultRows=(rows||[]).map(r=>({...r,main_file_size_bytes:mainMeta.get(String(r.id)+":"+String(r.file_name))?.size_bytes||null,main_file_sha256:mainMeta.get(String(r.id)+":"+String(r.file_name))?.sha256||null}));
    }
    const pendingBuilds=resultRows.filter(r=>["queued","in_progress"].includes(r.build_status)).slice(0,8);
    if(pendingBuilds.length){
      const progressMap=new Map();
      await Promise.allSettled(pendingBuilds.map(async r=>{
        const {data,error}=await supabase.functions.invoke("office-build-status",{body:{task_id:r.task_id,version:r.version}});
        if(!error&&data?.ok)progressMap.set(r.id,{current_stage:data.current_stage||null,jobs:data.jobs||[]});
      }));
      const {data:refreshed,error:refreshError}=await resultQuery();
      if(!refreshError)resultRows=(refreshed||[]).map(r=>progressMap.has(r.id)?{...r,build_progress:progressMap.get(r.id)}:r);
    }
  } else {resultRows=[];repairRuns=[];}
  if(googleNotebookAccessToken&&!notebookAutoSyncPaused)void syncFinalWorkToNotebook(true);
  if(redraw)renderWorkspace();
  else {
    const monitor=document.querySelector(".work-monitor");
    if(monitor){
      // Pertahankan status accordion agar laporan tidak menutup saat sinkronisasi otomatis.
      // Jangan mengganti DOM monitor ketika pemilik sedang membaca laporan/accordion.
      // Data tetap disinkronkan di memori; tampilan diperbarui setelah semua laporan ditutup.
      const reportIsOpen=monitor.querySelector("details[open]");
      if(!reportIsOpen){
        const temp=document.createElement("div");temp.innerHTML=renderWorkspaceSnapshot();
        const updated=temp.querySelector(".work-monitor");
        if(updated){
          monitor.replaceWith(updated);
          bindWorkMonitor();
        }
      }
    }
    const feed=document.querySelector(".activity-feed");
    if(feed) feed.innerHTML='<h2>Aktivitas dan laporan tim</h2>'+(officeData.activity.slice(0,5).map(a=>'<p><span>'+fmt(a.created_at)+'</span> '+esc(a.message)+'</p>').join("")||'<p>Belum ada aktivitas baru.</p>');
  }
}

let officeSyncInFlight=false, officeSyncQueued=false, officeSyncQueuedRedraw=false;
async function syncOffice(redraw=false){
  if(officeSyncInFlight){
    officeSyncQueued=true;
    officeSyncQueuedRedraw=officeSyncQueuedRedraw||redraw;
    return;
  }
  officeSyncInFlight=true;
  try{
    await performOfficeSync(redraw);
  }finally{
    officeSyncInFlight=false;
    if(officeSyncQueued){
      const nextRedraw=officeSyncQueuedRedraw;
      officeSyncQueued=false;
      officeSyncQueuedRedraw=false;
      void syncOffice(nextRedraw);
    }
  }
}

function rootWorkTasks(){
  return officeData.tasks.filter(t=>!t.chain_id||Number(t.stage_order||0)===0);
}
function latestTaskResult(taskId){
  return resultRows.filter(r=>String(r.task_id)===String(taskId)).sort((a,b)=>Number(b.version)-Number(a.version))[0]||null;
}
function taskMatchesFilter(task,filter){
  const result=latestTaskResult(task.id);
  const build=result?.build_status||"not_required";
  if(filter==="queue")return ["queued","in_progress","revision"].includes(task.status);
  if(filter==="build_pending")return ["queued","in_progress"].includes(build);
  if(filter==="build_passed")return build==="passed";
  if(filter==="build_failed")return build==="failed"&&["revision","failed"].includes(task.status);
  if(filter==="review")return task.status==="submitted"&&["passed","not_required"].includes(build);
  if(filter==="ready_download")return build==="passed"&&Array.isArray(result?.files_manifest)&&result.files_manifest.length>0;
  return filter==="all"||task.status===filter;
}
function renderQuickDownloads(){
  // Hanya tahap finalisasi Nadia yang ditampilkan di panel unduhan utama.
  // File tahap spesialis tetap tersimpan sebagai arsip internal.
  const finalTasks=officeData.tasks.filter(t=>Number(t.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(t.title||"")&&["approved","submitted"].includes(t.status));
  const ready=finalTasks.flatMap(task=>resultRows
    .filter(r=>String(r.task_id)===String(task.id)&&r.storage_path&&r.file_name)
    .map(result=>({result,task})));
  const latest=ready.sort((a,b)=>new Date(b.result.created_at||0)-new Date(a.result.created_at||0))
    .filter((x,i,arr)=>arr.findIndex(y=>String(y.result.task_id)===String(x.result.task_id))===i);
  return '<details class="quick-downloads" open><summary>⬇ Unduhan Hasil Akhir · '+latest.length+' siap diunduh</summary><div class="quick-download-list">'+(latest.length?latest.map(({result,task})=>'<article class="quick-download-item"><strong>'+esc(task.title||"Hasil akhir gabungan")+'</strong><small>'+esc(employeeByIdx(task.employee_idx)?.name||"Nadia Pratama")+' · Versi '+esc(result.version)+' · '+(task.status==="approved"?"Disetujui":"Menunggu persetujuan akhir")+'</small>'+renderResultToolbar(result,["approved","submitted"].includes(task.status),true,true)+'</article>').join(""):'<p class="empty-state">Belum ada produk akhir yang tersimpan. Hasil baru muncul setelah Nadia menyerahkan file final.</p>')+'</div></details>';
}
function renderArchivedResultFiles(){
  const files=Array.isArray(resultArchive.files)?resultArchive.files:[];
  const groups=new Map();
  for(const file of files){
    const key=String(file.task_id)+":v"+String(file.version);
    if(!groups.has(key))groups.set(key,{task_id:file.task_id,version:file.version,created_at:file.created_at,files:[]});
    groups.get(key).files.push(file);
  }
  const rows=[...groups.values()].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
  const body=resultArchive.error?'<p class="empty-state">Arsip gagal dimuat: '+esc(resultArchive.error)+'</p>':rows.length?rows.map(group=>{const linked=group.files.find(file=>file.task_link_verified);const taskLabel=linked?.task_title||("Arsip tugas "+String(group.task_id).slice(0,8));const relationNote=linked?"Tugas terverifikasi: "+linked.task_title+(linked.employee_name?" · Karyawan: "+linked.employee_name:"")+(linked.task_status?" · Status: "+linked.task_status:"")+(linked.approval_verified?" · Persetujuan tercatat":" · Belum ada bukti persetujuan"):"File tersimpan, tetapi hubungan tugas dan karyawan belum dapat diverifikasi dari database.";return '<details class="work-card archive-result-card"><summary class="work-card-heading"><div><h3>'+esc(taskLabel)+'</h3><small>Versi '+esc(group.version)+' · '+fmt(group.created_at)+' · '+group.files.length+' file</small></div><span class="build-status neutral">ARSIP STORAGE</span></summary><p class="archive-unverified-note">'+esc(relationNote)+'</p><div class="archive-file-list">'+group.files.map(file=>'<div class="archive-file-row"><span><strong>'+esc(file.file_name)+'</strong><small>'+esc(file.content_type)+' · '+(Number(file.size_bytes)>0?Math.max(1,Math.round(Number(file.size_bytes)/1024))+' KB':'ukuran tidak tersedia')+' · '+fmt(file.created_at)+'</small></span><span class="archive-file-actions">'+(file.open_url?'<a class="secondary" href="'+esc(file.open_url)+'" target="_blank" rel="noopener noreferrer">Buka File</a>':'<span class="build-status neutral">Pratinjau tidak tersedia</span>')+(file.download_url?'<a class="secondary" href="'+esc(file.download_url)+'" target="_blank" rel="noopener noreferrer" download="'+esc(file.file_name)+'">Unduh</a>':'<span class="build-status neutral">Unduhan gagal</span>')+'</span></div>').join('')+'</div></details>';}).join(''):'<p class="empty-state">'+(resultArchive.loaded?'Belum ditemukan file hasil pada arsip akun ini.':'Memuat arsip file hasil…')+'</p>';
  return '<section class="result-archive-panel"><div class="section-heading"><div><span>PRIVATE STORAGE ARCHIVE</span><h3>Arsip file hasil pekerjaan</h3></div><span class="queue-count">'+files.length+' file</span></div><p class="archive-unverified-note">Arsip berasal dari bucket privat ZORE. File tetap ditampilkan walau hubungan tugas belum dapat diverifikasi.</p><div class="archive-toolbar"><button type="button" class="secondary" data-refresh-archive>↻ Perbarui Arsip</button><small>Link unduhan privat berlaku 15 menit.</small></div>'+body+'</section>';
}
let archiveLoadPromise=null;
async function loadResultArchive({force=false}={}){
  if(!supabase||!currentUser||archiveLoadPromise)return archiveLoadPromise;
  const ownerId=currentUser.id;
  if(force){resultArchive={...resultArchive,error:null,loaded:false};const panel=document.querySelector(".result-archive-panel");if(panel)panel.outerHTML=renderArchivedResultFiles();bindArchivePanel();}
  archiveLoadPromise=(async()=>{
    try{
      const {data:sessionData,error:sessionError}=await supabase.auth.getSession();
      const accessToken=sessionData?.session?.access_token;
      if(sessionError||!accessToken)throw new Error("Sesi login tidak tersedia. Silakan login ulang.");
      const controller=new AbortController();
      const timeoutId=setTimeout(()=>controller.abort(new DOMException("Archive request timed out","TimeoutError")),12000);
      let archiveResponse;
      try{
        archiveResponse=await fetch("/api/office-result-archive",{
          method:"POST",
          headers:{
            "Content-Type":"application/json",
            "Authorization":"Bearer "+accessToken,
            "apikey":supabase.supabaseKey
          },
          body:"{}",
          cache:"no-store",
          credentials:"same-origin",
          signal:controller.signal
        });
      }finally{
        clearTimeout(timeoutId);
      }
      let archiveData=null;
      try{archiveData=await archiveResponse.json();}catch{}
      if(!archiveResponse.ok||!archiveData?.ok){
        throw new Error(archiveData?.error||"Layanan arsip merespons HTTP "+archiveResponse.status+".");
      }
      if(currentUser?.id!==ownerId)return;
      resultArchive={files:Array.isArray(archiveData.files)?archiveData.files:[],loaded:true,error:null};
    }catch(archiveError){
      if(currentUser?.id!==ownerId)return;
      const message=archiveError?.name==="AbortError"||archiveError?.name==="TimeoutError"
        ?"Arsip terlalu lama merespons. Ruang kerja tetap tersedia; tekan Perbarui untuk mencoba lagi."
        :(archiveError?.message||"Tidak dapat membaca arsip.");
      resultArchive={files:[],loaded:true,error:message};
    }
    const panel=document.querySelector(".result-archive-panel");
    if(panel&&currentUser?.id===ownerId){panel.outerHTML=renderArchivedResultFiles();bindArchivePanel();}
  })().finally(()=>{archiveLoadPromise=null;});
  return archiveLoadPromise;
}
function renderWorkMonitorContent(){
  const tasks=rootWorkTasks();
  const groups=[
    {id:"queued",label:"Belum dikerjakan",items:tasks.filter(t=>t.status==="queued")},
    {id:"working",label:"Sedang dikerjakan",items:tasks.filter(t=>["in_progress","revision"].includes(t.status))},
    {id:"review",label:"Pemeriksaan hasil",items:tasks.filter(t=>["submitted","failed"].includes(t.status))},
    {id:"done",label:"Selesai terverifikasi",items:tasks.filter(t=>t.status==="approved")}
  ];
  return '<div class="task-board-live">'+groups.map(group=>'<section class="task-board-column" aria-label="'+group.label+'"><header><span><i class="task-board-dot '+group.id+'"></i>'+group.label+'</span><b>'+group.items.length+'</b></header><div class="task-board-cards">'+(group.items.length?group.items.map(taskCard).join(""):'<p class="empty-state">Belum ada tugas pada tahap ini.</p>')+'</div></section>').join("")+'</div><p class="work-list-count">Menampilkan '+tasks.length+' tugas utama dari sistem ZORE.</p>';
}
function bindArchivePanel(){
  const panel=document.querySelector(".result-archive-panel");
  const button=panel?.querySelector("[data-refresh-archive]");
  if(!button||button.dataset.bound==="true")return;
  button.dataset.bound="true";
  button.addEventListener("click",async()=>{
    button.disabled=true;
    button.textContent="Memuat ulang…";
    await loadResultArchive({force:true});
    const refreshed=document.querySelector(".result-archive-panel")?.querySelector("[data-refresh-archive]");
    if(refreshed){refreshed.disabled=false;refreshed.textContent="↻ Perbarui Arsip";}
  });
}
function bindWorkMonitor(){
  const monitor=document.querySelector(".work-monitor");
  if(!monitor||monitor.dataset.filtersBound==="true")return;
  monitor.dataset.filtersBound="true";
  monitor.addEventListener("click",event=>{
    const teamSummary=event.target.closest(".team-report-details > summary");
    if(teamSummary){
      const details=teamSummary.parentElement;
      if(details.dataset.loaded==="true"){event.preventDefault();details.open=!details.open;return;}
      event.preventDefault();
      const task=officeData.tasks.find(item=>String(item.id)===String(details.dataset.teamReportTask));
      if(!task)return;
      const temp=document.createElement("div");temp.innerHTML=renderTeamReport(task,true);
      const expanded=temp.firstElementChild;
      if(expanded){expanded.dataset.loaded="true";expanded.open=true;details.replaceWith(expanded);}
      return;
    }
    const filterButton=event.target.closest("[data-status-filter]");
    if(filterButton){
      activeTaskFilter=filterButton.dataset.statusFilter;activeTaskPage=1;
      const temp=document.createElement("div");temp.innerHTML=renderWorkMonitorContent();monitor.querySelector(".work-stats")?.replaceWith(temp.querySelector(".work-stats"));monitor.querySelector(".work-list")?.replaceWith(temp.querySelector(".work-list"));
      return;
    }
    if(event.target.closest("[data-load-more-tasks]")){activeTaskPage++;const temp=document.createElement("div");temp.innerHTML=renderWorkMonitorContent();monitor.querySelector(".work-stats")?.replaceWith(temp.querySelector(".work-stats"));monitor.querySelector(".work-list")?.replaceWith(temp.querySelector(".work-list"));monitor.querySelector(".work-load-more, .work-list-count")?.remove();const footer=temp.querySelector(".work-load-more, .work-list-count");if(footer)monitor.append(footer);return;}
    if(event.target.closest("#refresh-work"))syncOffice(false);
  });
}
function renderSelfRepairQueue(){
  const taskMap=new Map(officeData.tasks.map(t=>[String(t.id),t]));
  const rows=repairRuns.slice().sort((a,b)=>new Date(b.updated_at||b.created_at)-new Date(a.updated_at||a.created_at)).slice(0,12);
  const labels={analyzing:"Menunggu / menjalankan diagnosis",waiting_for_quota:"Menunggu kuota Gemini",blocked:"Terhambat",repairing:"Sedang diperbaiki karyawan",waiting_division:"Menunggu kolaborasi divisi",testing:"Pemeriksaan hasil",auditing:"Audit hasil",completed:"Selesai",failed:"Gagal"};
  const active=new Set(["analyzing","waiting_for_quota","repairing","waiting_division","testing","auditing"]);
  const count=rows.filter(r=>active.has(r.test_report?.queue_stage||r.status)).length;
  return '<section class="self-repair-queue"><div class="section-heading"><div><span>REPAIR PIPELINE</span><h3>Antrean Self-Repair</h3></div><span class="queue-count">'+count+' aktif</span></div>'+
    (rows.length?'<div class="repair-queue-list">'+rows.map(r=>{
      const task=taskMap.get(String(r.task_id));
      const stage=r.test_report?.queue_stage||r.status;
      const label=labels[stage]||labels[r.status]||r.status;
      const note=r.status==="blocked"&&r.test_report?.paused_for_provider?"Diagnosis tersimpan; menunggu kuota Gemini. Tekan Self-Repair lagi setelah kuota tersedia.":(r.blocked_reason||r.diagnosis||"Belum ada keterangan tambahan.");
      return '<article class="repair-queue-item"><div><strong>'+esc(task?.title||("Tugas "+String(r.task_id).slice(0,8)))+'</strong><small>Versi '+esc(r.source_version)+' → '+esc(r.target_version)+' · '+fmt(r.updated_at||r.created_at)+'</small></div><span class="repair-queue-status '+esc(stage)+'">'+esc(label)+'</span><p>'+esc(note.slice(0,360))+'</p></article>';
    }).join("")+'</div>':'<p class="repair-queue-empty">Belum ada permintaan Self-Repair yang tercatat.</p>')+'</section>';
}
function renderWorkspaceSnapshot(){
  return '<section id="work-monitor" class="work-monitor"><div class="section-heading"><div><span>REAL WORK MONITOR</span><h2>Pemantauan pekerjaan</h2></div><button id="refresh-work" class="secondary">Perbarui</button></div>'+renderSelfRepairQueue()+renderWorkMonitorContent()+'</section>';
}
async function assignTask(event){
  event.preventDefault();const button=event.currentTarget.querySelector("button[type=submit]");const msg=document.querySelector("#task-message");
  const title=document.querySelector("#task-title").value.trim(),instructions=document.querySelector("#task-instructions").value.trim(),idx=Number(document.querySelector("#task-employee").value);
  if(!title)return;button.disabled=true;button.textContent="Mengirim pekerjaan…";msg.textContent="";
  const employee=employeeByIdx(idx);
  if(!employee||employee.workEligible===false){button.disabled=false;button.textContent="Kirim ke sistem kerja AI";msg.textContent="Karyawan ini tidak termasuk susunan pekerjaan dan tidak dapat menerima tugas baru.";return;}
  let agentBrief;
  try{agentBrief=buildEmployeeTaskBrief(employee,title,instructions);}catch(error){button.disabled=false;button.textContent="Kirim ke sistem kerja AI";msg.textContent="Profil agen tidak ditemukan: "+error.message;return;}
  const {data,error}=await supabase.rpc("office_assign_task",{p_idx:idx,p_title:title,p_instr:agentBrief});
  button.disabled=false;button.textContent="Kirim ke sistem kerja AI";
  if(error){msg.textContent="Pekerjaan gagal dikirim: "+error.message;return;}
  msg.textContent="Pekerjaan masuk antrean server. Worker AI akan mengambilnya otomatis.";
  event.currentTarget.reset();
  await syncOffice(true);showNotice("Tugas berhasil masuk antrean. Pantau tahap kerja dan hasil AI di bawah.","success");
}
function buildPomelliHandoffBrief(task){
  const stages=task.chain_id?officeData.tasks.filter(item=>item.chain_id===task.chain_id).sort((a,b)=>Number(a.stage_order||0)-Number(b.stage_order||0)):[task];
  const root=stages.find(item=>Number(item.stage_order||0)===0)||task;
  const manager=stages.find(item=>Number(item.employee_idx)===1&&/pemeriksaan akhir|perencanaan|brief/i.test(item.title||""));
  const visual=stages.find(item=>Number(item.employee_idx)===8);
  const collect=(stage,label)=>{
    if(!stage)return label+": belum ada tahap tersimpan.";
    const reports=officeData.reports.filter(item=>String(item.task_id)===String(stage.id)).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
    const results=resultRows.filter(item=>String(item.task_id)===String(stage.id)).sort((a,b)=>Number(b.version)-Number(a.version));
    const parts=[];
    if(reports[0]?.body)parts.push("Laporan terbaru: "+reports[0].body);
    if(results[0]?.content)parts.push("Hasil kerja tersimpan (versi "+(results[0].version||1)+"): "+results[0].content);
    return label+": "+(parts.join("\\n\\n")||"Tahap tersedia, tetapi belum ada laporan/hasil tersimpan.");
  };
  return [
    "BRIEF KAMPANYE ZORE AI — SERAH TERIMA KE GOOGLE POMELLI",
    "PERAN: Nadia Pratama (Manajer Kreatif) memimpin strategi, tujuan, audiens, pesan dan pemeriksaan. Fajar Nugroho (Desainer Grafis & Editor Video Senior) memimpin art direction, identitas visual dan spesifikasi aset.",
    "",
    "TUGAS ASLI: "+(root.title||task.title),
    "INSTRUKSI PEMILIK: "+(root.instructions||task.instructions||"Tidak ada instruksi tambahan."),
    "",
    collect(manager,"MASUKAN NADIA / PERENCANAAN"),
    "",
    collect(visual,"MASUKAN FAJAR / ARAHAN VISUAL"),
    "",
    "INSTRUKSI POMELLI:",
    "1. Susun konsep brand dan kampanye yang konsisten dengan brief, jangan menambah klaim produk yang tidak diberikan.",
    "2. Buat beberapa variasi aset visual yang relevan dengan kanal publikasi dan target audiens.",
    "3. Sertakan headline, caption, CTA, rekomendasi format/rasio, palet warna, tipografi, komposisi dan gaya visual.",
    "4. Jaga konsistensi antar aset dan gunakan teks Bahasa Indonesia yang benar.",
    "5. Pisahkan konsep, aset yang benar-benar berhasil dibuat, dan aset yang masih berupa rekomendasi. Jangan mengaku membuat file yang tidak tersedia.",
    "",
    "HASIL YANG HARUS DIKEMBALIKAN KE ZORE AI:",
    "- File gambar/desain final dan variasinya.",
    "- Caption, headline, CTA dan format publikasi.",
    "- Catatan aset yang belum selesai atau perlu revisi.",
    "- Unggah file dan catatan tersebut pada tugas pemasaran ZORE AI agar Nadia dapat memeriksa kesesuaian brief dan Fajar dapat melakukan revisi."
  ].join("\\n");
}
async function copyPomelliBrief(value){
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(value);return;}
  const area=document.createElement("textarea");area.value=value;area.setAttribute("readonly","");
  area.style.position="fixed";area.style.opacity="0";document.body.appendChild(area);area.select();
  const copied=document.execCommand("copy");area.remove();
  if(!copied)throw new Error("Clipboard tidak tersedia pada browser ini.");
}
async function handleWorkListClick(event){
  const target=event.target instanceof Element?event.target:null;
  if(!target)return;
  const retryButton=target.closest("[data-retry-task]");
  if(retryButton){
    const taskId=retryButton.dataset.retryTask;
    if(!taskId||!window.confirm("Jalankan Self-Repair AI? Sistem akan membaca riwayat, menganalisis akar masalah, meminta tinjauan divisi bila perlu, lalu membuat versi revisi. Hasil lama tetap disimpan."))return;
    const original=retryButton.textContent;retryButton.disabled=true;retryButton.textContent="Memasukkan ke antrean…";
    const {data,error}=await supabase.functions.invoke("office-self-repair",{body:{task_id:taskId}});
    let detail=data||{};
    if(error?.context?.json){try{detail=await error.context.json();}catch{}}
    if(error||!detail?.ok){
      retryButton.disabled=false;retryButton.textContent=original;
      if(detail?.run_id&&(detail?.already_running||error?.context?.status===409)){
        await syncOffice(true);showNotice("Self-Repair untuk tugas ini sudah berjalan. Permintaan ganda tidak dibuat; pantau status diagnosis dan revisinya.","info");return;
      }
      const reason=detail?.error||error?.message||"respons backend tidak valid";
      showNotice("Self-Repair gagal: "+reason,"error");return;
    }
    await syncOffice(true);
    showNotice(detail.requires_authorization?"Tindakan berisiko tinggi ditahan untuk otorisasi; pekerjaan rutin tidak dihentikan.":detail.blocked?"Self-Repair dihentikan setelah batas percobaan. Lihat laporan untuk analisis berikutnya.":detail.already_running?"Self-Repair sudah berjalan; sistem melanjutkan proses yang sama.":"Diagnosis tersimpan. Revisi versi baru diteruskan ke antrean karyawan AI.","success");
    return;
  }
  const downloadButton=target.closest("[data-download-result]");
  if(downloadButton){
    const result=resultRows.find(item=>String(item.id)===String(downloadButton.dataset.downloadResult));
    if(!result||!result.storage_path||!result.file_name){showNotice("File hasil belum tersedia di penyimpanan.","error");return;}
    const original=downloadButton.textContent;downloadButton.disabled=true;downloadButton.textContent="Memeriksa file…";
    try{
      const {data,error}=await supabase.functions.invoke("office-artifact",{body:{task_id:result.task_id,version:Number(result.version)}});
      if(error)throw new Error(error.message||"Gagal memeriksa file.");
      if(!data?.ok||!data.file?.ready||!data.file?.download_url)throw new Error(data?.error||"File belum tersimpan atau tidak dapat diverifikasi.");
      const link=document.createElement("a");link.href=data.file.download_url;link.download=data.file.name||result.file_name;link.rel="noopener";document.body.appendChild(link);link.click();link.remove();
      showNotice("File hasil terverifikasi dan unduhan dimulai.","success");
    }catch(error){showNotice("Unduhan gagal: "+(error?.message||"File tidak tersedia."),"error");}
    finally{downloadButton.disabled=false;downloadButton.textContent=original;}
    return;
  }
  const zipButton=target.closest("[data-download-zip]");
  if(zipButton){
    const original=zipButton.textContent;zipButton.disabled=true;zipButton.textContent="Menyusun ZIP…";
    try{
      const {data,error}=await supabase.functions.invoke("office-artifact",{body:{task_id:zipButton.dataset.downloadZip,version:Number(zipButton.dataset.zipVersion),create_zip:true}});
      if(error)throw new Error(error.message||"Gagal membuat ZIP.");
      if(!data?.ok||!data.zip?.ready||!data.zip?.download_url)throw new Error(data?.error||"ZIP belum berhasil dibuat dan diverifikasi.");
      const link=document.createElement("a");link.href=data.zip.download_url;link.download=data.zip.name||"hasil-lengkap.zip";link.rel="noopener";document.body.appendChild(link);link.click();link.remove();
      showNotice("ZIP berisi "+data.zip.file_count+" file berhasil disimpan dan diverifikasi.","success");
    }catch(error){showNotice("ZIP gagal dibuat: "+(error?.message||"Kesalahan penyimpanan."),"error");}
    finally{zipButton.disabled=false;zipButton.textContent=original;}
    return;
  }
  const artifactButton=target.closest("[data-open-artifacts]");
  if(artifactButton){await openTaskArtifacts(artifactButton.dataset.openArtifacts,Number(artifactButton.dataset.artifactVersion),artifactButton);return;}
  const previewButton=target.closest("[data-preview-result]");
  if(previewButton){
    const result=resultRows.find(item=>String(item.id)===String(previewButton.dataset.previewResult));
    if(!result){showNotice("Hasil pekerjaan tidak ditemukan. Perbarui daftar pekerjaan.","error");return;}
    openResultPreview(result);return;
  }
  const pomelliButton=target.closest("[data-pomelli-task]");
  if(pomelliButton){
    const task=officeData.tasks.find(item=>String(item.id)===String(pomelliButton.dataset.pomelliTask));
    if(!task){showNotice("Tugas pemasaran tidak ditemukan. Perbarui daftar pekerjaan.","error");return;}
    const prompt=buildPomelliHandoffBrief(task);
    // Open Pomelli directly during the click gesture so the browser does not block the tab.
    const popup=window.open("https://labs.google.com/pomelli/about","_blank");
    try{
      await copyPomelliBrief(prompt);
      showNotice(popup?"Brief Nadia + arahan visual Fajar berhasil disalin. Tempelkan di Pomelli, buat aset, lalu unggah hasilnya kembali ke tugas ZORE AI untuk pemeriksaan.":"Brief berhasil disalin. Jika Pomelli tidak terbuka, buka dari kartu Alat AI Google lalu tempelkan brief.","success");
    }catch(error){
      if(popup)popup.close();
      showNotice("Brief belum tersalin: "+(error?.message||"Clipboard tidak tersedia.")+". Coba salin ulang dari tugas.","error");
    }
    return;
  }
  const cancelButton=target.closest("[data-cancel-delete]");
  if(cancelButton){cancelButton.closest(".delete-confirmation")?.remove();return;}
  const confirmButton=target.closest("[data-confirm-delete]");
  if(confirmButton){
    const taskId=confirmButton.dataset.confirmDelete;
    const card=confirmButton.closest(".work-card");
    const deleteButton=card?.querySelector("[data-delete-task]");
    if(!taskId||!deleteButton){showNotice("Data tugas tidak ditemukan. Muat ulang halaman.","error");return;}
    await performTaskDeletion(taskId,deleteButton);
    return;
  }
  const deleteButton=target.closest("[data-delete-task]");
  if(deleteButton){
    const card=deleteButton.closest(".work-card");
    const taskId=deleteButton.dataset.deleteTask;
    const title=card?.querySelector("h3")?.textContent?.trim()||"tugas ini";
    if(!taskId){showNotice("ID tugas tidak terbaca. Muat ulang halaman lalu coba lagi.","error");return;}
    if(card.querySelector(".delete-confirmation"))return;
    const confirmation=document.createElement("div");
    confirmation.className="delete-confirmation";
    confirmation.style.cssText="margin-top:12px;padding:14px;border:1px solid #d97706;border-radius:10px;background:rgba(217,119,6,.10);display:flex;flex-wrap:wrap;align-items:center;gap:10px";
    const message=document.createElement("span");
    message.textContent='Yakin ingin menghapus "'+title+'"? Tindakan ini tidak dapat dibatalkan.';
    message.style.cssText="flex:1 1 100%;font-weight:600";
    const yes=document.createElement("button");
    yes.type="button";yes.textContent="Ya, hapus permanen";yes.dataset.confirmDelete=taskId;
    yes.style.cssText="padding:10px 14px;border:0;border-radius:8px;background:#b91c1c;color:white;font-weight:700";
    const no=document.createElement("button");
    no.type="button";no.textContent="Batal";no.dataset.cancelDelete="true";
    no.style.cssText="padding:10px 14px;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit";
    confirmation.append(message,yes,no);
    deleteButton.insertAdjacentElement("afterend",confirmation);
    return;
  }
  const copyButton=target.closest("[data-copy-text]");
  if(copyButton){
    const text=decodeURIComponent(copyButton.dataset.copyText||"");
    try{
      if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);}
      else{
        const area=document.createElement("textarea");area.value=text;area.style.position="fixed";area.style.opacity="0";
        document.body.appendChild(area);area.select();const copied=document.execCommand("copy");area.remove();
        if(!copied)throw new Error("Clipboard tidak tersedia");
      }
      const original=copyButton.textContent;copyButton.textContent="Tersalin!";copyButton.disabled=true;
      setTimeout(()=>{copyButton.textContent=original;copyButton.disabled=false;},1400);
    }catch(error){showNotice("Tidak dapat menyalin otomatis. Tekan lama teks laporan untuk menyalinnya.","error");}
    return;
  }
  await handleReview(event);
}
async function performTaskDeletion(taskId,deleteButton){
  deleteButton.disabled=true;deleteButton.textContent="Menghapus…";
  const task=officeData.tasks.find(item=>String(item.id)===String(taskId));
  const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let deletion;
  try{
    if(uuidPattern.test(String(taskId))){
      deletion=await supabase.from("office_tasks").delete({count:"exact"}).eq("id",taskId);
    }else if(task?.title&&task?.instructions!=null&&Number.isInteger(Number(task.employee_idx))&&Number.isInteger(Number(task.stage_order))){
      // Older office_sync records may expose a malformed id. Resolve the real DB UUID
      // by an exact composite match; never delete when the match is ambiguous.
      const {data:matches,error:lookupError}=await supabase.from("office_tasks").select("id")
        .eq("title",task.title).eq("instructions",task.instructions)
        .eq("employee_idx",Number(task.employee_idx)).eq("stage_order",Number(task.stage_order));
      if(lookupError)throw lookupError;
      if(!matches||matches.length!==1||!uuidPattern.test(String(matches[0].id))){
        throw new Error(matches?.length>1?"Ditemukan lebih dari satu tugas yang cocok. Tidak ada data yang dihapus.":"Data tugas tidak ditemukan dengan pencocokan aman. Tidak ada data yang dihapus.");
      }
      deletion=await supabase.from("office_tasks").delete({count:"exact"}).eq("id",matches[0].id);
    }else{
      throw new Error("Data tugas belum memiliki informasi yang cukup untuk pencocokan aman. Tidak ada data yang dihapus.");
    }
  }catch(err){
    deleteButton.disabled=false;deleteButton.textContent="Hapus tugas";
    showNotice("Tugas belum terhapus: "+(err?.message||"Koneksi database gagal."),"error");return;
  }
  const {error,count}=deletion||{};
  if(error||count!==1){
    deleteButton.disabled=false;deleteButton.textContent="Hapus tugas";
    showNotice("Tugas belum dapat dipastikan terhapus: "+(error?.message||(count===0?"Data tugas tidak ditemukan.":"Database tidak mengonfirmasi tepat satu tugas terhapus.")),"error");return;
  }
  officeData.tasks=officeData.tasks.filter(item=>String(item.id)!==String(taskId));
  officeData.reports=officeData.reports.filter(item=>String(item.task_id)!==String(taskId));
  resultRows=resultRows.filter(item=>String(item.task_id)!==String(taskId));
  const monitor=document.querySelector(".work-monitor");
  if(monitor){
    const temp=document.createElement("div");temp.innerHTML=renderWorkspaceSnapshot();
    const updated=temp.querySelector(".work-monitor");monitor.replaceWith(updated);
    updated.querySelector("#refresh-work")?.addEventListener("click",()=>syncOffice(true));
  }
  showNotice("Tugas berhasil dihapus dan langsung dihilangkan dari layar.","success");
}
async function handleReview(event){
  const approve=event.target.closest("[data-approve]"),revise=event.target.closest("[data-revise]");if(!approve&&!revise)return;
  const id=approve?.dataset.approve||revise?.dataset.revise;let note=null,ok=!!approve;
  if(!ok){note=prompt("Tuliskan bagian yang harus diperbaiki:");if(note===null)return;}
  const {error}=await supabase.rpc("office_review_task",{p_task:id,p_approve:ok,p_note:note});
  if(error){showNotice("Tinjauan gagal disimpan: "+error.message,"error");return;}
  await syncOffice(true);showNotice(ok?"Hasil disetujui.":"Revisi dikirim kembali ke antrean.","success");
}
async function enterWorkspace(user){
  if((user.email||"").toLowerCase()!==OWNER_EMAIL){await supabase.auth.signOut();renderAuth("Akun "+(user.email||"ini")+" bukan akun CEO yang terdaftar. Gunakan "+OWNER_EMAIL+".");return;}
  currentUser=user;
  const {error}=await supabase.rpc("office_sync");
  if(error){renderAuth("Akun masuk, tetapi ruang kerja belum dapat dibuka: "+error.message);return;}
  await syncOffice(false);renderWorkspace();
  if(syncTimer)clearInterval(syncTimer);
  syncTimer=setInterval(()=>syncOffice(false),20000);
}
async function boot(){
  startZoreSmoothScroll();
  if(!supabase){renderAuth("Konfigurasi koneksi belum tersedia. Periksa pengaturan proyek.");return;}
  const {data:{session}}=await supabase.auth.getSession();
  if(session?.user)await enterWorkspace(session.user);else renderAuth();
  supabase.auth.onAuthStateChange((_event,session)=>{if(session?.user){if(!currentUser||currentUser.id!==session.user.id)setTimeout(()=>enterWorkspace(session.user),0);}else{currentUser=null;if(syncTimer)clearInterval(syncTimer);renderAuth();}});
}
boot();
