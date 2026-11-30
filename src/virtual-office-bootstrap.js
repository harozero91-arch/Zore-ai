// Resilient entry point for the ZORE AI virtual office.
// The Babylon module is isolated so WebGL/context failures cannot leave the page blank.
const feed = document.getElementById("office-social-feed");
const staffToggle = document.getElementById("office-staff-toggle");
const drawer = document.getElementById("office-workforce-drawer");
const staffList = document.getElementById("office-workforce-list");
const info = document.getElementById("office-info");
let statusPanel;
let fallbackFrame = 0;
let fallbackCanvas = null;
let employeeNames = Array.from({length:12},(_,i)=>"Karyawan "+(i+1));
let selected = -1;

function ensureStatus() {
  if (statusPanel) return statusPanel;
  statusPanel = document.createElement("section");
  statusPanel.id = "office-render-status";
  statusPanel.setAttribute("role","status");
  statusPanel.style.cssText = "position:fixed;z-index:20;left:12px;bottom:12px;max-width:min(520px,calc(100vw - 24px));padding:11px 14px;border:1px solid #287b9a;border-radius:12px;background:#061522ed;color:#e5faff;font:12px/1.45 Inter,Arial,sans-serif;box-shadow:0 10px 30px #0008;backdrop-filter:blur(14px)";
  document.body.append(statusPanel);
  return statusPanel;
}
function setStatus(title, detail, error=false) {
  const panel=ensureStatus();
  panel.style.borderColor=error?"#e58b68":"#287b9a";
  panel.innerHTML="";
  const heading=document.createElement("strong");
  heading.textContent=title;
  heading.style.cssText="display:block;margin-bottom:4px;color:"+(error?"#ffbd9e":"#67dcff");
  const message=document.createElement("span");
  message.textContent=detail;
  message.style.display="block";
  panel.append(heading,message);
  if(error){
    const retry=document.createElement("button");
    retry.type="button";retry.textContent="Coba lagi";
    retry.style.cssText="margin-top:9px;padding:7px 12px;border:1px solid #e58b68;border-radius:8px;background:#542b25;color:#fff;font-weight:700";
    retry.addEventListener("click",()=>location.reload());
    panel.append(retry);
    const diag=document.createElement("details");
    diag.style.marginTop="8px";
    const summary=document.createElement("summary");summary.textContent="Diagnosis teknis";
    const pre=document.createElement("pre");
    pre.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;font:10px/1.4 monospace;max-width:100%";
    pre.textContent=detail+"\nViewport: "+innerWidth+" × "+innerHeight+"\nWebGL: "+(webglAvailable()?"tersedia":"tidak tersedia")+"\nUser agent: "+navigator.userAgent;
    diag.append(summary,pre);panel.append(diag);
  }
}
function webglAvailable(){
  try{
    const c=document.createElement("canvas");
    return !!(c.getContext("webgl2")||c.getContext("webgl")||c.getContext("experimental-webgl"));
  }catch{return false;}
}
function sizeCanvas(canvas){
  const dpr=Math.min(window.devicePixelRatio||1,2);
  const w=Math.max(320,window.innerWidth),h=Math.max(420,window.innerHeight);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  canvas.style.width="100vw";canvas.style.height="100dvh";
  return {w,h,dpr};
}
function drawFallback(ctx,w,h,t){
  const sx=w/1000,sy=h/700,scale=Math.min(sx,sy);
  ctx.save();ctx.scale(scale,scale);
  const ox=(w/scale-1000)/2,oy=(h/scale-700)/2;ctx.translate(ox,oy);
  const grad=ctx.createLinearGradient(0,0,1000,700);
  grad.addColorStop(0,"#183449");grad.addColorStop(1,"#071522");
  ctx.fillStyle=grad;ctx.fillRect(0,0,1000,700);
  // Floor plate and architectural perimeter.
  ctx.fillStyle="#263d4b";ctx.strokeStyle="#42c7e8";ctx.lineWidth=4;
  ctx.beginPath();ctx.moveTo(90,125);ctx.lineTo(910,125);ctx.lineTo(960,585);ctx.lineTo(40,585);ctx.closePath();ctx.fill();ctx.stroke();
  ctx.fillStyle="#334e5b";
  for(let row=0;row<3;row++)for(let col=0;col<4;col++){
    const x=125+col*205,y=165+row*135;
    ctx.fillStyle="#405968";ctx.fillRect(x,y,170,105);
    ctx.strokeStyle="#72909a";ctx.lineWidth=2;ctx.strokeRect(x,y,170,105);
    ctx.fillStyle="#9cecff";ctx.font="bold 12px Arial";ctx.textAlign="center";
    ctx.fillText(["PROGRAMMING","QA & AUTOMATION","DESIGN","AI RESEARCH","CREATIVE STUDIO","VIDEO PRODUCTION","INNOVATION LAB","DATA & INFRA","OPERATIONS","HR & PEOPLE","ADMINISTRATION","MEETING HUB"][row*4+col],x+85,y+16);
    // desks, monitors and chairs
    for(let k=0;k<2;k++){
      const dx=x+38+k*92;
      ctx.fillStyle="#8b603c";ctx.fillRect(dx-24,y+49,48,10);
      ctx.fillStyle="#142838";ctx.fillRect(dx-14,y+28,28,20);
      ctx.fillStyle="#27c7ef";ctx.fillRect(dx-11,y+31,22,13);
      ctx.fillStyle="#172b3a";ctx.fillRect(dx-13,y+65,26,17);
    }
  }
  // Twelve animated employees. Each has a body, head, face, shadow and name tag.
  for(let i=0;i<12;i++){
    const row=Math.floor(i/4),col=i%4;
    const baseX=210+col*205,baseY=220+row*135+58;
    const phase=t*0.0012+i*1.17;
    const x=baseX+Math.sin(phase)*17,y=baseY+Math.cos(phase*0.7)*7;
    const colors=["#36c5d8","#d9a441","#a77be8","#55b88b","#e17b69","#6d9ee8","#d6b65b","#4db6ac","#d887b5","#83a7d8","#c78b54","#72bd79"];
    ctx.fillStyle="#0008";ctx.beginPath();ctx.ellipse(x,y+20,19,7,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle=colors[i];ctx.beginPath();ctx.roundRect(x-12,y-3,24,35,8);ctx.fill();
    ctx.fillStyle="#e6b995";ctx.beginPath();ctx.arc(x,y-17,13,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#34262b";ctx.beginPath();ctx.arc(x,y-21,13,Math.PI,Math.PI*2);ctx.fill();
    ctx.fillStyle="#26313b";ctx.beginPath();ctx.arc(x-4,y-17,1.5,0,Math.PI*2);ctx.arc(x+4,y-17,1.5,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle="#7c3d45";ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(x,y-12,3,0.15,Math.PI-0.15);ctx.stroke();
    if(selected===i){ctx.strokeStyle="#fff1a8";ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y-15,19,0,Math.PI*2);ctx.stroke();}
    ctx.fillStyle="#071522dd";ctx.fillRect(x-48,y+25,96,18);
    ctx.fillStyle="#e8f7ff";ctx.font="11px Arial";ctx.textAlign="center";
    ctx.fillText(employeeNames[i].slice(0,18),x,y+38);
  }
  ctx.textAlign="left";ctx.fillStyle="#dff8ff";ctx.font="bold 24px Arial";ctx.fillText("ZORE AI · VIRTUAL OFFICE",60,65);
  ctx.font="13px Arial";ctx.fillStyle="#a8c9d8";ctx.fillText("12 karyawan · ruang kerja · meja · animasi aktivitas",60,88);
  ctx.restore();
}
function showFallback(error){
  cancelAnimationFrame(fallbackFrame);
  const old=document.getElementById("zore-office-canvas");
  fallbackCanvas=document.createElement("canvas");
  fallbackCanvas.id="zore-office-canvas";
  fallbackCanvas.setAttribute("aria-label","Kantor virtual ZORE AI mode 2D");
  fallbackCanvas.style.cssText="position:fixed;inset:0;display:block;width:100vw;height:100dvh;min-height:100vh;touch-action:manipulation";
  old?.replaceWith(fallbackCanvas);
  const ctx=fallbackCanvas.getContext("2d",{alpha:false});
  if(!ctx){setStatus("Kantor tidak dapat dirender","Canvas 2D dan WebGL tidak tersedia pada browser ini. Coba browser terbaru.",true);return;}
  let size=sizeCanvas(fallbackCanvas);
  const render=(time)=>{size=sizeCanvasIfChanged(fallbackCanvas,size);ctx.setTransform(size.dpr,0,0,size.dpr,0,0);drawFallback(ctx,size.w,size.h,time);fallbackFrame=requestAnimationFrame(render);};
  function sizeCanvasIfChanged(canvas,prev){
    if(canvas.width!==Math.round(Math.max(320,innerWidth)*Math.min(devicePixelRatio||1,2))||canvas.height!==Math.round(Math.max(420,innerHeight)*Math.min(devicePixelRatio||1,2)))return sizeCanvas(canvas);
    return prev;
  }
  render(0);
  setStatus("Mode 2D cadangan aktif","Renderer 3D gagal dimulai. Kantor dan 12 karakter tetap ditampilkan. "+String(error?.message||error||"WebGL tidak tersedia"),true);
  if(feed)feed.textContent="Kantor berjalan dalam mode 2D cadangan · 12 karakter terlihat.";
  if(staffToggle)staffToggle.textContent="Karyawan · 12";
  if(staffToggle)staffToggle.addEventListener("click",()=>{
    if(!drawer)return;drawer.hidden=!drawer.hidden;staffToggle.setAttribute("aria-expanded",String(!drawer.hidden));
    if(!drawer.hidden){staffList.hidden=false;staffList.innerHTML="";employeeNames.forEach((name,i)=>{const b=document.createElement("button");b.textContent=name+" · Aktif";b.addEventListener("click",()=>{selected=i;const rect=fallbackCanvas.getBoundingClientRect();showEmployeeFallback(i);});staffList.append(b);});}
  });
  fallbackCanvas.addEventListener("click",(event)=>{
    const rect=fallbackCanvas.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width*1000,y=(event.clientY-rect.top)/rect.height*700;
    const col=Math.max(0,Math.min(3,Math.floor((x-125)/205))),row=Math.max(0,Math.min(2,Math.floor((y-165)/135)));
    const idx=row*4+col;selected=idx;showEmployeeFallback(idx);
  });
  function showEmployeeFallback(i){
    if(!info)return;
    info.hidden=false;info.innerHTML="";
    const title=document.createElement("strong");title.textContent=employeeNames[i];
    const desc=document.createElement("span");desc.textContent="Karyawan tampil pada mode visual 2D cadangan. Aktivitas animasi tetap berjalan.";
    const close=document.createElement("button");close.id="office-info-close";close.textContent="×";close.addEventListener("click",()=>info.hidden=true);
    info.append(close,title,desc);
  }
  window.addEventListener("resize",()=>{size=sizeCanvas(fallbackCanvas);});
  window.__zoreOfficeDiagnostics={renderer:"2D fallback",employees:12,webgl:webglAvailable(),error:String(error?.message||error||"unknown")};
}
async function loadNames(){
  try{
    const {supabase}=await import("./supabase.js");
    if(!supabase)return;
    const {data}=await supabase.auth.getUser();
    if(!data?.user)return;
    const {data:rows}=await supabase.from("office_employees").select("idx,name,role").eq("owner_id",data.user.id).order("idx");
    if(rows?.length){for(const row of rows){const idx=Number(row.idx);if(idx>=0&&idx<12)employeeNames[idx]=row.name||row.role||employeeNames[idx];}}
  }catch(error){console.warn("Nama karyawan fallback tidak dapat dimuat:",error);}
}
async function boot(){
  setStatus("Memuat kantor virtual","Menyiapkan WebGL, lingkungan kantor, dan karakter karyawan…");
  try{
    await import("./virtual-office.js");
    const ready=await new Promise(resolve=>{
      if(window.__zoreOffice3DReady){resolve(true);return;}
      const timer=setTimeout(()=>resolve(!!window.__zoreOffice3DReady),7000);
      window.addEventListener("zore-office-render-ready",()=>{clearTimeout(timer);resolve(true);},{once:true});
    });
    if(!ready)throw new Error("Babylon.js tidak menghasilkan frame pertama dalam 7 detik.");
    window.__zoreOfficeDiagnostics={renderer:"Babylon WebGL",employees:12,canvas:{width:innerWidth,height:innerHeight}};
    setStatus("Kantor 3D aktif","Babylon WebGL berhasil merender scene. 12 karakter procedural tersedia.");
    if(feed)feed.textContent="Kantor virtual aktif · 12 karakter sedang beraktivitas.";
    setTimeout(()=>{if(statusPanel&&!window.__zoreOfficeDiagnostics?.error)statusPanel.remove();},4500);
  }catch(error){
    console.error("ZORE Virtual Office renderer failed:",error);
    await loadNames();
    showFallback(error);
  }
}
boot();
