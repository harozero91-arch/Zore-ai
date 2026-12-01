// 3D-only virtual office bootstrap. Never substitute a 2D office for the requested 3D scene.
const feed=document.getElementById("office-social-feed");
let panel;
function showStatus(title,detail,error=false){
  if(!panel){
    panel=document.createElement("section");
    panel.id="office-render-status";
    panel.setAttribute("role","status");
    panel.style.cssText="position:fixed;z-index:100;left:12px;right:12px;bottom:12px;max-width:560px;margin:auto;padding:13px 15px;border:1px solid #287b9a;border-radius:12px;background:#061522ed;color:#e5faff;font:13px/1.5 Inter,Arial,sans-serif;box-shadow:0 10px 30px #0008;backdrop-filter:blur(14px)";
    document.body.append(panel);
  }
  panel.replaceChildren();
  const heading=document.createElement("strong");
  heading.textContent=title;
  heading.style.cssText="display:block;margin-bottom:4px;color:"+(error?"#ffbd9e":"#67dcff");
  const message=document.createElement("span");
  message.textContent=detail;
  panel.append(heading,message);
  if(error){
    const retry=document.createElement("button");
    retry.type="button";retry.textContent="Coba muat ulang 3D";
    retry.style.cssText="display:block;margin-top:10px;padding:8px 13px;border:1px solid #e58b68;border-radius:8px;background:#542b25;color:#fff;font-weight:700";
    retry.addEventListener("click",()=>location.reload());
    panel.append(retry);
    const details=document.createElement("details");
    const summary=document.createElement("summary");summary.textContent="Diagnosis teknis";
    const pre=document.createElement("pre");
    pre.style.cssText="white-space:pre-wrap;overflow-wrap:anywhere;font:10px/1.4 monospace";
    pre.textContent=detail+"\nViewport: "+innerWidth+" × "+innerHeight+"\nWebGL: "+webglStatus()+"\nUser agent: "+navigator.userAgent;
    details.append(summary,pre);panel.append(details);
  }
}
function webglStatus(){
  try{
    const c=document.createElement("canvas");
    const gl=c.getContext("webgl2")||c.getContext("webgl")||c.getContext("experimental-webgl");
    return gl?"tersedia":"tidak tersedia";
  }catch(e){return "error: "+e.message;}
}
async function boot(){
  showStatus("Memuat kantor 3D","Menyiapkan scene Babylon.js, kamera, pencahayaan, ruangan, meja, dan 12 karakter…");
  if(feed)feed.textContent="Memuat visual kantor 3D…";
  try{
    await import("./virtual-office.js");
    const ready=await new Promise(resolve=>{
      if(window.__zoreOffice3DReady){resolve(true);return;}
      const timer=setTimeout(()=>resolve(!!window.__zoreOffice3DReady),10000);
      window.addEventListener("zore-office-render-ready",()=>{clearTimeout(timer);resolve(true);},{once:true});
    });
    if(!ready)throw new Error("Renderer Babylon.js tidak menghasilkan frame 3D pertama dalam 10 detik.");
    const assets=await new Promise(resolve=>{
      if(window.__zoreEmployeeAssetsReady){
        resolve({report:window.zoreEmployeeAssetReport||[]});
        return;
      }
      const timer=setTimeout(()=>resolve({timeout:true,report:window.zoreEmployeeAssetReport||[]}),25000);
      window.addEventListener("zore-office-assets-ready",event=>{
        clearTimeout(timer);
        resolve(event.detail||{report:window.zoreEmployeeAssetReport||[]});
      },{once:true});
    });
    const report=assets.report||[];
    const loaded=Number.isInteger(assets.loaded)?assets.loaded:report.filter(item=>item.status==="loaded").length;
    const fallback=Number.isInteger(assets.failed)?assets.failed:report.filter(item=>item.status==="fallback").length;
    window.__zoreOfficeDiagnostics={
      renderer:"Babylon WebGL 3D",employees:12,glbLoaded:loaded,glbFallback:fallback,
      assetLoadTimedOut:!!assets.timeout,assetReport:report,
      viewport:{width:innerWidth,height:innerHeight}
    };
    if(feed)feed.textContent=assets.timeout
      ?"Kantor 3D tampil · model karakter masih dimuat."
      :"Kantor 3D aktif · "+loaded+"/12 karakter GLB · "+fallback+" cadangan.";
    if(assets.timeout){
      showStatus("Kantor 3D tampil · karakter masih dimuat","Scene 3D sudah dirender. Pemuatan model GLB belum selesai dalam 25 detik; status akan tercatat di diagnosis, tanpa mengklaim semua model sudah aktif.");
    }else if(fallback){
      const failed=report.filter(item=>item.status==="fallback").map(item=>"Karyawan "+item.employee+": "+(item.error||"gagal dimuat")).join("\\n");
      showStatus("Kantor 3D aktif · "+loaded+"/12 model GLB",fallback+" karakter memakai model cadangan. Periksa diagnosis teknis untuk daftar aset yang gagal.\\n"+failed);
    }else{
      showStatus("Kantor 3D aktif","12 model karakter GLB berhasil dimuat. Status mesh dan animasi tersedia pada diagnosis.");
    }
    setTimeout(()=>panel?.remove(),(assets.timeout||fallback)?12000:4500);
  }catch(error){
    console.error("ZORE Virtual Office 3D renderer failed:",error);
    window.__zoreOfficeDiagnostics={renderer:"failed",webgl:webglStatus(),error:String(error?.stack||error)};
    if(feed)feed.textContent="Kantor 3D gagal dimuat. Periksa diagnosis renderer.";
    showStatus("Gagal memuat kantor 3D",String(error?.message||error)+" · WebGL: "+webglStatus()+". Tidak ada mode 2D pengganti; aktifkan WebGL atau coba browser terbaru.",true);
  }
}
boot();
