import "./styles.css";
import "lenis/dist/lenis.css";
import "../office.css";
import { animate, hover, inView } from "motion";
import Lenis from "lenis";
import { supabase } from "./supabase.js";
import { EMPLOYEE_PROFILES, ORG_DEPARTMENTS, getCharacterState, getCollaborators } from "./employee-character-system.js";
import { buildEmployeeTaskBrief } from "./ai-agent-policy.js";
import { createTaskMp4 } from "./task-video.js";
import { createPiperFallbackAudio } from "./piper-fallback.js";
import { renderStoryboardToolchain, bindStoryboardToolchain } from "./storyboard-toolchain.js";
import { renderFreeCreativeTools } from "./free-creative-policy.js";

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

let currentUser=null, officeData={tasks:[],reports:[],activity:[]}, resultRows=[], selectedEmployee=EMPLOYEE_PROFILES[0], syncTimer=null;
let googleNotebookAccessToken=null, notebookAutoSyncPaused=false, activeTaskFilter="queue", activeTaskPage=1;
supabase?.auth.onAuthStateChange((event,session)=>{if(session?.provider_token)googleNotebookAccessToken=session.provider_token;if(event==="SIGNED_OUT")googleNotebookAccessToken=null;});
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt=v=>v?new Date(v).toLocaleString("id-ID",{dateStyle:"short",timeStyle:"short"}):"—";
const employeeByIdx=idx=>EMPLOYEE_PROFILES.find(e=>e.idx===Number(idx));
const statusLabel={queued:"Dalam antrean",in_progress:"Sedang dikerjakan",submitted:"Menunggu pemeriksaan",revision:"Perlu revisi",approved:"Disetujui",failed:"Gagal"};
function taskStatusLabel(task){
  const status=task.status||"queued";
  const latest=resultRows.filter(r=>String(r.task_id)===String(task.id)).sort((a,b)=>Number(b.version)-Number(a.version))[0];
  if(status==="submitted"&&latest?.build_status==="queued")return String(latest.build_workflow_url||"").includes("employee-video-production-worker")?"MENUNGGU PRODUKSI MP4":"Menunggu build";
  if(status==="submitted"&&latest?.build_status==="in_progress")return String(latest.build_workflow_url||"").includes("employee-video-production-worker")?(latest.build_progress?.current_stage||"PRODUKSI VIDEO BERJALAN"):"Build sedang berjalan";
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
  const specialistProfiles=EMPLOYEE_PROFILES.filter(e=>e.level>=2);
  const assignedIds=new Set(departments.flatMap(d=>d.members));
  const unassigned=specialistProfiles.filter(e=>!assignedIds.has(e.id));
  if(unassigned.length)departments.push({name:"Belum Dikelompokkan",description:"Karyawan spesialis yang belum memiliki unit khusus",members:unassigned.map(e=>e.id)});
  const specialistIds=new Set(specialistProfiles.map(e=>e.id));
  const manager=EMPLOYEE_PROFILES.find(e=>e.id==="office-employee-1");
  return `<section class="org-section">
    <div class="section-heading"><div><span>ORGANIZATION CHART</span><h2>Struktur Organisasi Karyawan</h2></div><span>${EMPLOYEE_PROFILES.length} PERSONEL · ${departments.length} DIVISI PRODUKSI</span></div>
    <p class="org-structure-note">Garis komando: Direktur Utama menetapkan arah dan keputusan akhir. Manajer Kreatif mengoordinasikan seluruh spesialis, membagi pekerjaan, memeriksa hasil, lalu melaporkan hasil akhir kepada Direktur Utama.</p>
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
  "CEO":["Gemini untuk analisis strategi dan keputusan","Hermes Agent + GroqCloud untuk tinjauan independen bila workflow review tersedia"],
  "AI Creative Manager":["Gemini untuk perencanaan, pembagian tugas, dan QA","Hermes Agent + GroqCloud untuk tinjauan independen bila workflow review tersedia","Google Search grounding bila riset web diaktifkan"],
  "AI Scriptwriter":["Gemini untuk ide, struktur cerita, dialog, dan naskah","Google Search grounding bila riset web diaktifkan","Gemini Notebook opsional; perlu dokumen/hasil impor dari pemilik"],
  "AI Storyboard Artist":["Gemini untuk breakdown adegan, shot list, dan prompt panel","Krita untuk aset/panel 2D melalui runner produksi bila workflow dijalankan","Blender bila brief membutuhkan previs atau aset 3D","FFmpeg untuk animatic/video pratinjau bila workflow dijalankan"],
  "AI Character Designer":["Gemini untuk konsep, anatomi, kostum, ekspresi, dan model sheet","Krita untuk ilustrasi dan aset 2D melalui runner produksi","Blender bila desain perlu model 3D"],
  "AI Background Artist":["Gemini untuk environment, perspektif, lighting, dan color script","Krita untuk background 2D melalui runner produksi","Blender untuk environment 3D bila diminta"],
  "AI 2D Animator":["Gemini untuk arahan gerak, keyframe, timing, dan skrip produksi","Krita untuk aset/frame 2D melalui runner produksi","FFmpeg/FFprobe untuk ekspor dan pemeriksaan video","faster-whisper untuk transkripsi/subtitle bila diperlukan"],
  "AI Cleanup & Color Artist":["Gemini untuk arahan cleanup, warna, dan QA visual","Krita untuk cleanup/pewarnaan aset 2D melalui runner produksi","FFmpeg untuk encoding hasil video bila diperlukan"],
  "AI Graphic Designer & Video Editor":["Gemini untuk art direction, desain, dan rencana editing","FFmpeg/FFprobe untuk editing, encoding, dan QA video","Stitch opsional untuk referensi UI; perlu dijalankan dan diimpor manual"],
  "AI 3D Modeler":["Gemini untuk spesifikasi modeling dan skrip Blender Python","Blender Worker untuk modeling, material, render, dan ekspor .blend/.glb"],
  "AI 3D Animator":["Gemini untuk arahan rigging, gerak, dan skrip Blender Python","Blender Worker untuk rigging, animasi, dan render","FFmpeg untuk merangkai frame menjadi video bila diminta"],
  "AI Visual Reverse Engineer & Code Specialist":["Gemini untuk analisis kode, debugging, dan implementasi","Hermes Agent + GroqCloud untuk tinjauan independen bila workflow review tersedia","Toolchain proyek: JavaScript/TypeScript, browser/build/test yang tersedia pada runner"]
};
function renderAiStack(employee){
  const tools=EMPLOYEE_AI_TOOLS[employee.role]||["Gemini sebagai model inti; alat produksi dipilih berdasarkan kebutuhan brief."];
  const assigned=officeData.tasks.filter(t=>Number(t.employee_idx)===employee.idx);
  const recent=assigned.flatMap(t=>resultRows.filter(r=>String(r.task_id)===String(t.id)).map(r=>({task:t,result:r}))).sort((a,b)=>new Date(b.result.created_at||0)-new Date(a.result.created_at||0))[0];
  return `<section class="employee-ai-stack"><div class="employee-ai-heading"><span>AI STACK & TOOLCHAIN</span><h3>AI dan alat kerja yang digunakan</h3></div><div class="ai-stack-grid"><article><span class="ai-stack-label">MODEL AI INTI</span><strong>Gemini 3.8 Flash</strong><p>Model utama backend ZORE AI. Fallback kode saat ini mencakup Gemini 3.5 Flash Lite jika model utama gagal.</p></article><article><span class="ai-stack-label">REVIEW INDEPENDEN</span><strong>Hermes Agent + GroqCloud</strong><p>Jalur review terpisah yang diminta oleh instruksi worker; hasil hanya dianggap digunakan jika workflow/callback benar-benar tercatat.</p></article><article><span class="ai-stack-label">ALAT KHUSUS JABATAN</span><ul>${tools.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></article><article><span class="ai-stack-label">FASILITAS PRODUKSI BERSAMA</span><ul><li>FFmpeg dan FFprobe: editing, ekspor, dan pemeriksaan audio/video.</li><li>faster-whisper: transkripsi dan subtitle.</li><li>HandBrakeCLI: optimasi ukuran video.</li><li>Krita dan Blender: aset 2D/3D melalui runner produksi.</li></ul><p>Fasilitas bersama tidak otomatis aktif untuk setiap tugas; dipanggil hanya bila relevan dan workflow tersedia.</p></article></div><p class="ai-stack-usage"><strong>Rekam hasil terbaru:</strong> ${recent?`${esc(recent.result.model||"Model tidak tercatat")} · tugas “${esc(recent.task.title)}” · ${fmt(recent.result.created_at)}`:"Belum ada hasil tugas tersimpan untuk karyawan ini."}</p><p class="ai-stack-disclaimer">Catatan: daftar ini menunjukkan konfigurasi dan alat yang tersedia/direncanakan untuk dipanggil sesuai tugas, bukan bukti bahwa semua alat telah dijalankan pada setiap pekerjaan. Gemini Notebook dan Stitch bersifat opsional/manual; jangan dianggap otomatis terhubung.</p></section>`;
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
function renderResultToolbar(result, approved=false, finalProduct=false){
  const fileReady=!!(result.storage_path&&result.file_name);
  const canDownload=approved&&fileReady;
  const preview=canDownload&&previewHtmlFor(result)!==null&&["passed","not_required"].includes(result.build_status||"not_required")
    ?'<button type="button" class="secondary" data-preview-result="'+esc(result.id)+'">Lihat Pratinjau</button>':'';
  const buildStatus=result.build_status||"not_required";
  const isVideoProduction=String(result.build_workflow_url||"").includes("employee-video-production-worker.yml")||result.content_type==="video/mp4";
  const videoPlay=canDownload&&isVideoProduction&&buildStatus==="passed"
    ?'<button type="button" class="secondary" data-open-artifacts="'+esc(result.task_id)+'" data-artifact-version="'+esc(result.version)+'">Putar Video</button>':'';
  const isBrowserQA=String(result.build_workflow_url||"").includes("chrome-devtools-mcp.yml");
  const buildLabels=isBrowserQA?{queued:"MENUNGGU QA BROWSER",in_progress:"QA BROWSER BERJALAN",passed:"QA BROWSER LULUS",failed:"QA BROWSER GAGAL",cancelled:"QA BROWSER DIBATALKAN",not_required:"QA BROWSER TIDAK DIPERLUKAN"}:isVideoProduction?{queued:"MENUNGGU PRODUKSI",in_progress:"RENDER / EKSPOR MP4",passed:"VIDEO MP4 BERHASIL",failed:"PRODUKSI VIDEO GAGAL",cancelled:"PRODUKSI VIDEO DIBATALKAN",not_required:"VIDEO BELUM DIMINTA"}:{queued:"MENUNGGU BUILD",in_progress:"BUILD BERJALAN",passed:"BUILD BERHASIL",failed:"BUILD GAGAL",cancelled:"BUILD DIBATALKAN",not_required:"BUILD TIDAK DIPERLUKAN"};
  const buildClass=buildStatus==="passed"?"passed":buildStatus==="failed"||buildStatus==="cancelled"?"failed":["queued","in_progress"].includes(buildStatus)?"pending":"neutral";
  const badge='<span class="build-status '+buildClass+'">'+(buildLabels[buildStatus]||esc(buildStatus))+'</span>';
  const fileCount=Array.isArray(result.files_manifest)?result.files_manifest.length:0;
  const files=canDownload?'<button type="button" class="secondary" data-open-artifacts="'+esc(result.task_id)+'" data-artifact-version="'+esc(result.version)+'">Lihat File ('+(fileCount+1)+')</button>':'';
  const download='<button type="button" class="'+(finalProduct?'primary':'secondary')+' download-result" data-download-result="'+esc(result.id)+'" '+(canDownload?'':'disabled title="Aktif setelah file tersimpan dan hasil diserahkan"')+'>'+(finalProduct?'UNDUH HASIL AKHIR':isVideoProduction?"Unduh MP4":"Unduh File")+'</button>';
  const zip=finalProduct?'':'<button type="button" class="secondary download-all-results" data-download-zip="'+esc(result.task_id)+'" data-zip-version="'+esc(result.version)+'" '+(canDownload?'':'disabled title="Aktif setelah file tersimpan dan hasil diserahkan"')+'>Unduh Semua Hasil (ZIP)</button>';
  const logs=result.build_workflow_url?'<a class="secondary build-log-link" href="'+esc(result.build_workflow_url)+'" target="_blank" rel="noopener noreferrer">'+(isBrowserQA?"Lihat laporan QA":"Lihat laporan build")+'</a>':'';
  const progressStage=isVideoProduction&&result.build_progress?.current_stage?'<small class="build-stage-inline">'+esc(result.build_progress.current_stage)+'</small>':"";
  const error=result.build_error?'<small class="build-error-inline">'+esc(result.build_error)+'</small>':'';
  const bytes=Number(result.main_file_size_bytes||0);
  const sizeLabel=fileReady&&bytes>0?'<small class="result-file-meta">Ukuran: '+(bytes>=1048576?(bytes/1048576).toFixed(2)+' MB':Math.max(1,Math.round(bytes/1024))+' KB')+'</small>':'';
  const verification=!fileReady?'<small class="build-error-inline">Produk utama belum tersimpan sebagai file nyata.</small>':buildStatus==='passed'?'<small class="build-stage-inline">VERIFIKASI BUILD LULUS · file utama tersedia.</small>':buildStatus==='failed'?'<small class="build-error-inline">VERIFIKASI GAGAL · perlu revisi.</small>':buildStatus==='not_required'?'<small class="build-stage-inline">FILE TERSIMPAN · pemeriksaan khusus belum tercatat.</small>':'<small class="build-stage-inline">MENUNGGU VERIFIKASI PRODUK.</small>';
  return '<div class="result-toolbar"><small>Versi '+esc(result.version)+' · '+fmt(result.created_at)+'</small>'+sizeLabel+badge+'<button type="button" class="secondary copy-report" data-copy-text="'+encodeURIComponent(result.content||"")+'">Salin Hasil</button>'+download+zip+videoPlay+preview+files+logs+verification+progressStage+error+'</div>';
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
          if(file.content_type==="video/mp4"){
            const player=document.createElement("video");player.className="result-preview-frame";player.controls=true;player.playsInline=true;player.preload="metadata";player.src=file.preview_url;player.setAttribute("aria-label","Putar video MP4 hasil produksi");previewHost.append(player);
          }else{
            const frame=document.createElement("iframe");frame.className="result-preview-frame";frame.title="Preview "+file.path;frame.setAttribute("sandbox","");frame.src=file.preview_url;previewHost.append(frame);
          }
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
  const author=Number(stage.stage_order||0)===0?"Manajer / perencana alur":(employee?.name||"Karyawan");
  return `<article class="team-stage"><div class="team-stage-head"><div><span class="team-stage-number">TAHAP ${Number(stage.stage_order||0)+1} · ${esc(employee?.title||"Perencanaan manajer")}</span><h4>${esc(stage.title)}</h4><small>Penanggung jawab: ${esc(author)}</small></div><span class="task-status ${esc(status)}">${esc(taskStatusLabel(stage))}</span></div><p class="team-stage-summary">${esc((stage.instructions||"").slice(0,220))}</p><details class="stage-detail"><summary>Lihat detail pekerjaan, laporan, dan hasil</summary>
  <p class="team-stage-instructions">${esc(stage.instructions||"Instruksi tahap tidak tersedia.")}</p>
  <div class="team-stage-meta"><span>Mulai: ${fmt(stage.started_at||stage.locked_at)}</span><span>Diserahkan: ${fmt(stage.completed_at)}</span><span>Versi: ${esc(stage.version||1)}</span></div>
  <section class="employee-report-block"><h5>Laporan karyawan</h5>${reports.length?reports.map(r=>`<div class="employee-report-entry"><div class="report-entry-head"><strong>${esc(r.kind==="final"?"Laporan hasil":r.kind==="issue"?"Kendala":r.kind==="revision"?"Catatan revisi":"Catatan sistem")}</strong><small>${fmt(r.created_at)} · ${esc(author)}</small></div><p>${esc(r.body)}</p><button type="button" class="secondary copy-report" data-copy-text="${encodeURIComponent(r.body)}">Salin laporan</button></div>`).join(""):'<p class="report-empty">Belum ada laporan dari tahap ini.</p>'}</section>
  <section class="employee-deliverables">${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||'')?'<h5>HASIL AKHIR · PRODUK UTAMA</h5>':'<h5>Hasil kerja tahap ini</h5>'}${results.length?results.map(r=>`<div class="result-body">${renderResultToolbar(r,["approved","submitted"].includes(status),Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||''))}${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||'')?'<p class="team-report-intro">Produk utama mengikuti format pada instruksi asli. Laporan, source code, aset, dan audit disimpan terpisah sebagai arsip tim.</p>':''}<pre>${esc(r.content)}</pre></div>`).join(""):'<p class="report-empty">Belum ada file produk akhir yang tersimpan.</p>'}</section>${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||'')&&results.length?'<section class="employee-activity-block"><h5>ARSIP PEKERJAAN TIM</h5><p>Laporan karyawan, source code, skrip, aset, dan catatan pemeriksaan—terpisah dari produk utama.</p>'+results.map(r=>'<button type="button" class="secondary download-all-results" data-download-zip="'+esc(r.task_id)+'" data-zip-version="'+esc(r.version)+'">UNDUH SEMUA ARSIP (ZIP)</button> <button type="button" class="secondary" data-open-artifacts="'+esc(r.task_id)+'" data-artifact-version="'+esc(r.version)+'">Lihat isi arsip</button>').join('')+'</section>':''}
  <section class="employee-activity-block"><h5>Jejak aktivitas</h5>${activities.length?activities.map(a=>`<p><time>${fmt(a.created_at)}</time> · ${esc(a.message)}</p>`).join(""):'<p class="report-empty">Belum ada aktivitas tercatat untuk tahap ini.</p>'}</section>
  </details>${stage.last_error?'<p class="task-error">Kendala sistem: '+esc(stage.last_error)+'</p>':""}${Number(stage.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(stage.title||"")&&status==="submitted"?'<div class="review-actions"><button data-approve="'+esc(stage.id)+'" class="approve">Setujui hasil akhir</button><button data-revise="'+esc(stage.id)+'" class="secondary">Minta revisi akhir</button></div>':""}${status==="failed"?'<div class="review-actions"><button type="button" data-retry-task="'+esc(stage.id)+'" class="approve">Coba ulang tahap ini</button><small>Percobaan baru membuat versi baru dan mempertahankan hasil lama.</small></div>':""}</article>`;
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
  const isFinalMerge=!!task.chain_id&&Number(task.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(task.title||"")&&["submitted","approved"].includes(status);
  const videoAction=isFinalMerge&&results.length>0?'<div class="task-video-actions"><button type="button" class="secondary make-task-video" data-make-video="'+esc(task.id)+'">Buat MP4 + dubbing hasil gabungan</button><small>MP4 dibuat hanya dari keluaran final manajer setelah pemeriksaan dan penggabungan. Narasi suara Bahasa Indonesia disertakan.</small></div>':"";
  const isMarketing=/pemasaran|marketing|kampanye|brand|promosi|iklan|caption|konten sosial/i.test((task.title||"")+" "+(task.instructions||""));
  const pomelliAction=isMarketing?'<div class="task-video-actions pomelli-handoff"><button type="button" class="secondary" data-pomelli-task="'+esc(task.id)+'">Siapkan brief karyawan untuk Pomelli</button><small>Nadia: strategi & brief. Fajar: arahan visual & kebutuhan aset. Brief dilengkapi hasil kerja tim yang sudah tersimpan; setelah membuat aset di Pomelli, unggah hasilnya kembali pada tugas ini untuk pemeriksaan Nadia.</small></div>':"";
  return `<article class="work-card"><div class="work-card-head"><div><span class="work-employee">${esc(e?.name||"Tim ZORE AI")} · Tahap ${Number(task.stage_order||0)+1}</span><h3>${esc(task.title)}</h3></div><span class="task-status ${esc(status)}">${esc(taskStatusLabel(task))}</span></div><p class="work-card-summary">${esc((task.instructions||"").replace(/\\s+/g," ").trim().slice(0,180))}${(task.instructions||"").length>180?"…":""}</p><details class="task-instructions-detail"><summary>Lihat instruksi lengkap</summary><p>${esc(task.instructions||"Instruksi tidak tersedia.")}</p></details><div class="task-meta"><span>Prioritas: ${esc(task.priority||"normal")}</span><span>Dibuat: ${fmt(task.created_at)}</span><span>${isAi?"Progres dari proses AI":"Status antrean"}</span></div><div class="progress-track"><i style="width:${Math.max(0,Math.min(100,progress*100))}%"></i></div><div class="progress-caption">${isAi?Math.round(progress*100)+"%":"Progres belum diverifikasi sebagai hasil AI"}</div>${task.last_error?'<p class="task-error">'+esc(task.last_error)+'</p>':""}${reports.length?'<details class="result-details"><summary>Laporan tahap ini ('+reports.length+')</summary>'+reports.map(r=>'<div class="manager-report-wrap"><p class="manager-report"><strong>'+esc(r.kind==="final"?"Laporan hasil":r.kind==="issue"?"Kendala":r.kind==="revision"?"Revisi":"Catatan sistem")+' · '+fmt(r.created_at)+'</strong><br>'+esc(r.body)+'</p><button type="button" class="secondary copy-report" data-copy-text="'+encodeURIComponent(r.body)+'">Salin laporan</button></div>').join("")+'</details>':""}${results.length?'<details class="result-details"><summary>Hasil kerja AI ('+results.length+')</summary>'+results.map(r=>'<div class="result-body">'+renderResultToolbar(r,["approved","submitted"].includes(status))+'<pre>'+esc(r.content)+'</pre></div>').join("")+'</details>':""}${videoAction}${pomelliAction}${renderTeamReport(task)}${status==="submitted"&&(!task.chain_id||Number(task.stage_order||0)===0)?'<div class="review-actions"><button data-approve="'+esc(task.id)+'" class="approve">Setujui rencana kerja awal</button><button data-revise="'+esc(task.id)+'" class="secondary">Ubah rencana</button></div>':""}<div class="task-management"><button type="button" class="delete-task" data-delete-task="${esc(task.id)}" aria-label="Hapus tugas">Hapus tugas</button></div></article>`;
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
function renderGoogleTools(){
  const tools=[
    {name:"Pomelli",tag:"KONTEN & PEMASARAN",desc:"Alur pemasaran bertahap: Nadia menyusun strategi dan brief, Fajar menerjemahkannya menjadi arahan visual, lalu tim memakai Pomelli untuk membuat aset kampanye. Brief mengambil instruksi dan hasil kerja tim yang sudah tersimpan. Aset keluaran Pomelli diunggah kembali ke tugas ZORE AI untuk pemeriksaan manual; belum ada API publik untuk sinkronisasi otomatis.",url:"https://labs.google.com/pomelli/about",status:"Alur karyawan + serah-terima manual",action:"Buka Pomelli"},
    {name:"Stitch",tag:"DESAIN WEBSITE & UI",desc:"Rancang tampilan website dan prototipe. Hasil desain/kode dapat diekspor untuk diterapkan.",url:"https://stitch.withgoogle.com",status:"Bantuan manual",action:"Buka Stitch"},
    {name:"Gemini Notebook",tag:"RISET & DOKUMEN",desc:"API resmi untuk membuat notebook dan mengirim hasil kerja ZORE AI. Public Preview untuk akun Google pribadi.",url:"https://notebooklm.google.com",status:googleNotebookAccessToken?"Google terhubung untuk sesi ini":"Menunggu OAuth Google",action:"Buka Gemini Notebook"},
    {name:"Antigravity",tag:"PEMROGRAMAN AI",desc:"Bantu pengembangan kode melalui aplikasi komputer dan MCP lokal; tidak berjalan otomatis di browser ZORE AI.",url:"https://antigravity.google",status:"Aplikasi komputer",action:"Buka Antigravity"},
    {name:"Gemini",tag:"ASISTEN AI & PRODUKTIVITAS",desc:"Asisten AI Google untuk membantu karyawan menyusun ide, menganalisis informasi, menulis, merangkum, dan mengembangkan solusi. Dibuka melalui Gemini; integrasi otomatis/API belum diaktifkan di ZORE AI.",url:"https://gemini.google.com",status:"Akses melalui aplikasi Gemini",action:"Buka Gemini"}
  ];
  return `<section class="google-tools-panel"><div class="section-heading"><div><span>GOOGLE AI TOOLKIT</span><h2>Alat AI pendukung ZORE AI</h2></div><span>MODE GRATIS / PREVIEW</span></div><p class="google-tools-intro">AI TOOL ASSISTANT memilih rekomendasi alat berdasarkan jabatan dan jenis pekerjaan. Koneksi Gemini Notebook menggunakan OAuth resmi; ZORE AI hanya meminta izin notebook, bukan kata sandi Google.</p><div class="google-tools-grid">${tools.map(t=>`<article class="google-tool-card"><span class="google-tool-tag">${esc(t.tag)}</span><h3>${esc(t.name)}</h3><p>${esc(t.desc)}</p><div class="google-tool-status">${esc(t.status)}</div><a href="${t.url}" target="_blank" rel="noopener noreferrer">${esc(t.action)} ↗</a></article>`).join("")}</div><div class="google-notebook-actions"><button type="button" class="primary" id="notebook-connect">${googleNotebookAccessToken?"Google Notebook terhubung":"Hubungkan Google Notebook (OAuth)"}</button><button type="button" class="secondary" id="notebook-sync">Kirim hasil gabungan terakhir ke Notebook</button><p class="google-tools-note">Sinkronisasi mengirim hasil final gabungan karyawan ke notebook milik akun Google yang Anda izinkan. Ini bukan akses baca otomatis ke seluruh isi Notebook; karyawan hanya boleh mengutip dokumen yang benar-benar tersedia dan berhasil dibaca.</p><p class="google-tools-note"><strong>Batasan saat ini:</strong> akses karyawan ke Notebook masih terbatas pada data internal dan hasil yang disinkronkan. Referensi gaya dari literatur satir klasik hanya boleh disebut jika dokumen/sumbernya benar-benar tersedia dan diperiksa. Sistem akan menandai sumber yang tidak dapat diakses sebagai belum terverifikasi.</p></div><p class="google-tools-note"><strong>Persiapan satu kali:</strong> Gemini Notebook API harus diaktifkan pada Google Cloud project yang dipakai OAuth ZORE AI, dan scope <code>https://www.googleapis.com/auth/notebook</code> harus diizinkan pada layar persetujuan Google. API gratis selama kuota Public Preview; bukan jaminan tanpa batas.</p></section>`;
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
  const employeeOptions=EMPLOYEE_PROFILES.filter(e=>e.idx>0).map(e=>`<option value="${e.idx}" ${e.idx===1?"selected":""}>${esc(e.name)} — ${esc(e.title)}</option>`).join("");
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
  app.innerHTML=`<header class="topbar"><div><span class="eyebrow">WORKSPACE</span><h1>ZORE <span>AI</span></h1><p>Ruang kerja dan manajemen AI</p></div><div class="top-actions"><span class="signed-in">${esc(currentUser.email||"Pemilik")}</span><button id="signout" class="secondary">Keluar</button></div></header><nav class="quick-nav" aria-label="Navigasi cepat"><a href="#home">Ringkasan</a><a href="#zore-office-mount">Kantor 3D</a><a href="#organization">Karyawan</a><a href="#task-panel">Buat tugas</a><a href="#work-monitor">Pantau tugas</a><a href="#innovation-lab">Inovasi</a><a href="#google-tools">Tools</a></nav><main id="home"><section class="office-intro"><span>DASHBOARD ZORE AI</span><h2>Semua pekerjaan dalam satu tempat</h2><p>Buat tugas, pantau proses karyawan, periksa hasil, dan gunakan alat bantu dari menu cepat.</p><div class="quick-actions"><a href="#task-panel">＋ Buat tugas</a><a href="#work-monitor">▤ Pantau pekerjaan</a><a href="#google-tools">⚙ Buka tools</a></div></section><section class="quick-task-helper"><div><strong>Mulai lebih cepat</strong><span>Pilih jenis pekerjaan untuk mengisi contoh instruksi.</span></div><div class="quick-task-buttons"><button type="button" data-task-preset="video">Video / animasi</button><button type="button" data-task-preset="website">Website / desain</button><button type="button" data-task-preset="research">Riset / dokumen</button><button type="button" data-task-preset="marketing">Konten / pemasaran</button></div></section>${renderInnovationLab()}${renderFreeCreativeTools()}${renderStoryboardToolchain()}<div id="google-tools">${renderGoogleTools()}</div><section class="virtual-office-entry" style="display:flex;align-items:center;justify-content:space-between;gap:18px;flex-wrap:wrap;margin:24px 0;padding:22px;border:1px solid rgba(89,225,242,.28);border-radius:20px;background:linear-gradient(120deg,rgba(14,116,144,.18),rgba(79,70,229,.12));box-shadow:0 14px 36px rgba(0,0,0,.18)"><div><span style="display:block;color:#59e1f2;font-size:10px;letter-spacing:.18em;font-weight:800">ZORE AI · 3D CAMPUS</span><h2 style="margin:8px 0;color:#edf4ff;font-size:clamp(19px,3vw,26px)">Kantor Virtual 3D</h2><p style="margin:0;color:#aebdd5;line-height:1.6">Masuk ke kantor 3D terbaru dengan tampilan layar penuh, ruang kerja interaktif, dan panel karyawan sesuai kebutuhan.</p></div><a href="/virtual-office.html" style="display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 18px;border:1px solid #59e1f2;border-radius:12px;background:linear-gradient(110deg,#0e7490,#3730a3);color:#fff;font-weight:800;text-decoration:none;white-space:nowrap">BUKA KANTOR 3D ↗</a></section><div id="organization">${renderOrganization()}</div><section class="profile-panel" id="profile-panel">${renderProfile(selectedEmployee)}</section><section class="task-panel" id="task-panel"><div class="section-heading"><div><span>AI WORK QUEUE</span><h2>Berikan pekerjaan nyata</h2></div><span>AI WORKER AKTIF</span></div><p class="panel-copy">Tugas akan dikirim ke antrean server. Manajer AI membagi pekerjaan ke spesialis, setiap tahap menghasilkan keluaran AI, lalu Anda cukup menyetujui rencana di awal dan hasil gabungan di akhir.</p><form id="task-form"><label>Judul pekerjaan<input id="task-title" maxlength="200" required placeholder="Contoh: Buat naskah animasi edukasi 60 detik"></label><label>Instruksi dan kriteria hasil<textarea id="task-instructions" maxlength="4000" rows="4" placeholder="Jelaskan tujuan, format, audiens, bahan, dan hasil yang diharapkan."></textarea></label><div class="task-form-row"><label>Spesialis prioritas (opsional)<select id="task-employee">${EMPLOYEE_PROFILES.filter(e=>e.idx>0).map(e=>'<option value="'+e.idx+'" '+(e.idx===1?"selected":"")+'>'+esc(e.name)+' — '+esc(e.title)+'</option>').join("")}</select></label></div><button class="primary" type="submit">Kirim ke sistem kerja AI</button><p id="task-message" class="auth-message"></p></form></section><section class="work-monitor" id="work-monitor"><div class="section-heading"><div><span>REAL WORK MONITOR</span><h2>Pemantauan pekerjaan</h2></div><button id="refresh-work" class="secondary">Perbarui</button></div>${renderWorkMonitorContent()}</section><section class="activity-feed"><h2>Aktivitas dan laporan tim</h2>${officeData.activity.slice(0,5).map(a=>'<p><span>'+fmt(a.created_at)+'</span> '+esc(a.message)+'</p>').join("")||'<p>Belum ada aktivitas baru.</p>'}</section><div id="global-notice" class="notice" hidden></div></main><footer>ZORE AI · AI EMPLOYEE WORKSPACE</footer>`;
  document.querySelector("#signout").addEventListener("click",async()=>{await supabase.auth.signOut();});
  document.querySelector("#notebook-connect")?.addEventListener("click",connectGoogleNotebook);
  document.querySelector("#notebook-sync")?.addEventListener("click",syncFinalWorkToNotebook);
  document.querySelectorAll("[data-org-profile]").forEach(b=>b.addEventListener("click",()=>selectEmployee(b.dataset.orgProfile)));
  document.querySelector("#profile-panel").addEventListener("click",()=>{});
  document.querySelector("#task-form").addEventListener("submit",assignTask);
  bindWorkMonitor();
  bindInnovationLab();
  bindStoryboardToolchain(app);
  const presets={
    video:{title:"Pembuatan video animasi",instructions:"Buat konsep video lengkap dengan ide cerita, naskah, storyboard per adegan, desain karakter dan latar, arahan animasi, serta hasil akhir yang siap ditinjau. Sertakan struktur adegan dan detail visual."},
    website:{title:"Perancangan website",instructions:"Rancang website yang modern, sederhana, responsif untuk ponsel dan desktop. Jelaskan struktur halaman, navigasi, fitur utama, tampilan UI, dan implementasi teknis. Sertakan kode yang lengkap bila memungkinkan."},
    research:{title:"Riset dan penyusunan dokumen",instructions:"Lakukan riset terstruktur berdasarkan sumber yang dapat diperiksa. Susun ringkasan, temuan utama, analisis, rekomendasi, dan daftar sumber. Tandai informasi yang belum dapat diverifikasi."},
    marketing:{title:"Pembuatan konten pemasaran dengan Pomelli",instructions:"Nadia mengoordinasikan pekerjaan pemasaran. Fajar Nugroho (Senior AI Graphic Designer & Video Editor) menjadi penanggung jawab brief visual dan kampanye. Siapkan strategi brand, target audiens, pesan utama, tujuan kampanye, konsep visual, variasi konten, caption, CTA, dan arahan desain. Susun juga satu PROMPT POMELLI yang lengkap dan siap ditempel ke Google Pomelli. Jangan mengklaim Pomelli sudah digunakan atau hasil visual sudah dibuat sebelum hasilnya benar-benar diimpor dan diperiksa. Setelah brief disiapkan, gunakan tombol Siapkan brief karyawan untuk Pomelli pada kartu tugas."}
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
function selectEmployee(id){selectedEmployee=EMPLOYEE_PROFILES.find(e=>e.id===id)||EMPLOYEE_PROFILES[0];const panel=document.querySelector("#profile-panel");if(panel)panel.innerHTML=renderProfile(selectedEmployee);}
async function performOfficeSync(redraw=false){
  if(!supabase||!currentUser)return;
  const {data,error}=await supabase.rpc("office_sync");
  if(error){showNotice("Gagal membaca ruang kerja: "+error.message,"error");return;}
  officeData={tasks:data?.tasks||[],reports:data?.reports||[],activity:data?.activity||[]};
  const ids=officeData.tasks.map(t=>t.id).filter(Boolean);
  if(ids.length){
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
  } else resultRows=[];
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
  const ready=resultRows
    .filter(r=>r.storage_path&&r.file_name)
    .map(r=>({result:r,task:officeData.tasks.find(t=>String(t.id)===String(r.task_id))}))
    .filter(x=>x.task&&["approved","submitted"].includes(x.task.status))
    .sort((a,b)=>new Date(b.result.created_at||0)-new Date(a.result.created_at||0));
  const latest=ready.filter((x,i)=>ready.findIndex(y=>String(y.result.task_id)===String(x.result.task_id))===i);
  return '<details class="quick-downloads"><summary>⬇ Unduhan Cepat · '+latest.length+' hasil siap diunduh</summary><div class="quick-download-list">'+(latest.length?latest.map(({result,task})=>'<article class="quick-download-item"><strong>'+esc(task.title||"Hasil pekerjaan karyawan")+'</strong><small>'+esc(employeeByIdx(task.employee_idx)?.name||"Tim ZORE AI")+' · Versi '+esc(result.version)+'</small>'+renderResultToolbar(result,["approved","submitted"].includes(task.status),false)+'</article>').join(""):'<p class="empty-state">Belum ada hasil yang siap diunduh. Hasil akan muncul di sini setelah file tersimpan dan diserahkan.</p>')+'</div></details>';
}
function renderWorkMonitorContent(){
  const tasks=rootWorkTasks();
  const filters=[
    {id:"queue",label:"Sedang dikerjakan",count:tasks.filter(t=>taskMatchesFilter(t,"queue")).length},
    {id:"build_pending",label:"Menunggu / proses build",count:tasks.filter(t=>taskMatchesFilter(t,"build_pending")).length},
    {id:"build_passed",label:"Build berhasil",count:tasks.filter(t=>taskMatchesFilter(t,"build_passed")).length},
    {id:"build_failed",label:"Build gagal",count:tasks.filter(t=>taskMatchesFilter(t,"build_failed")).length},
    {id:"review",label:"Menunggu pemeriksaan",count:tasks.filter(t=>taskMatchesFilter(t,"review")).length},
    {id:"ready_download",label:"Siap diunduh",count:tasks.filter(t=>taskMatchesFilter(t,"ready_download")).length},
    {id:"approved",label:"Disetujui pemilik",count:tasks.filter(t=>t.status==="approved").length},
    {id:"failed",label:"Tugas gagal",count:tasks.filter(t=>t.status==="failed").length}
  ];
  const visible=tasks.filter(t=>taskMatchesFilter(t,activeTaskFilter));
  const pageSize=8, pageCount=Math.max(1,Math.ceil(visible.length/pageSize));
  activeTaskPage=Math.min(activeTaskPage,pageCount);
  const shown=visible.slice(0,activeTaskPage*pageSize);
  return renderQuickDownloads()+'<div class="work-stats">'+filters.map(f=>'<button type="button" class="work-stat-filter '+(activeTaskFilter===f.id?'active':'')+'" data-status-filter="'+f.id+'" aria-pressed="'+(activeTaskFilter===f.id)+'"><strong>'+f.count+'</strong><span>'+f.label+'</span></button>').join("")+'</div><div class="work-list">'+(shown.length?shown.map(taskCard).join(""):'<p class="empty-state">'+(tasks.length?'Tidak ada tugas pada kategori ini.':'Belum ada pekerjaan. Kirim pekerjaan pertama melalui formulir di atas.')+'</p>')+'</div>'+(shown.length<visible.length?'<div class="work-load-more"><span>Menampilkan '+shown.length+' dari '+visible.length+' tugas</span><button type="button" class="secondary" data-load-more-tasks>Muat 8 tugas berikutnya</button></div>':'<p class="work-list-count">'+(visible.length?'Menampilkan '+visible.length+' tugas':'')+'</p>');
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
function renderWorkspaceSnapshot(){
  return '<section id="work-monitor" class="work-monitor"><div class="section-heading"><div><span>REAL WORK MONITOR</span><h2>Pemantauan pekerjaan</h2></div><button id="refresh-work" class="secondary">Perbarui</button></div>'+renderWorkMonitorContent()+'</section>';
}
async function assignTask(event){
  event.preventDefault();const button=event.currentTarget.querySelector("button[type=submit]");const msg=document.querySelector("#task-message");
  const title=document.querySelector("#task-title").value.trim(),instructions=document.querySelector("#task-instructions").value.trim(),idx=Number(document.querySelector("#task-employee").value);
  if(!title)return;button.disabled=true;button.textContent="Mengirim pekerjaan…";msg.textContent="";
  const employee=employeeByIdx(idx);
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
    if(!taskId||!window.confirm("Masukkan kembali tahap yang gagal ke antrean? Versi baru akan dibuat dan hasil sebelumnya tetap disimpan."))return;
    const original=retryButton.textContent;retryButton.disabled=true;retryButton.textContent="Memasukkan ke antrean…";
    const {error}=await supabase.rpc("office_retry_failed_task",{p_task:taskId});
    if(error){retryButton.disabled=false;retryButton.textContent=original;showNotice("Percobaan ulang gagal disimpan: "+error.message,"error");return;}
    await syncOffice(true);showNotice("Tahap berhasil dimasukkan kembali ke antrean. Worker akan mengambilnya otomatis.","success");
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
  const videoButton=target.closest("[data-make-video]");
  if(videoButton){await exportTaskMp4(videoButton.dataset.makeVideo,videoButton);return;}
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
async function exportTaskMp4(taskId,button){
  const task=officeData.tasks.find(item=>String(item.id)===String(taskId));
  const isFinalMerge=!!task?.chain_id&&Number(task.employee_idx)===1&&/pemeriksaan akhir dan penggabungan hasil tim/i.test(task.title||"")&&["submitted","approved"].includes(task.status);
  const results=resultRows.filter(item=>String(item.task_id)===String(taskId)).sort((a,b)=>Number(b.version)-Number(a.version)).slice(0,1);
  if(!isFinalMerge||results.length!==1||!results[0]?.content?.trim()){
    showNotice("MP4 hanya tersedia untuk hasil akhir gabungan yang sudah diperiksa manajer.","error");return;
  }
  const original=button.textContent;
  button.disabled=true;button.textContent="Membuat dubbing dan MP4…";
  try{
    const employee=employeeByIdx(task.employee_idx);
    let cleanText=String(results[0].content||"").trim();
    if(/^\s*<(!doctype\s+html|html\b)/i.test(cleanText)){
      const parsed=new DOMParser().parseFromString(cleanText,"text/html");
      parsed.querySelectorAll("script,style,noscript,template,svg,canvas").forEach(node=>node.remove());
      cleanText=String(parsed.body?.innerText||parsed.body?.textContent||"");
    }else{
      cleanText=cleanText.replace(/```[a-zA-Z0-9_-]*\n?[\s\S]*?```/g,"Bagian kode program disertakan dalam hasil akhir.")
        .replace(/`([^`]+)`/g,"$1").replace(/^\s*#{1,6}\s*/gm,"")
        .replace(/^\s*[-*+]\s+/gm,"").replace(/^\s*\d+[.)]\s+/gm,"")
        .replace(/https?:\/\/\S+/g,"tautan").replace(/<[^>]*>/g," ")
        .replace(/[{}<>_=|#*~]/g," ").replace(/[ \t]+/g," ").trim();
    }
    if(!cleanText)throw new Error("Tidak ditemukan teks narasi yang dapat dibacakan dari hasil akhir.");
    const narration="Hasil penggabungan akhir ZORE AI. Judul pekerjaan: "+task.title+". Pemeriksaan dan penggabungan dilakukan oleh "+(employee?.name||"Manajer ZORE AI")+". Berikut ringkasan isi hasil akhir. "+cleanText;
    if(narration.length>14000)throw new Error("Hasil gabungan terlalu panjang untuk dubbing otomatis. Ringkas hasil final terlebih dahulu, lalu coba lagi.");
    let voiceData=null, voiceProvider="Gemini TTS";
    try {
      const {data,error}=await supabase.functions.invoke("office-voice",{body:{text:narration}});
      if(error)throw error;
      if(!data?.ok||!data.audio_base64)throw new Error(data?.message||data?.error||"Gemini TTS tidak menghasilkan audio.");
      voiceData=data;
    } catch(geminiError) {
      // Supabase FunctionsHttpError often hides the upstream Gemini response in error.context.
      let detail=[geminiError?.message,geminiError?.details,geminiError?.status,geminiError?.context?.status].filter(Boolean).join(" ");
      let upstreamBody="";
      try {
        const response=geminiError?.context;
        if(response && typeof response.clone==="function") {
          const body=await response.clone().json();
          upstreamBody=JSON.stringify(body||{});
        }
      } catch {}
      detail+=" "+upstreamBody;
      const quotaExceeded=/429|quota|kuota|resource_exhausted|generate_content_free_tier_requests|KUOTA_TTS_HABIS/i.test(detail);
      if(!quotaExceeded)throw geminiError;
      button.textContent="Kuota Gemini habis · menyiapkan Piper...";
      showNotice("Kuota Gemini TTS habis. ZORE AI otomatis memakai Piper Bahasa Indonesia secara lokal tanpa API key.","info");
      voiceData=await createPiperFallbackAudio(narration,message=>{button.textContent=message;});
      voiceProvider="Piper TTS lokal";
    }
    button.textContent="Menyusun video dan audio…";
    const blob=await createTaskMp4({
      title:task.title,
      employeeName:employee?.name||"Manajer ZORE AI",
      results,
      audioBase64:voiceData.audio_base64,
      sampleRate:Number(voiceData.sample_rate)||24000
    });
    if(!blob||blob.type!=="video/mp4"||blob.size<1000)throw new Error("File MP4 dengan dubbing tidak berhasil dibuat.");
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    const safeName=String(task.title||"hasil-gabungan-zore-ai").normalize("NFKD").replace(/[^a-zA-Z0-9-_]+/g,"-").replace(/^-+|-+$/g,"").slice(0,70)||"hasil-gabungan-zore-ai";
    link.href=url;link.download=safeName+"-dubbing.mp4";document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
    button.textContent="MP4 + dubbing berhasil dibuat";
    showNotice("MP4 hasil penggabungan beserta dubbing Bahasa Indonesia berhasil dibuat menggunakan "+voiceProvider+".","success");
  }catch(error){
    button.disabled=false;button.textContent=original;
    showNotice("MP4 belum dapat dibuat: "+(error?.message||"Kesalahan tidak diketahui."),"error");
  }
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
