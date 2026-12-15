import {
  Engine, Scene, Vector3, Color3, Color4, ArcRotateCamera,
  HemisphericLight, DirectionalLight, MeshBuilder, StandardMaterial,
  TransformNode, ActionManager, ExecuteCodeAction
} from "@babylonjs/core";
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
  const info = {name,description:departmentData.find(d=>d[0]===name)?.[3] || "Area fasilitas kantor ZORE AI."};
  addBox(name+"-base",x,0.10,z,7.0,0.22,6.0,M.floor,info);
  addBox(name+"-back",x,1.35,z+2.92,7.0,2.5,0.16,M.wall);
  addBox(name+"-left",x-3.42,1.35,z,0.16,2.5,5.8,M.wall);
  addBox(name+"-right",x+3.42,1.35,z,0.16,2.5,5.8,M.wall);
  // Open-roof layout keeps the room interiors visible from the orbit camera.
  addBox(name+"-front-glass",x,1.25,z-2.88,6.7,2.15,0.08,M.glass);
  addBox(name+"-sign",x,2.0,z-2.98,3.4,0.16,0.12,M.cyan);
  // One shared meeting/work island per room: deliberately low mesh count.
  addBox(name+"-table",x,0.66,z,2.7,0.16,1.15,M.wood);
  for (const dx of [-1.05,1.05]) addBox(name+"-monitor-"+dx,x+dx,1.05,z-0.12,0.48,0.62,0.08,M.dark);
  return info;
}

// Compact modern campus: a single courtyard, six simple buildings and landscaping.
addBox("campus-platform",0,-0.42,0,27,0.55,25,M.ground);
addBox("courtyard",0,-0.08,0,13,0.12,20,M.floor);
addBox("main-walkway",0,0.0,0,2.2,0.08,22,M.white);
addBox("front-plaza",0,0.0,-10.1,16,0.08,3.0,M.dark);
addBox("zore-entry-sign",0,1.0,-11.6,6.2,1.5,0.22,M.dark);
addBox("zore-entry-light",0,1.15,-11.74,4.8,0.16,0.06,M.cyan);
for (const [name,x,z] of departmentData) {
  const info = addRoom(name,x,z,M.wall);
  departments.push({name,x,z,description:info.description});
}
for (const [x,z] of [[-11,-9],[11,-9],[-11,9],[11,9],[-5,0],[5,0]]) {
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
  const x = [-8,-5.5,-2.5,0,2.5,5.5,8,-8,-4,0,4,8][index];
  const z = index < 6 ? -1.8 : 8.4;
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
  const actor = {employeeIdx:index, name:"Karyawan "+(index+1), root, head, status:"available", activity:"idle", target:null, phase:index*0.7, speed:0.85, taskTitle:""};
  root.getChildMeshes().forEach(mesh=>{mesh.isPickable=true;mesh.metadata={employee:actor};});
  root.getChildMeshes().forEach(mesh=>{
    mesh.actionManager=new ActionManager(scene);
    mesh.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger,()=>showEmployee(actor)));
  });
  employees.push(actor);
  return actor;
}
for (let i=0;i<12;i++) makeEmployee(i);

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
      if(dist<0.18){a.target=null;a.activity="idle";}
      else{a.root.position.x+=dx/dist*a.speed*dt;a.root.position.z+=dz/dist*a.speed*dt;a.root.rotation.y=Math.atan2(-dx,-dz);}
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
