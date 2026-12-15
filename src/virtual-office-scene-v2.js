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
camera.lowerRadiusLimit = 13;
camera.upperRadiusLimit = 64;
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
  ground: mat("Campus slate", "#243746"),
  floor: mat("Office floor", "#91a9b6"),
  wall: mat("Building walls", "#d6e1e6"),
  dark: mat("Roof graphite", "#203747"),
  glass: mat("Blue glass", "#48a6c5", true, 0.72),
  cyan: mat("ZORE cyan", "#22c8ed", true),
  wood: mat("Warm timber", "#916342"),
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
  ["Executive Suite", 0, -10.5, "Ruang direktur utama dan pusat strategi ZORE AI."],
  ["Creative Studio", -10.5, -4.2, "Ruang manajemen kreatif, penulisan, dan storyboard."],
  ["Art & Worldbuilding Lab", 10.5, -4.2, "Ruang desain karakter dan lingkungan 3D."],
  ["Animation & Technical Art Bay", -10, 5.8, "Ruang animasi 2D/3D, sculpting, dan technical art."],
  ["R&D, Engineering & QA Core", 10, 5.8, "Ruang riset, software engineering, dan quality assurance."]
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
  const info = {name,description:departmentData.find(d=>d[0]===name)?.[3] || "Area fasilitas kantor ZORE AI."};
  addBox(name+"-base",x,0.10,z,9.0,0.22,8.0,M.floor,info);
  addBox(name+"-back",x,1.35,z+3.92,9.0,2.5,0.16,M.wall);
  addBox(name+"-left",x-4.42,1.35,z,0.16,2.5,7.8,M.wall);
  addBox(name+"-right",x+4.42,1.35,z,0.16,2.5,7.8,M.wall);
  // Open-roof layout keeps all workstations visible and touch-accessible.
  addBox(name+"-front-glass",x,1.25,z-3.88,8.6,2.15,0.08,M.glass);
  addBox(name+"-sign",x,2.0,z-3.98,4.0,0.16,0.12,M.cyan);
  addBox(name+"-table",x,0.66,z,3.0,0.16,1.3,M.wood);
  for (const dx of [-1.15,1.15]) addBox(name+"-monitor-"+dx,x+dx,1.05,z-0.12,0.5,0.62,0.08,M.dark);
  addBox(name+"-workwall",x,1.45,z+2.7,3.8,0.9,0.12,M.dark);
  addBox(name+"-workwall-light",x,1.92,z+2.62,2.7,0.07,0.04,M.cyan);
  return info;
}

// Compact modern campus: a single courtyard, six simple buildings and landscaping.
addBox("campus-platform",0,-0.42,0,34,0.55,29,M.ground);
addBox("courtyard",0,-0.08,0,12,0.12,18,M.floor);
addBox("main-walkway",0,0.0,0,2.2,0.08,27,M.white);
addBox("front-plaza",0,0.0,-14.7,17,0.08,3.0,M.dark);
addBox("zore-entry-sign",0,1.0,-16.0,6.2,1.5,0.22,M.dark);
addBox("zore-entry-light",0,1.15,-16.14,4.8,0.16,0.06,M.cyan);
for (const [name,x,z] of departmentData) {
  const info = addRoom(name,x,z,M.wall);
  departments.push({name,x,z,description:info.description});
}
for (const [x,z] of [[-15,-14],[15,-14],[-15,13],[15,13],[-5,0],[5,0]]) {
  addCylinder("garden-trunk",x,0.65,z,0.28,1.3,M.trunk,6);
  const crown = MeshBuilder.CreateSphere("garden-crown",{diameter:1.6,segments:6},scene);
  crown.position.set(x,1.65,z); crown.material=M.leaf;
}
for (let i=0;i<4;i++) {
  addBox("parking-bay-"+i,-10+i*1.35,0.02,-11.2,0.9,0.035,1.8,M.white);
}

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
  const initial = CHARACTER_ROSTER[index];
  const x = initial.position[0];
  const z = initial.position[2];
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
  const actor = {employeeIdx:index, name:initial.name, role:initial.role, room:initial.room, modelFile:initial.file, root, head, status:"available", activity:"idle", target:null, phase:index*0.7, speed:0.85, taskTitle:"", animationGroups:[], currentClip:"", modelLoaded:false, placeholderMeshes:root.getChildMeshes().slice()};
  root.getChildMeshes().forEach(mesh=>{mesh.isPickable=true;mesh.metadata={employee:actor};});
  root.getChildMeshes().forEach(mesh=>{
    mesh.actionManager=new ActionManager(scene);
    mesh.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger,()=>showEmployee(actor)));
  });
  employees.push(actor);
  return actor;
}
const CHARACTER_ROSTER = [
  {idx:0,name:"Arka Zore",role:"CEO",file:"arka-zore.glb",heightM:1.82,room:"Executive Suite",position:[0,0.12,-10.3],rotationY:0,defaultClip:"Idle_Natural"},
  {idx:1,name:"Nadia Pratama",role:"AI Creative Manager",file:"nadia-pratama.glb",heightM:1.68,room:"Creative Studio",position:[-8.6,0.12,-5.3],rotationY:-0.55,defaultClip:"Sit_Working"},
  {idx:2,name:"Raka Wibisono",role:"AI Scriptwriter",file:"raka-wibisono.glb",heightM:1.76,room:"Creative Studio",position:[-12,0.12,-2.4],rotationY:0.35,defaultClip:"Sit_Working"},
  {idx:3,name:"Sinta Maharani",role:"AI Storyboard Artist",file:"sinta-maharani.glb",heightM:1.64,room:"Creative Studio",position:[-9.2,0.12,-2.3],rotationY:-0.35,defaultClip:"Sit_Working"},
  {idx:4,name:"Bima Santoso",role:"AI Character Designer",file:"bima-santoso.glb",heightM:1.79,room:"Art & Worldbuilding Lab",position:[9,0.12,-5.2],rotationY:0.25,defaultClip:"Sit_Working"},
  {idx:5,name:"Laras Ayu",role:"AI Environment Designer",file:"laras-ayu.glb",heightM:1.70,room:"Art & Worldbuilding Lab",position:[12.1,0.12,-3],rotationY:-0.65,defaultClip:"Idle_Natural"},
  {idx:6,name:"Dimas Kurniawan",role:"AI 2D Animator",file:"dimas-kurniawan.glb",heightM:1.74,room:"Animation & Technical Art Bay",position:[-12.3,0.12,4.3],rotationY:0.4,defaultClip:"Sit_Working"},
  {idx:7,name:"Putri Anindya",role:"AI Visual QA",file:"putri-anindya.glb",heightM:1.66,room:"R&D, Engineering & QA Core",position:[8.4,0.12,4.2],rotationY:-0.45,defaultClip:"Idle_Natural"},
  {idx:8,name:"Fajar Nugroho",role:"AI Research Lead",file:"fajar-nugroho.glb",heightM:1.78,room:"R&D, Engineering & QA Core",position:[11.8,0.12,4.1],rotationY:0.5,defaultClip:"Idle_Natural"},
  {idx:9,name:"Maya Kusuma",role:"AI 3D Modeler",file:"maya-kusuma.glb",heightM:1.69,room:"Animation & Technical Art Bay",position:[-8.3,0.12,4.4],rotationY:-0.35,defaultClip:"Sit_Working"},
  {idx:10,name:"Rizky Aditya",role:"AI 3D Animator",file:"rizky-aditya.glb",heightM:1.80,room:"Animation & Technical Art Bay",position:[-10.3,0.12,7.4],rotationY:0.15,defaultClip:"Idle_Natural"},
  {idx:11,name:"Naufal Pradana",role:"AI Software Engineer",file:"naufal-pradana.glb",heightM:1.77,room:"R&D, Engineering & QA Core",position:[10.1,0.12,7.3],rotationY:-0.2,defaultClip:"Sit_Working"}
];
for (let i=0;i<12;i++) {
  const actor=makeEmployee(i);
  actor.root.rotation.y=CHARACTER_ROSTER[i].rotationY;
}
function setCharacterAnimation(actor, clipName) {
  if (!actor?.animationGroups?.length) return false;
  const wanted=String(clipName||"").toLowerCase();
  const group=actor.animationGroups.find(g=>g.name.toLowerCase()===wanted || g.name.toLowerCase().includes(wanted));
  if (!group || actor.currentClip===group.name) return Boolean(group);
  actor.animationGroups.forEach(g=>g.stop());
  group.start(true);
  actor.currentClip=group.name;
  return true;
}
async function loadCharacterModel(actor) {
  if (!actor?.modelFile || actor.modelLoaded) return;
  try {
    const result=await SceneLoader.ImportMeshAsync("", "/assets/characters/", actor.modelFile, scene);
    const visual=new TransformNode("glb-visual-"+actor.employeeIdx,scene);
    for(const node of [...result.transformNodes,...result.meshes]) {
      if(!node.parent && node!==visual) node.parent=visual;
    }
    visual.parent=actor.root;
    visual.computeWorldMatrix(true);
    const meshes=result.meshes.filter(m=>m.getTotalVertices()>0);
    let minY=Infinity,maxY=-Infinity;
    for(const mesh of meshes){
      mesh.computeWorldMatrix(true);
      const box=mesh.getBoundingInfo().boundingBox;
      minY=Math.min(minY,box.minimumWorld.y);
      maxY=Math.max(maxY,box.maximumWorld.y);
      mesh.isPickable=true;
      mesh.metadata={employee:actor};
      mesh.actionManager=new ActionManager(scene);
      mesh.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger,()=>showEmployee(actor)));
    }
    const measured=maxY-minY;
    if(Number.isFinite(measured)&&measured>0.05) visual.scaling.setAll((CHARACTER_ROSTER[actor.employeeIdx].heightM||1.72)/measured);
    for(const placeholder of actor.placeholderMeshes||[]) placeholder.dispose(false,true);
    actor.placeholderMeshes=[];
    actor.head=null;
    actor.animationGroups=result.animationGroups||[];
    actor.modelLoaded=true;
    setCharacterAnimation(actor,CHARACTER_ROSTER[actor.employeeIdx].defaultClip||"Idle_Natural");
  } catch(error) {
    console.warn("Model GLB gagal dimuat:",actor.modelFile,error);
    actor.modelLoaded=false;
  }
}
async function loadCharacterRoster() {
  // Stagger requests so mid-range Android devices do not decode all GLBs at once.
  for(const actor of employees) {
    await loadCharacterModel(actor);
    await new Promise(resolve=>setTimeout(resolve,mobile?90:20));
  }
}
loadCharacterRoster().catch(error=>console.warn("Roster GLB ZORE:",error));

function showEmployee(actor) {
  const panel = document.getElementById("office-info");
  if (!panel) return;
  panel.querySelector("strong").textContent = actor.name+" · "+actor.role+" · "+(actor.status==="in_progress"?"Sedang bekerja":"Siap bekerja");
  panel.querySelector("span").textContent = actor.room+" · "+(actor.taskTitle || "Belum ada tugas aktif")+" · "+actor.activity;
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
  getEmployees:()=>employees.map(a=>({idx:a.employeeIdx,name:a.name,role:a.role,room:a.room,modelFile:a.modelFile,modelLoaded:a.modelLoaded,status:a.status,taskTitle:a.taskTitle,activity:a.activity,position:{x:a.root.position.x,z:a.root.position.z}})),
  getDepartments:()=>departments.map((d,index)=>({index,name:d.name,x:d.x,z:d.z,description:d.description})),
  focusEmployee(idx){const a=employees.find(e=>e.employeeIdx===Number(idx));if(!a)return false;camera.setTarget(a.root.position.clone());camera.radius=17;showEmployee(a);return true;},
  sendEmployeeToDepartment(idx,departmentIndex){const a=employees.find(e=>e.employeeIdx===Number(idx));const d=departments[Number(departmentIndex)];if(!a||!d||a.employeeIdx===4)return false;a.target=new Vector3(d.x,0.12,d.z);a.activity="walking";return true;},
  focusDepartment(index){const d=departments[Number(index)];if(!d)return false;camera.setTarget(new Vector3(d.x,0,d.z));camera.radius=18;return true;},
  resetCamera(){camera.setTarget(Vector3.Zero());camera.alpha=-Math.PI/3;camera.beta=1.12;camera.radius=37;return true;}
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
  if(feed)feed.textContent=other?a.name+" sedang berdiskusi dengan "+other.name+".":"Belum ada rekan yang tersedia.";
  setCharacterAnimation(a,"Talk_Wave_React");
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
      if(dist<0.18){a.target=null;a.activity="idle";setCharacterAnimation(a,CHARACTER_ROSTER[a.employeeIdx].defaultClip||"Idle_Natural");}
      else{a.root.position.x+=dx/dist*a.speed*dt;a.root.position.z+=dz/dist*a.speed*dt;a.root.rotation.y=Math.atan2(-dx,-dz);setCharacterAnimation(a,"Walk_Cycle");}
    }else if(now/1000+a.phase>0 && a.employeeIdx!==4 && Math.sin(now*0.0002+a.phase)>0.998){
      const d=departments[(a.employeeIdx+Math.floor(now/30000))%departments.length];
      a.target=new Vector3(d.x+(a.employeeIdx%2?0.9:-0.9),0.12,d.z);
      a.activity="berjalan ke "+d.name;
    }
    if(a.head)a.head.rotation.y=Math.sin(now*0.001+a.phase)*0.08;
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
