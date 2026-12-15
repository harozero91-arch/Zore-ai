import {
  Engine, Scene, Vector3, Color3, Color4, ArcRotateCamera,
  HemisphericLight, DirectionalLight, MeshBuilder, StandardMaterial,
  TransformNode, ActionManager, ExecuteCodeAction, SceneLoader
} from "@babylonjs/core";
import "@babylonjs/loaders/glTF";
import { supabase } from "./supabase.js";

const canvas = document.getElementById("zore-office-canvas");
if (!canvas) throw new Error("Canvas kantor ZORE tidak ditemukan.");
const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || Math.min(innerWidth, innerHeight) < 700;
canvas.style.touchAction = "none";
canvas.style.pointerEvents = "auto";
canvas.tabIndex = 0;

const engine = new Engine(canvas, !mobile, {
  antialias: !mobile,
  preserveDrawingBuffer: false,
  stencil: false,
  powerPreference: mobile ? "low-power" : "high-performance",
  adaptToDeviceRatio: false
}, false);
engine.setHardwareScalingLevel(mobile ? 1.55 : Math.max(1, 1 / (devicePixelRatio || 1)));
const scene = new Scene(engine);
scene.clearColor = new Color4(0.035, 0.065, 0.095, 1);
scene.skipPointerMovePicking = true;
scene.autoClear = true;
scene.autoClearDepthAndStencil = true;

const camera = new ArcRotateCamera("ZORE-Campus-Camera", -Math.PI / 3, 1.12, 37, new Vector3(0, 0, 0), scene);
camera.attachControl(canvas, false);
camera.lowerRadiusLimit = 17;
camera.upperRadiusLimit = 48;
camera.lowerBetaLimit = 0.42;
camera.upperBetaLimit = 1.42;
camera.wheelPrecision = 65;
camera.panningSensibility = 95;
camera.inertia = 0.78;
if (camera.inputs.attached?.pointers) {
  camera.inputs.attached.pointers.buttons = [0, 1, 2];
  camera.inputs.attached.pointers.multiTouchPanAndZoom = true;
}

const ambient = new HemisphericLight("office-ambient", new Vector3(0, 1, 0), scene);
ambient.intensity = mobile ? 0.95 : 0.82;
const sun = new DirectionalLight("office-key", new Vector3(-0.45, -1, -0.55), scene);
sun.position = new Vector3(12, 20, 16);
sun.intensity = mobile ? 0.75 : 1.0;

function mat(name, hex, emissive = false, alpha = 1) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.12, 0.16, 0.2);
  m.emissiveColor = emissive ? Color3.FromHexString(hex).scale(0.32) : Color3.Black();
  m.alpha = alpha;
  return m;
}
const M = {
  ground: mat("Midnight blue game backdrop", "#243a68"),
  floor: mat("Warm oak office floor", "#946746"),
  wall: mat("Warm office walls", "#b88c68"),
  dark: mat("Graphite furniture", "#263746"),
  glass: mat("Office window blue glass", "#66b8d0", true, 0.86),
  cyan: mat("ZORE cyan", "#22c8ed", true),
  wood: mat("Warm walnut furniture", "#765039"),
  chair: mat("Chair navy", "#27445b"),
  leaf: mat("Garden green", "#4c9878"),
  trunk: mat("Tree wood", "#76543b"),
  white: mat("Warm white", "#f1f5f5"),
  gold: mat("Accent gold", "#e5b85d", true),
  skin: mat("Skin", "#d5a27e"),
  hair: mat("Hair", "#26303a"),
  navy: mat("Uniform navy", "#244b70"),
  teal: mat("Uniform teal", "#218b91"),
  violet: mat("Uniform violet", "#735da7"),
  orange: mat("Uniform orange", "#c87943")
};
const employees = [];
const departmentData = [
  ["Command Center", -8, -5, "Pusat arahan dan koordinasi operasional ZORE AI."],
  ["Creative Studio", 0, -5, "Ruang ide, penulisan, storyboard, dan produksi kreatif."],
  ["3D & Animation Lab", 8, -5, "Laboratorium aset 3D, rigging, dan animasi."],
  ["Engineering", -8, 5, "Ruang pemrograman, integrasi, dan pengujian sistem."],
  ["Research Hub", 0, 5, "Ruang riset, analisis, dan pengembangan konsep."],
  ["Review & Meeting", 8, 5, "Ruang rapat, pemeriksaan hasil, dan keputusan tim."]
];
const departments = [];

function addBox(name, x, y, z, w, h, d, material, info = null) {
  const mesh = MeshBuilder.CreateBox(name, { width:w, height:h, depth:d }, scene);
  mesh.position.set(x,y,z);
  mesh.material = material;
  if (info) {
    mesh.metadata = info;
    mesh.isPickable = true;
    mesh.actionManager = new ActionManager(scene);
    mesh.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger, () => showInfo(info)));
  }
  return mesh;
}
function addCylinder(name,x,y,z,diameter,height,material,tessellation=8) {
  const mesh = MeshBuilder.CreateCylinder(name,{diameter,height,tessellation},scene);
  mesh.position.set(x,y,z); mesh.material=material; return mesh;
}
function addRoom(name,x,z,material) {
  const info={name,description:departmentData.find(d=>d[0]===name)?.[3]||"Area fasilitas kantor ZORE AI."};
  departments.push({name,x,z,description:info.description});
  return info;
}

// One connected open-plan headquarters, styled like an isometric management game.
addBox("blue-world-backdrop",0,-0.72,0,46,0.16,39,M.ground);
addBox("headquarters-oak-floor",0,-0.20,0,27,0.46,21,M.floor,{name:"ZORE Headquarters",description:"Kantor utama ZORE WORLD. Pilih meja, departemen, atau karakter untuk berinteraksi."});
// Perimeter walls stay low/open so the whole office remains visible from the game camera.
addBox("rear-warm-wall",0,1.65,10.38,27,3.5,0.28,M.wall);
addBox("left-warm-wall",-13.38,1.65,0,0.28,3.5,20.5,M.wall);
addBox("right-warm-wall",13.38,1.65,1.0,0.28,3.5,18.5,M.wall);
for(let i=0;i<8;i++){
  const x=-11.4+i*3.25;
  addBox("rear-window-frame-"+i,x,2.0,10.19,1.65,1.9,0.07,M.dark);
  addBox("rear-window-glass-"+i,x,2.0,10.13,1.38,1.62,0.05,M.glass);
}
// Low glass/wood partitions hint at departments without closing off the isometric view.
for(const x of [-4.55,4.55]) addBox("low-partition-x-"+x,x,0.66,0,0.12,1.25,19.7,M.dark);
addBox("low-partition-meeting",0,0.58,5.7,8.9,1.08,0.12,M.glass);
addBox("zore-logo-wall",0,2.0,10.15,5.2,0.22,0.12,M.cyan);
for(const [name,x,z] of departmentData) addRoom(name,x,z,M.wall);

// Reusable desk kit: wood worktop, slim legs, screen, keyboard and task chair.
function addDeskKit(id,x,z,rotation=0){
  const top=addBox("desk-top-"+id,x,0.86,z,2.25,0.14,1.05,M.wood);
  top.rotation.y=rotation;
  for(const dx of [-0.92,0.92]) for(const dz of [-0.38,0.38]) addBox("desk-leg-"+id+"-"+dx+"-"+dz,x+dx,0.42,z+dz,0.09,0.82,0.09,M.dark);
  const monitor=addBox("monitor-"+id,x,1.43,z+0.28,0.82,0.52,0.09,M.dark);
  const screen=addBox("monitor-glow-"+id,x,1.44,z+0.225,0.68,0.37,0.025,M.cyan);
  addBox("keyboard-"+id,x,0.96,z-0.24,0.68,0.035,0.22,M.dark);
  addBox("chair-seat-"+id,x,0.58,z-0.95,0.78,0.16,0.72,M.chair);
  addBox("chair-back-"+id,x,0.98,z-1.28,0.78,0.78,0.15,M.chair);
}
const deskSpots=[
  [-9.2,-6.8],[-4.6,-6.8],[0,-6.8],[4.6,-6.8],[9.2,-6.8],
  [-9.2,-1.7],[-4.6,-1.7],[0,-1.7],[4.6,-1.7],[9.2,-1.7],
  [-9.2,3.3],[-4.6,3.3],[0,3.3],[4.6,3.3],[9.2,3.3]
];
deskSpots.forEach(([x,z],i)=>addDeskKit(i,x,z,i%2?0.04:-0.04));
// Executive meeting table and visitor seating.
addBox("meeting-table",0,0.9,7.1,5.2,0.18,1.65,M.wood);
for(const x of [-1.7,-0.55,0.55,1.7]) addBox("meeting-chair-"+x,x,0.58,5.95,0.72,0.18,0.72,M.chair);
// Lounge: sofas, coffee table and indoor greenery.
for(const [x,z] of [[-10,7.2],[10,7.2]]){
  addBox("lounge-sofa-"+x,x,0.58,z,3.0,0.72,1.05,M.chair);
  addBox("lounge-back-"+x,x,1.08,z+0.42,3.0,0.72,0.2,M.chair);
  addBox("lounge-table-"+x,x,0.48,z-1.15,1.65,0.16,0.8,M.wood);
}
for(const [x,z] of [[-11,-8.6],[11,-8.6],[-11,8.8],[11,8.8],[-6,7.8],[6,7.8]]){
  addCylinder("planter-pot-"+x+"-"+z,x,0.42,z,0.78,0.78,M.dark,8);
  const crown=MeshBuilder.CreateSphere("office-plant-"+x+"-"+z,{diameter:1.1,segments:6},scene);
  crown.position.set(x,1.25,z);crown.material=M.leaf;
}
// Subtle entry strip and reception desk at the front edge.
addBox("entry-rug",0,0.055,-9.45,9.5,0.08,1.25,M.dark);
addBox("reception-desk",0,0.66,-8.7,3.6,0.9,0.95,M.wood);
addBox("reception-sign",0,1.3,-9.18,2.8,0.16,0.08,M.cyan);

function showInfo(info) {
  const panel = document.getElementById("office-info");
  if (!panel) return;
  panel.querySelector("strong").textContent = info.name;
  panel.querySelector("span").textContent = info.description;
  panel.hidden = false;
  const actions = document.getElementById("office-employee-actions");
  if (actions) actions.hidden = true;
}

function makeEmployee(index) {
  const root = new TransformNode("employee-root-"+index,scene);
  const x = [-9.2,-4.6,0,4.6,9.2,-9.2,-4.6,0,4.6,9.2,-4.6,4.6][index];
  const z = index < 5 ? -5.5 : index < 10 ? -0.4 : 4.5;
  root.position.set(x,0.12,z);
  const uniform = [M.navy,M.teal,M.violet,M.orange][index%4];
  const part = (name,diameter,height,material,y) => {
    const mesh = MeshBuilder.CreateCylinder(name,{diameter,height,tessellation:8},scene);
    mesh.parent=root; mesh.position.y=y; mesh.material=material; return mesh;
  };
  part("body-"+index,0.56,0.92,uniform,0.93);
  const head = MeshBuilder.CreateSphere("head-"+index,{diameter:0.54,segments:8},scene);
  head.parent=root; head.position.y=1.68; head.material=M.skin;
  const hair = MeshBuilder.CreateSphere("hair-"+index,{diameter:0.56,segments:8},scene);
  hair.parent=root; hair.position.y=1.88; hair.scaling.y=0.45; hair.material=M.hair;
  for (const side of [-1,1]) {
    const arm = MeshBuilder.CreateCylinder("arm-"+index+"-"+side,{diameter:0.16,height:0.7,tessellation:6},scene);
    arm.parent=root; arm.position.set(side*0.38,1.0,0); arm.rotation.z=side*0.18; arm.material=uniform;
  }
  for (const side of [-1,1]) {
    const leg = MeshBuilder.CreateCylinder("leg-"+index+"-"+side,{diameter:0.18,height:0.68,tessellation:6},scene);
    leg.parent=root; leg.position.set(side*0.16,0.34,0); leg.material=M.chair;
  }
  const actor = {employeeIdx:index, name:"Karyawan "+(index+1), root, head, placeholderMeshes:root.getChildMeshes(), status:"available", activity:"idle", target:null, phase:index*0.7, speed:0.85, taskTitle:""};
  root.getChildMeshes().forEach(mesh=>{mesh.isPickable=true;mesh.metadata={employee:actor};});
  root.getChildMeshes().forEach(mesh=>{
    mesh.actionManager=new ActionManager(scene);
    mesh.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger,()=>showEmployee(actor)));
  });
  employees.push(actor);
  return actor;
}

for (let i=0;i<12;i++) makeEmployee(i);

// Individual ZORE GLB models and animation clips from the supplied archive manifest.
const characterModelFiles = new Map([
  ["arka zore","arka-zore.glb"],["bima santoso","bima-santoso.glb"],
  ["dimas kurniawan","dimas-kurniawan.glb"],["fajar nugroho","fajar-nugroho.glb"],
  ["laras ayu","laras-ayu.glb"],["maya kusuma","maya-kusuma.glb"],
  ["nadia pratama","nadia-pratama.glb"],["naufal pradana","naufal-pradana.glb"],
  ["putri anindya","putri-anindya.glb"],["raka wibisono","raka-wibisono.glb"],
  ["rizky aditya","rizky-aditya.glb"],["sinta maharani","sinta-maharani.glb"]
]);
const characterHeightMeters = {"arka zore":1.82,"bima santoso":1.79,"dimas kurniawan":1.74,"fajar nugroho":1.78,"laras ayu":1.70,"maya kusuma":1.69,"nadia pratama":1.68,"naufal pradana":1.77,"putri anindya":1.66,"raka wibisono":1.76,"rizky aditya":1.80,"sinta maharani":1.64};
const characterLoadPromises = new Map();
function normalizeEmployeeName(value) {
  return String(value||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9 ]/g,"").replace(/\s+/g," ").trim();
}
function setCharacterAnimation(actor, name, loop=true) {
  if (!actor.animationGroups?.length) return;
  const selected=actor.animationGroups.find(group=>group.name===name);
  if (!selected) return;
  for (const group of actor.animationGroups) {
    if (group===selected) group.start(loop,1);
    else group.stop();
  }
  actor.activeAnimation=name;
}
async function loadEmployeeGLB(actor) {
  const key=normalizeEmployeeName(actor.name), filename=characterModelFiles.get(key);
  if (!filename || actor.glbLoaded) return false;
  if (characterLoadPromises.has(key)) return characterLoadPromises.get(key);
  const promise=(async()=>{
    try {
      const imported=await SceneLoader.ImportMeshAsync("", "/characters/", filename, scene);
      const visualRoot=new TransformNode("glb-visual-"+actor.employeeIdx,scene);
      for (const node of [...imported.meshes,...imported.transformNodes]) {
        if (!node.parent) node.parent=visualRoot;
      }
      visualRoot.parent=actor.root;
      visualRoot.computeWorldMatrix(true);
      let minY=Infinity,maxY=-Infinity;
      for (const mesh of imported.meshes) {
        if (!mesh.getBoundingInfo || mesh.name==="__root__") continue;
        mesh.computeWorldMatrix(true);
        const bounds=mesh.getBoundingInfo().boundingBox;
        minY=Math.min(minY,bounds.minimumWorld.y);
        maxY=Math.max(maxY,bounds.maximumWorld.y);
      }
      const measured=maxY-minY, desired=characterHeightMeters[key]||1.72;
      const scale=measured>0.01?desired/measured:1;
      visualRoot.scaling.setAll(scale);
      visualRoot.position.y=measured>0.01?(-minY*scale+0.08):0.08;
      actor.animationGroups=imported.animationGroups||[];
      actor.glbRoot=visualRoot;
      actor.glbLoaded=true;
      for (const mesh of actor.placeholderMeshes||[]) mesh.setEnabled(false);
      setCharacterAnimation(actor,"Idle_Natural",true);
      return true;
    } catch(error) {
      console.warn("GLB karyawan gagal dimuat:",actor.name,filename,error);
      return false;
    }
  })();
  characterLoadPromises.set(key,promise);
  return promise;
}
async function loadAllEmployeeGLBs() {
  for (const actor of employees) {
    await loadEmployeeGLB(actor);
    await new Promise(resolve=>setTimeout(resolve,mobile?140:35));
  }
}


function showEmployee(actor) {
  const panel = document.getElementById("office-info");
  if (!panel) return;
  panel.querySelector("strong").textContent = actor.name+" · "+(actor.status==="in_progress"?"Sedang bekerja":"Siap bekerja");
  panel.querySelector("span").textContent = (actor.taskTitle || "Belum ada tugas aktif")+" · "+actor.activity;
  panel.hidden = false;
  window.selectedOfficeActor = actor;
  const actions = document.getElementById("office-employee-actions");
  if (actions) actions.hidden = false;
}
const statusLabels={queued:"Menunggu tugas",in_progress:"Sedang bekerja",submitted:"Menunggu pemeriksaan",revision:"Perlu revisi",approved:"Selesai",failed:"Terhambat"};
const employeeNames=new Map(), employeeTasks=new Map();
function updateRoster() {
  for (const actor of employees) {
    actor.name=employeeNames.get(actor.employeeIdx)||actor.name;
    const task=employeeTasks.get(actor.employeeIdx);
    actor.status=task?.status||"available";
    actor.taskTitle=task?.title||"";
  }
  const live=document.getElementById("office-live-status");
  if(live) live.textContent="Kantor 3D ringan · "+employeeNames.size+" profil · "+[...employeeTasks.values()].filter(t=>t.status==="in_progress").length+" aktif";
}
async function loadRoster() {
  if (!supabase) return;
  const {data:auth}=await supabase.auth.getUser();
  if (!auth?.user) return;
  const owner=auth.user.id;
  const [staff,tasks]=await Promise.all([
    supabase.from("office_employees").select("idx,name,role").eq("owner_id",owner).order("idx"),
    supabase.from("office_tasks").select("id,employee_idx,title,status,progress,updated_at").eq("owner_id",owner).in("status",["queued","in_progress","submitted","revision","failed"]).order("updated_at",{ascending:false}).limit(100)
  ]);
  if(staff.error||tasks.error) throw staff.error||tasks.error;
  employeeNames.clear(); employeeTasks.clear();
  for(const e of staff.data||[]) employeeNames.set(Number(e.idx),e.name||e.role||"Karyawan "+e.idx);
  for(const t of tasks.data||[]) { const idx=Number(t.employee_idx); if(idx!==4&&!employeeTasks.has(idx)) employeeTasks.set(idx,t); }
  updateRoster();
  loadAllEmployeeGLBs().catch(error=>console.warn("Pemuatan model GLB ZORE:",error));
  const list=document.getElementById("office-workforce-list");
  if(list){
    list.replaceChildren();
    for(const actor of employees){
      const button=document.createElement("button"); button.type="button";
      const strong=document.createElement("b"); strong.textContent=actor.name;
      const span=document.createElement("span"); span.textContent=statusLabels[actor.status]||"Siap bekerja";
      button.append(strong,document.createElement("br"),span);
      if(actor.employeeIdx===4) button.title="Profil tersimpan, tidak masuk susunan pekerjaan.";
      button.addEventListener("click",()=>{showEmployee(actor); document.getElementById("office-workforce-drawer").hidden=true;});
      list.append(button);
    }
  }
}
loadRoster().catch(error=>console.warn("Roster ZORE tidak termuat:",error));
supabase?.auth.onAuthStateChange((event)=>{if(event==="SIGNED_IN"||event==="TOKEN_REFRESHED")loadRoster().catch(console.warn);});
supabase?.channel("zore-office-roster-lite")
 .on("postgres_changes",{event:"*",schema:"public",table:"office_tasks"},()=>loadRoster().catch(console.warn))
 .on("postgres_changes",{event:"*",schema:"public",table:"office_employees"},()=>loadRoster().catch(console.warn))
 .subscribe();

window.__zoreOfficeGame = {
  getEmployees:()=>employees.map(a=>({idx:a.employeeIdx,name:a.name,status:a.status,taskTitle:a.taskTitle,activity:a.activity,position:{x:a.root.position.x,z:a.root.position.z}})),
  getDepartments:()=>departments.map((d,index)=>({index,name:d.name,x:d.x,z:d.z,description:d.description})),
  focusEmployee(idx){const a=employees.find(e=>e.employeeIdx===Number(idx));if(!a)return false;camera.setTarget(a.root.position.clone());camera.radius=17;showEmployee(a);return true;},
  sendEmployeeToDepartment(idx,departmentIndex){const a=employees.find(e=>e.employeeIdx===Number(idx));const d=departments[Number(departmentIndex)];if(!a||!d||a.employeeIdx===4)return false;a.target=new Vector3(d.x,0.12,d.z);a.activity="walking";return true;},
  focusDepartment(index){const d=departments[Number(index)];if(!d)return false;camera.setTarget(new Vector3(d.x,0,d.z));camera.radius=18;return true;},
  resetCamera(){camera.setTarget(new Vector3(0,0.6,0));camera.alpha=-Math.PI/3;camera.beta=1.02;camera.radius=33;return true;}
};
window.dispatchEvent(new CustomEvent("zore-office-game-api-ready"));

document.getElementById("office-staff-toggle")?.addEventListener("click",()=>{
  const drawer=document.getElementById("office-workforce-drawer");
  if(drawer){drawer.hidden=!drawer.hidden;if(!drawer.hidden)loadRoster().catch(console.warn);}
});
document.getElementById("office-drawer-close")?.addEventListener("click",()=>{document.getElementById("office-workforce-drawer").hidden=true;});
document.getElementById("office-camera-reset")?.addEventListener("click",()=>window.__zoreOfficeGame.resetCamera());
document.getElementById("office-info-close")?.addEventListener("click",()=>{document.getElementById("office-info").hidden=true;});
document.getElementById("office-talk-to-employee")?.addEventListener("click",()=>{
  const a=window.selectedOfficeActor;if(!a)return;
  const other=employees.find(e=>e!==a&&e.employeeIdx!==4);
  const feed=document.getElementById("office-social-feed");
  setCharacterAnimation(a,"Talk_Wave_React",false);
  if(feed)feed.textContent=other?a.name+" sedang berdiskusi dengan "+other.name+".":"Belum ada rekan yang tersedia.";
});
document.getElementById("office-call-employee")?.addEventListener("click",()=>{
  const a=window.selectedOfficeActor;if(!a)return;
  a.target=new Vector3(0,0.12,0);a.activity="menuju pusat kantor";
  document.getElementById("office-info").hidden=true;
});

let lastRender=0, firstFrame=false, previous=performance.now();
engine.runRenderLoop(()=>{
  const now=performance.now();
  if(mobile&&now-lastRender<1000/24)return;
  lastRender=now;
  const dt=Math.min((now-previous)/1000,0.05); previous=now;
  for(const a of employees){
    if(a.target){
      const dx=a.target.x-a.root.position.x,dz=a.target.z-a.root.position.z;
      const dist=Math.hypot(dx,dz);
      if(dist<0.18){a.target=null;a.activity="idle";setCharacterAnimation(a,a.status==="in_progress"?"Sit_Working":"Idle_Natural",true);}
      else{if(a.activeAnimation!=="Walk_Cycle"){a.activity="walking";setCharacterAnimation(a,"Walk_Cycle",true);}a.root.position.x+=dx/dist*a.speed*dt;a.root.position.z+=dz/dist*a.speed*dt;a.root.rotation.y=Math.atan2(-dx,-dz);}
    }else if(now/1000+a.phase>0 && a.employeeIdx!==4 && Math.sin(now*0.0002+a.phase)>0.998){
      const d=departments[(a.employeeIdx+Math.floor(now/30000))%departments.length];
      a.target=new Vector3(d.x+(a.employeeIdx%2?0.9:-0.9),0.12,d.z);
      a.activity="berjalan ke "+d.name;
    }
    a.head.rotation.y=Math.sin(now*0.001+a.phase)*0.08;
  }
  scene.render();
  if(!firstFrame){
    firstFrame=true;
    window.__zoreOffice3DReady=true;
    window.__zoreOfficeDiagnostics={renderer:"Babylon WebGL 3D · rebuilt lightweight campus",viewport:{width:innerWidth,height:innerHeight},hardwareScalingLevel:engine.getHardwareScalingLevel(),employees:12,meshCount:scene.meshes.length,mobile};
    if(document.getElementById("office-social-feed"))document.getElementById("office-social-feed").textContent="Kantor 3D baru aktif · 12 profil karyawan.";
    window.dispatchEvent(new CustomEvent("zore-office-render-ready",{detail:window.__zoreOfficeDiagnostics}));
  }
});
let resizeFrame=0;
window.addEventListener("resize",()=>{
  cancelAnimationFrame(resizeFrame);
  resizeFrame=requestAnimationFrame(()=>{if(!engine.isDisposed)engine.resize();});
});
canvas.addEventListener("webglcontextlost",event=>{
  event.preventDefault();
  window.__zoreOffice3DReady=false;
  window.__zoreOfficeDiagnostics={renderer:"context-lost",message:"WebGL context hilang pada perangkat."};
  const feed=document.getElementById("office-social-feed");if(feed)feed.textContent="Grafis 3D terputus. Muat ulang halaman untuk mencoba kembali.";
});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden||engine.isDisposed)return;
  requestAnimationFrame(()=>{engine.resize();camera.detachControl();camera.attachControl(canvas,false);});
});
window.addEventListener("beforeunload",()=>{scene.dispose();engine.dispose();});
