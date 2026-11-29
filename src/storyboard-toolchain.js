/**
 * ZORE AI — Storyboard toolchain handoff.
 * Creates portable briefs/templates for manual exchange with desktop creative apps.
 * It does not claim to launch or control external desktop software.
 */
export const STORYBOARD_TOOLCHAIN = Object.freeze({
  owner: "Sinta Maharani",
  apps: [
    {name:"Storyboarder",role:"Panel/shot planning and animatic",formats:[".storyboarder",".png",".jpg",".pdf"],url:"https://wonderunit.com/storyboarder/"},
    {name:"Krita",role:"Character sheets, backgrounds, paint-over and cleanup",formats:[".kra",".ora",".png",".jpg"],url:"https://krita.org/"},
    {name:"Blender",role:"3D layout, camera previs, modeling, rigging and animation",formats:[".blend",".glb",".gltf",".fbx",".png",".mp4"],url:"https://www.blender.org/"}
  ],
  handoffs: [
    {from:"Sinta Maharani",to:"Bima Santoso",deliver:"Character reference, turnaround, expression and costume requirements",formats:["PNG","PDF","JSON"]},
    {from:"Sinta Maharani",to:"Laras Ayu",deliver:"Environment layout, perspective, lighting and color mood",formats:["PNG","PDF","JSON"]},
    {from:"Sinta Maharani",to:"Maya Kusuma",deliver:"3D asset list, scale, camera and composition references",formats:["PDF","PNG","GLB"]},
    {from:"Sinta Maharani",to:"Dimas Kurniawan",deliver:"2D key poses, timing, transitions and frame notes",formats:["PNG","PDF","CSV"]},
    {from:"Sinta Maharani",to:"Rizky Aditya",deliver:"3D blocking, shot camera, action and timing",formats:["BLEND","GLB","PDF","JSON"]},
    {from:"Sinta Maharani",to:"Fajar Nugroho",deliver:"Shot order, estimated duration, transition and audio notes",formats:["CSV","PDF","JSON"]}
  ]
});

export function renderStoryboardToolchain(){
  return `<section class="toolchain-panel" id="storyboard-toolchain">
    <div class="section-heading"><div><span>ZORE AI · CREATIVE PIPELINE</span><h2>Storyboard &amp; studio tools</h2></div><span class="toolchain-owner">PENANGGUNG JAWAB: SINTA</span></div>
    <p class="toolchain-intro">Sinta menyusun storyboard, lalu mengirim paket arahan ke spesialis. Unduh template agar dapat dibuka dan dilanjutkan di aplikasi desktop.</p>
    <div class="toolchain-apps">
      <article class="toolchain-app"><strong>Storyboarder</strong><p>Panel, shot, dialog, durasi, dan animatic.</p><a href="https://wonderunit.com/storyboarder/" target="_blank" rel="noopener noreferrer">Buka situs resmi ↗</a></article>
      <article class="toolchain-app"><strong>Krita</strong><p>Gambar karakter, latar, paint-over, dan cleanup.</p><a href="https://krita.org/" target="_blank" rel="noopener noreferrer">Buka situs resmi ↗</a></article>
      <article class="toolchain-app"><strong>Blender</strong><p>Previs 3D, kamera, modeling, rigging, dan animasi.</p><a href="https://www.blender.org/" target="_blank" rel="noopener noreferrer">Buka situs resmi ↗</a></article>
    </div>
    <div class="toolchain-actions"><button type="button" class="primary" data-storyboard-start>Mulai alur storyboard → antrean karyawan</button><button type="button" class="secondary" data-toolchain-download="json">Unduh template storyboard (JSON)</button><button type="button" class="secondary" data-toolchain-download="csv">Unduh shot list (CSV)</button><button type="button" class="secondary" data-toolchain-download="handoff">Unduh paket handoff tim (JSON)</button></div>
    <div class="toolchain-handoffs"><h3>Alur penyerahan spesialis</h3><ol><li><b>Raka → Sinta</b><span>Naskah, beat cerita, dialog, dan durasi target.</span></li><li><b>Sinta → Bima &amp; Laras</b><span>Referensi karakter dan layout lingkungan.</span></li><li><b>Sinta → Maya &amp; Rizky</b><span>Referensi 3D, blocking, kamera, dan gerak.</span></li><li><b>Sinta → Dimas &amp; Fajar</b><span>Key pose, timing, shot order, transisi, dan audio.</span></li></ol></div>
    <p class="toolchain-note">Catatan: tombol di atas membuat file template lokal. Impor/ekspor ke Storyboarder, Krita, atau Blender masih dilakukan di aplikasi masing-masing; ZORE AI belum mengendalikan aplikasi desktop secara langsung.</p>
  </section>`;
}

export function bindStoryboardToolchain(root=document){
  root.querySelector("[data-storyboard-start]")?.addEventListener("click",()=>{
    const title=root.querySelector("#task-title");
    const instructions=root.querySelector("#task-instructions");
    const employee=root.querySelector("#task-employee");
    if(!title||!instructions||!employee)return;
    title.value="Buat storyboard lengkap untuk proyek saya";
    instructions.value=[
      "Buat storyboard lengkap berdasarkan brief/naskah yang saya berikan.",
      "Sinta Maharani wajib menjadi spesialis pertama dan menyusun scene breakdown, story beats, shot list, panel per panel, framing, sudut kamera, komposisi, blocking, pose/ekspresi, gerak kamera, durasi, dialog/SFX, transisi, continuity, prompt visual, dan catatan produksi.",
      "Setelah hasil Sinta selesai, teruskan otomatis melalui antrean berurutan kepada Bima untuk desain karakter dan Laras untuk desain latar. Jika brief memerlukan 3D, libatkan Maya; jika memerlukan animasi, libatkan Dimas; jika memerlukan video/editing, libatkan Fajar sesuai relevansi.",
      "Setiap karyawan wajib membaca hasil tahap sebelumnya dan menyerahkan deliverable konkret untuk tahap berikutnya. Nadia melakukan pemeriksaan dan penggabungan akhir.",
      "Arah visual/gaya: [isi gaya visual]. Target durasi: [isi durasi]. Audiens: [isi audiens]. Format akhir: storyboard panel dan shot list.",
      "Jangan mengaku membuat file gambar, animatic, BLEND, GLB, atau video jika artefaknya belum benar-benar dihasilkan. Sertakan daftar aset dan format ekspor yang disarankan."
    ].join("\\n");
    employee.value="3";
    root.querySelector("#task-panel")?.scrollIntoView({behavior:"smooth",block:"start"});
    title.focus();
  });
  root.querySelectorAll("[data-toolchain-download]").forEach(button=>{
    button.addEventListener("click",()=>{
      const kind=button.dataset.toolchainDownload;
      const panels=[{shot:1,scene:"Scene 01",duration_seconds:4,shot_size:"MS",camera_angle:"eye-level",composition:"",character_position:"",pose_expression:"",action:"",camera_movement:"static",dialogue:"",sfx:"",transition:"cut",visual_prompt:"",production_notes:""}];
      const handoff={project:"Nama proyek",owner:"Sinta Maharani",apps:STORYBOARD_TOOLCHAIN.apps,handoffs:STORYBOARD_TOOLCHAIN.handoffs,asset_rules:{2d:["PNG","JPG","PDF","KRA","ORA"],3d:["BLEND","GLB","GLTF","FBX"],planning:["JSON","CSV","PDF"]}};
      const csvHeader="shot,scene,duration_seconds,shot_size,camera_angle,composition,character_position,pose_expression,action,camera_movement,dialogue,sfx,transition,visual_prompt,production_notes";
      const csvRow="1,Scene 01,4,MS,eye-level,,,,,static,,,cut,,";
      const content=kind==="csv"?csvHeader+"\n"+csvRow:JSON.stringify(kind==="handoff"?handoff:{project:"Nama proyek",version:1,owner:"Sinta Maharani",visual_direction:"",scenes:[{scene:"Scene 01",purpose:"",location:"",time_of_day:"",panels}]},null,2);
      const type=kind==="csv"?"text/csv;charset=utf-8":"application/json;charset=utf-8";
      const blob=new Blob([content],{type}),url=URL.createObjectURL(blob),a=document.createElement("a");
      a.href=url;a.download=kind==="csv"?"zore-shot-list-template.csv":kind==="handoff"?"zore-creative-handoff.json":"zore-storyboard-template.json";
      document.body.append(a);a.click();a.remove();URL.revokeObjectURL(url);
    });
  });
}
