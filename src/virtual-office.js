import {
  Engine, Scene, Mesh, ArcRotateCamera, Vector3, Color4, Color3,
  HemisphericLight, DirectionalLight, MeshBuilder, StandardMaterial,
  DynamicTexture, GlowLayer, ActionManager, ExecuteCodeAction, TransformNode
} from "@babylonjs/core";
import { supabase } from "./supabase.js";
import { getEmployee, getEmployeePersonality } from "./employee-character-system.js";
import "@babylonjs/loaders/glTF";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";

const canvas = document.getElementById("zore-office-canvas");
const isMobileOffice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || Math.min(window.innerWidth, window.innerHeight) < 700;
if (!canvas) throw new Error("ZORE office canvas tidak ditemukan.");
canvas.tabIndex = 0;
canvas.style.touchAction = "none";
canvas.style.pointerEvents = "auto";

// Android safety profile: reduce render resolution before the GPU is overloaded.
// The office remains fully 3D; only expensive detail and pixel density are reduced.
let officeTargetPixelRatio = isMobileOffice ? 0.85 : (window.devicePixelRatio || 1);
const getOfficeHardwareScale = () => {
  const dpr = window.devicePixelRatio || 1;
  return isMobileOffice ? Math.max(1, dpr / officeTargetPixelRatio) : 1;
};
function adaptOfficeRenderQuality() {
  if (!isMobileOffice || engine.isDisposed) return;
  const fps = engine.getFps();
  const nextTarget = fps < 18 ? 0.65 : fps < 23 ? 0.75 : 0.85;
  if (Math.abs(nextTarget - officeTargetPixelRatio) < 0.05) return;
  officeTargetPixelRatio = nextTarget;
  engine.setHardwareScalingLevel(getOfficeHardwareScale());
  engine.resize();
  window.__zoreOfficeDiagnostics = {
    ...(window.__zoreOfficeDiagnostics || {}),
    adaptiveTargetPixelRatio: officeTargetPixelRatio,
    adaptiveFps: Math.round(fps)
  };
}
const engine = new Engine(canvas, true, {
  antialias: !isMobileOffice,
  preserveDrawingBuffer: false,
  stencil: false,
  powerPreference: isMobileOffice ? "low-power" : "high-performance",
  adaptToDeviceRatio: true
}, true);
engine.setHardwareScalingLevel(getOfficeHardwareScale());
const scene = new Scene(engine);
scene.clearColor = new Color4(0.018, 0.035, 0.06, 1);

const camera = new ArcRotateCamera("ZORE-Isometric", -Math.PI / 4, 1.08, 58, new Vector3(0, 0, 0), scene);
// Keep Babylon's native pointer input on the actual canvas. One finger orbits;
// two fingers pinch to zoom and pan. Browser page gestures stay disabled only
// inside the canvas; the HTML controls remain independently tappable.
camera.attachControl(canvas, false);
camera.inertia = 0.82;
camera.lowerRadiusLimit = 20;
camera.upperRadiusLimit = 112;
camera.lowerBetaLimit = 0.32;
camera.upperBetaLimit = 1.48;
camera.wheelPrecision = 42;
camera.panningSensibility = 72;
const officePointerInput = camera.inputs.attached?.pointers;
if (officePointerInput) {
  officePointerInput.buttons = [0, 1, 2];
  officePointerInput.multiTouchPanAndZoom = true;
}
scene.skipPointerMovePicking = true;

new HemisphericLight("ambient", new Vector3(0, 1, 0), scene).intensity = 0.85;
const key = new DirectionalLight("key", new Vector3(-0.5, -1, -1), scene);
key.position = new Vector3(12, 18, 24);
key.intensity = 1.15;
// GlowLayer uses extra full-screen GPU passes; retain it on desktop only.
if (!isMobileOffice) {
  const glow = new GlowLayer("cyan-glow", scene);
  glow.intensity = 0.45;
}

function material(name, hex, emissive = false, alpha = 1) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.25, 0.35, 0.45);
  m.alpha = alpha;
  if (emissive) m.emissiveColor = Color3.FromHexString(hex);
  return m;
}
const avatarActors = [];
const mats = {
  ground: material("Obsidian floor", "#172737"),
  floor: material("Department floor", "#344657"),
  wall: material("Graphite wall", "#24394b"),
  cyan: material("Neon cyan", "#12bdf4", true),
  glass: material("Blue glass", "#26789b", true, 0.42),
  desk: material("Walnut", "#79502f"),
  seat: material("Seat", "#142b40"),
  screen: material("Monitor glow", "#16aee8", true),
  white: material("Porcelain", "#c9dce8")
};

function box(name, x, y, z, w, h, d, mat, pickInfo) {
  const mesh = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
  mesh.position.set(x, y, z);
  mesh.material = mat;
  if (pickInfo) {
    mesh.metadata = pickInfo;
    mesh.isPickable = true;
    mesh.actionManager = new ActionManager(scene);
    mesh.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger, () => showInfo(pickInfo)));
  }
  return mesh;
}
function label(text, x, y, z, width = 3.6) {
  const plane = MeshBuilder.CreatePlane("label-" + text.replace(/\W/g, "-"), { width, height: 0.62 }, scene);
  plane.position.set(x, y, z);
  plane.rotation.x = Math.PI / 2;
  const tex = new DynamicTexture("label-texture", { width: 1024, height: 180 }, scene, false);
  tex.hasAlpha = true;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 1024, 180);
  ctx.fillStyle = "#dff8ff";
  ctx.font = "bold 66px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 512, 90, 980);
  tex.update();
  const m = new StandardMaterial("label-mat", scene);
  m.diffuseTexture = tex;
  m.emissiveColor = new Color3(0.5, 0.8, 1);
  m.opacityTexture = tex;
  m.disableLighting = true;
  plane.material = m;
  return plane;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function showInfo(info) {
  const panel = document.getElementById("office-info");
  panel.innerHTML = "<strong>" + escapeHtml(info.name) + "</strong><span>" + escapeHtml(info.description) + "</span>";
  panel.hidden = false;
}
box("campus-plinth", 0, -0.38, 0, 66, 0.55, 58, mats.ground);
box("campus-paved-area", 0, -0.105, 0, 60, 0.12, 52, mats.wall);
box("main-floor", 0, -0.02, 0, 33.5, 0.22, 26, mats.floor);

// Expanded ZORE campus: arrival plaza, lobby, parking and landscaped outdoor space.
// The existing 12 work zones remain in place; these additions extend the playable campus.
const campusPathMat = material("Campus walkways", "#526879");
const campusRoadMat = material("Campus road", "#202d39");
const campusLineMat = material("Parking markings", "#a9c5d2");
const treeMat = material("Campus greenery", "#347c68");
const trunkMat = material("Tree trunks", "#76533a");
const lobbyGlassMat = material("Lobby facade glass", "#3b91b3", true, 0.32);

box("front-arrival-plaza", 0, 0.02, 17.2, 25, 0.16, 8, campusPathMat);
box("front-walkway", 0, 0.025, 13.2, 8, 0.12, 5.2, mats.floor);
box("campus-main-road", 0, -0.015, -22.1, 56, 0.13, 8.4, campusRoadMat);
box("parking-lot", 0, 0.035, -21.6, 36, 0.10, 6.8, campusPathMat);
for (let i = -8; i <= 8; i += 2) {
  box("parking-bay-" + i, i, 0.105, -21.6, 0.055, 0.018, 5.8, campusLineMat);
}
box("parking-back-line", 0, 0.105, -18.7, 36, 0.018, 0.055, campusLineMat);
box("parking-front-line", 0, 0.105, -24.5, 36, 0.018, 0.055, campusLineMat);

// A distinct reception building at the front of the existing office floor.
box("lobby-foundation", 0, 0.24, 18.6, 14, 0.36, 6.2, mats.floor);
box("lobby-left-wing", -6.8, 1.65, 18.6, 0.4, 2.8, 6.2, mats.wall);
box("lobby-right-wing", 6.8, 1.65, 18.6, 0.4, 2.8, 6.2, mats.wall);
box("lobby-back-wall", 0, 1.65, 21.55, 13.2, 2.8, 0.25, mats.wall);
box("lobby-glass-front", 0, 1.55, 15.55, 12.8, 2.5, 0.12, lobbyGlassMat);
box("lobby-roof", 0, 3.12, 18.6, 14.4, 0.22, 6.5, mats.ground);
box("lobby-entry-door-left", -0.72, 1.45, 15.42, 1.15, 2.3, 0.12, mats.glass);
box("lobby-entry-door-right", 0.72, 1.45, 15.42, 1.15, 2.3, 0.12, mats.glass);
box("lobby-sign", 0, 3.38, 15.5, 5.8, 0.42, 0.16, mats.cyan);
label("ZORE AI · MAIN LOBBY", 0, 3.48, 18.2, 7.8);

// Four landscaped garden islands around the expanded building wings.
for (const [index, x, z] of [[0,-27,15],[1,27,15],[2,-27,-13],[3,27,-13]]) {
  box("garden-bed-" + index, x, 0.16, z, 4.2, 0.32, 4.2, treeMat);
  const trunk = MeshBuilder.CreateCylinder("garden-tree-trunk-" + index, {height:1.65,diameter:0.34,tessellation:8}, scene);
  trunk.position.set(x,1.05,z); trunk.material=trunkMat;
  const crown = MeshBuilder.CreateSphere("garden-tree-crown-" + index, {diameter:2.15,segments:8}, scene);
  crown.position.set(x,2.2,z); crown.material=treeMat;
}
label("PARKIR & DROP-OFF", 0, 0.18, -25.7, 7.2);

const departments = [
  ["PROGRAMMING", -11, 8, "Pengembangan aplikasi, sistem, dan otomasi."],
  ["QA & AUTOMATION", -4, 8, "Pengujian kualitas dan pemeriksaan hasil kerja."],
  ["UI / UX DESIGN", 4, 8, "Desain pengalaman pengguna dan design system."],
  ["AI RESEARCH", 11, 8, "Riset model, prompt, dan kemampuan AI."],
  ["CREATIVE STUDIO", -11, 1, "Produksi aset visual dan konsep kreatif."],
  ["VIDEO PRODUCTION", -11, -6, "Produksi video, audio, dan media."],
  ["INNOVATION LAB", 11, 1, "Pengembangan ide dan eksperimen produk."],
  ["DATA & INFRA", 11, -6, "Data, server, integrasi, dan infrastruktur."],
  ["OPERATIONS", -11, -10, "Koordinasi dan pemantauan operasional."],
  ["HR & PEOPLE", -4, -10, "Pengelolaan profil dan kolaborasi karyawan."],
  ["ADMINISTRATION", 4, -10, "Administrasi dan dokumentasi perusahaan."],
  ["MEETING HUB", 11, -10, "Rapat, evaluasi, dan perencanaan tim."],
  ["EXECUTIVE SUITE", -20, 8, "Kantor direktur dan pusat pengambilan keputusan."],
  ["RECEPTION & LOBBY", 20, 8, "Penerimaan tamu dan pusat informasi perusahaan."],
  ["TRAINING CENTER", -20, -7, "Ruang pelatihan, pembelajaran, dan pengembangan karyawan."],
  ["CAFETERIA", 20, -7, "Area istirahat dan interaksi antar-karyawan."],
  ["CONFERENCE HALL", 0, -18, "Aula besar untuk rapat perusahaan dan presentasi."]
];

departments.forEach(([name, x, z, description], index) => {
  const info = { name, description };
  box("floor-" + index, x, 0.12, z, 4.8, 0.22, 3.7, mats.floor, info);
  box("back-" + index, x, 0.92, z + 1.84, 4.8, 1.55, 0.13, mats.wall, info);
  box("left-" + index, x - 2.4, 0.92, z, 0.13, 1.55, 3.7, mats.wall, info);
  box("right-" + index, x + 2.4, 0.92, z, 0.13, 1.55, 3.7, mats.wall, info);
  box("neon-" + index, x, 1.08, z - 1.84, 4.8, 0.07, 0.055, mats.cyan, info);
  label(name, x, 1.82, z + 1.18, 4.1);
  (isMobileOffice ? [0] : [-0.9, 0.9]).forEach((dx, j) => {
    box("desk-" + index + "-" + j, x + dx, 0.66, z - 0.35, 1.15, 0.12, 0.62, mats.desk);
    box("monitor-" + index + "-" + j, x + dx, 1.05, z - 0.08, 0.58, 0.48, 0.10, mats.seat);
    box("screen-" + index + "-" + j, x + dx, 1.06, z - 0.137, 0.46, 0.34, 0.015, mats.screen);
    box("chair-" + index + "-" + j, x + dx, 0.48, z - 0.98, 0.48, 0.48, 0.46, mats.seat);
    // Desks remain in each department; living employee characters are created below.
  });
});


// Living employee system: stylized 3D characters with autonomous movement, moods and conversations.
const wardrobe = ["#2879a9","#8b5bb5","#d17b45","#3c927e","#b34f69","#6579bd","#b29a45","#4d899c","#956a54","#5a9b68","#9a668e","#567caa"];
const skinTones = ["#f1c7a7","#dba889","#b97858","#efc6a4","#c58b6d","#e5b99a"];
const hairTones = ["#29212d","#4a3026","#b8bdc8","#332a25","#7b4b38","#252b3a"];
const lifeMats = {};
function lifeMat(name, hex, emissive=false) {
  if (lifeMats[name]) return lifeMats[name];
  const m = new StandardMaterial("life-"+name, scene);
  m.diffuseColor = Color3.FromHexString(hex);
  m.specularColor = new Color3(0.32,0.32,0.38);
  if (emissive) m.emissiveColor = Color3.FromHexString(hex);
  lifeMats[name]=m; return m;
}
const safeWalkNodes = [
  new Vector3(-6.4,0.12,-5.4), new Vector3(0,0.12,-6.2),
  new Vector3(6.4,0.12,-5.4), new Vector3(7.1,0.12,0),
  new Vector3(6.4,0.12,5.2), new Vector3(0,0.12,6.1),
  new Vector3(-6.4,0.12,5.2), new Vector3(-7.1,0.12,0)
];
function makeEmployeeCharacter(idx, name) {
  const root = new TransformNode("employee-root-"+idx, scene);
  const clothing = lifeMat("clothes-"+idx, wardrobe[idx % wardrobe.length]);
  const skin = lifeMat("skin-"+idx, skinTones[idx % skinTones.length]);
  const hair = lifeMat("hair-"+idx, hairTones[idx % hairTones.length]);
  const dark = lifeMat("face-dark-"+idx, "#30232b");
  const white = lifeMat("eye-white-"+idx, "#fff4e9");
  const iris = lifeMat("iris-"+idx, ["#493d38","#304f68","#4b6542","#65415d"][idx%4]);
  const trouser = lifeMat("trousers-"+idx, idx%2?"#26364a":"#344052");
  const accent = lifeMat("accent-"+idx, ["#43d7e8","#e5b65c","#d98ba9","#80c7a0"][idx%4]);
  const accessories=[];
  const attach=(mesh)=>{mesh.parent=root;accessories.push(mesh);return mesh;};
  const body = MeshBuilder.CreateCapsule("employee-body-"+idx,{height:0.9,radius:0.29,tessellation:20,subdivisions:8},scene);
  body.parent=root; body.position.y=0.83; body.scaling.set(1.0,1.0,0.78); body.material=clothing;
  const neck=MeshBuilder.CreateCylinder("employee-neck-"+idx,{height:0.16,diameter:0.18,tessellation:16},scene);
  neck.parent=root; neck.position.y=1.28; neck.material=skin;
  const head=MeshBuilder.CreateSphere("employee-head-"+idx,{diameter:0.68,segments:24},scene);
  head.parent=root; head.position.set(0,1.62,0); head.scaling.set(0.92,1.02,0.88); head.material=skin;
  const hairCap=MeshBuilder.CreateSphere("employee-hair-"+idx,{diameter:0.72,segments:20},scene);
  hairCap.parent=root; hairCap.position.set(0,1.87,0.045); hairCap.scaling.set(1.0,0.52,0.94); hairCap.material=hair;
  // Twelve distinct hair silhouettes: fringe, side part, curls, bun, bob, and short cuts.
  const hairStyle=idx%6;
  if(hairStyle===0){
    const fringe=attach(MeshBuilder.CreateSphere("hair-fringe-"+idx,{diameter:0.43,segments:16},scene));
    fringe.position.set(-0.13,1.79,-0.22);fringe.scaling.set(1.15,0.35,0.38);fringe.material=hair;
  }else if(hairStyle===1){
    const side=attach(MeshBuilder.CreateSphere("hair-side-"+idx,{diameter:0.3,segments:14},scene));
    side.position.set(0.28,1.65,0.02);side.scaling.set(0.52,1.05,0.8);side.material=hair;
  }else if(hairStyle===2){
    for(let n=0;n<3;n++){const curl=attach(MeshBuilder.CreateSphere("hair-curl-"+idx+"-"+n,{diameter:0.22,segments:12},scene));curl.position.set(-0.2+n*0.2,1.91,-0.18);curl.material=hair;}
  }else if(hairStyle===3){
    const bun=attach(MeshBuilder.CreateSphere("hair-bun-"+idx,{diameter:0.3,segments:16},scene));
    bun.position.set(0,2.02,0.27);bun.material=hair;
  }else if(hairStyle===4){
    const bob=attach(MeshBuilder.CreateSphere("hair-bob-"+idx,{diameter:0.76,segments:18},scene));
    bob.position.set(0,1.63,0.05);bob.scaling.set(1.04,0.72,0.94);bob.material=hair;
  }else{
    const crest=attach(MeshBuilder.CreateBox("hair-crest-"+idx,{width:0.48,height:0.16,depth:0.32},scene));
    crest.position.set(0,1.99,0.04);crest.rotation.z=0.12;crest.material=hair;
  }
  const eyes=[], brows=[], pupils=[];
  for(const side of [-1,1]){
    const eye=MeshBuilder.CreateSphere("employee-eye-"+idx+"-"+side,{diameter:0.105,segments:12},scene);
    eye.parent=root;eye.position.set(side*0.145,1.66,-0.285);eye.scaling.set(1,1.18,0.48);eye.material=white;eyes.push(eye);
    const pupil=MeshBuilder.CreateSphere("employee-pupil-"+idx+"-"+side,{diameter:0.052,segments:10},scene);
    pupil.parent=root;pupil.position.set(side*0.145,1.655,-0.315);pupil.material=iris;pupils.push(pupil);
    const brow=MeshBuilder.CreateCapsule("employee-brow-"+idx+"-"+side,{height:0.17,radius:0.022},scene);
    brow.parent=root;brow.position.set(side*0.145,1.77,-0.29);brow.rotation.z=side*0.12;brow.material=hair;brows.push(brow);
  }
  const mouth=MeshBuilder.CreateSphere("employee-mouth-"+idx,{diameter:0.11,segments:12},scene);
  mouth.parent=root;mouth.position.set(0,1.49,-0.302);mouth.scaling.set(1.35,0.25,0.35);mouth.material=dark;
  // Tailored outfit layers, collar, badge and footwear details.
  const collar=attach(MeshBuilder.CreateBox("shirt-collar-"+idx,{width:0.34,height:0.12,depth:0.12},scene));
  collar.position.set(0,1.24,-0.25);collar.material=white;
  const badge=attach(MeshBuilder.CreateBox("employee-badge-"+idx,{width:0.16,height:0.19,depth:0.035},scene));
  badge.position.set(idx%2?0.18:-0.18,0.99,-0.255);badge.material=accent;
  const seam=attach(MeshBuilder.CreateBox("jacket-seam-"+idx,{width:0.035,height:0.55,depth:0.025},scene));
  seam.position.set(0,0.88,-0.254);seam.material=accent;
  if(idx%3===0){
    const tie=attach(MeshBuilder.CreateCylinder("employee-tie-"+idx,{height:0.42,diameterTop:0.045,diameterBottom:0.15,tessellation:4},scene));
    tie.position.set(0,0.98,-0.285);tie.rotation.x=Math.PI/2;tie.material=accent;
  }else if(idx%3===1){
    const scarf=attach(MeshBuilder.CreateBox("employee-scarf-"+idx,{width:0.38,height:0.13,depth:0.09},scene));
    scarf.position.set(0,1.2,-0.29);scarf.material=accent;
  }else{
    const pocket=attach(MeshBuilder.CreateBox("employee-pocket-"+idx,{width:0.17,height:0.2,depth:0.035},scene));
    pocket.position.set(-0.17,0.88,-0.27);pocket.material=accent;
  }
  if(idx%4===0){
    for(const side of [-1,1]){
      const lens=attach(MeshBuilder.CreateTorus("employee-glasses-"+idx+"-"+side,{diameter:0.19,thickness:0.025,tessellation:20},scene));
      lens.position.set(side*0.145,1.66,-0.325);lens.material=accent;
    }
    const bridge=attach(MeshBuilder.CreateBox("glasses-bridge-"+idx,{width:0.12,height:0.025,depth:0.025},scene));
    bridge.position.set(0,1.66,-0.325);bridge.material=accent;
  }else if(idx%4===1){
    const band=attach(MeshBuilder.CreateTorus("headset-band-"+idx,{diameter:0.72,thickness:0.045,arc:0.5,tessellation:24},scene));
    band.position.set(0,1.85,0.03);band.rotation.z=Math.PI;band.material=accent;
    for(const side of [-1,1]){const cup=attach(MeshBuilder.CreateCylinder("headset-cup-"+idx+"-"+side,{height:0.13,diameter:0.18},scene));cup.position.set(side*0.34,1.67,0.02);cup.rotation.z=Math.PI/2;cup.material=accent;}
  }
  if(idx%5===2){
    const hat=attach(MeshBuilder.CreateCylinder("employee-cap-"+idx,{height:0.14,diameterTop:0.5,diameterBottom:0.64,tessellation:20},scene));
    hat.position.set(0,2.02,0.02);hat.material=accent;
    const brim=attach(MeshBuilder.CreateBox("employee-cap-brim-"+idx,{width:0.55,height:0.045,depth:0.26},scene));
    brim.position.set(0,1.98,-0.24);brim.material=hair;
  }
  const arms=[],legs=[];
  for(const side of [-1,1]){
    const arm=MeshBuilder.CreateCapsule("employee-arm-"+idx+"-"+side,{height:0.58,radius:0.105,tessellation:16},scene);
    arm.parent=root;arm.position.set(side*0.34,0.91,-0.005);arm.rotation.z=side*0.24;arm.material=clothing;arms.push(arm);
    const cuff=attach(MeshBuilder.CreateCylinder("employee-cuff-"+idx+"-"+side,{height:0.12,diameter:0.22},scene));
    cuff.position.set(side*0.43,0.66,-0.005);cuff.rotation.z=Math.PI/2;cuff.material=accent;
    const hand=MeshBuilder.CreateSphere("employee-hand-"+idx+"-"+side,{diameter:0.17,segments:12},scene);
    hand.parent=root;hand.position.set(side*0.43,0.61,-0.01);hand.material=skin;
    const leg=MeshBuilder.CreateCapsule("employee-leg-"+idx+"-"+side,{height:0.48,radius:0.105,tessellation:16},scene);
    leg.parent=root;leg.position.set(side*0.15,0.29,0.015);leg.material=trouser;legs.push(leg);
    const shoe=MeshBuilder.CreateBox("employee-shoe-"+idx+"-"+side,{width:0.22,height:0.12,depth:0.34},scene);
    shoe.parent=root;shoe.position.set(side*0.15,0.07,-0.075);shoe.material=dark;
    const sole=attach(MeshBuilder.CreateBox("employee-sole-"+idx+"-"+side,{width:0.23,height:0.035,depth:0.35},scene));
    sole.position.set(side*0.15,0.015,-0.075);sole.material=accent;
  }
  const spawn=departments[idx % departments.length];
  root.position.set(spawn[1],0.12,spawn[2]-2.65);
  // Capture all procedural avatar meshes before creating the independent speech bubble.
  const proceduralParts=root.getChildMeshes(false);
  const bubbleTexture=new DynamicTexture("employee-bubble-texture-"+idx,{width:640,height:180},scene,false);
  bubbleTexture.hasAlpha=true;
  const bubbleMat=new StandardMaterial("employee-bubble-material-"+idx,scene);
  bubbleMat.diffuseTexture=bubbleTexture;bubbleMat.opacityTexture=bubbleTexture;
  bubbleMat.emissiveColor=new Color3(1,1,1);bubbleMat.disableLighting=true;bubbleMat.backFaceCulling=false;
  const bubble=MeshBuilder.CreatePlane("employee-speech-bubble-"+idx,{width:2.9,height:0.82},scene);
  bubble.parent=root;bubble.position.set(0,2.65,0);bubble.billboardMode=Mesh.BILLBOARDMODE_ALL;
  bubble.material=bubbleMat;bubble.isPickable=false;bubble.setEnabled(false);
  const stickerTexture=new DynamicTexture("employee-sticker-texture-"+idx,{width:256,height:160},scene,false);
  stickerTexture.hasAlpha=true;
  const stickerMaterial=new StandardMaterial("employee-sticker-material-"+idx,scene);
  stickerMaterial.diffuseTexture=stickerTexture;stickerMaterial.opacityTexture=stickerTexture;
  stickerMaterial.emissiveColor=new Color3(1,1,1);stickerMaterial.disableLighting=true;stickerMaterial.backFaceCulling=false;
  const sticker=MeshBuilder.CreatePlane("employee-expression-sticker-"+idx,{width:0.92,height:0.58},scene);
  sticker.parent=root;sticker.position.set(0,3.35,0);sticker.billboardMode=Mesh.BILLBOARDMODE_ALL;
  sticker.material=stickerMaterial;sticker.isPickable=false;sticker.setEnabled(false);
  const actor={index:idx,employeeIdx:idx,name:name||("Karyawan "+(idx+1)),root,body,neck,head,hairCap,mouth,eyes,pupils,brows,arms,legs,accessories,proceduralParts,bubble,bubbleTexture,sticker,stickerTexture,
    phase:idx*0.83,status:"available",taskTitle:"",emotion:"senang",moodSince:performance.now(),activity:"idle",
    profile:getEmployee("office-employee-"+idx),personality:getEmployeePersonality("office-employee-"+idx),
    target:null,walkNode:(idx*2)%safeWalkNodes.length,conversation:null,conversationUntil:0,nextAutonomyAt:performance.now()+1500+idx*620,
    stickerUntil:0,speed:1.05+((idx%3)*0.08),baseX:root.position.x,baseZ:root.position.z};
  body.metadata={employeeActor:actor};body.isPickable=true;body.actionManager=new ActionManager(scene);
  body.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger,()=>showEmployee(actor)));
  head.metadata={employeeActor:actor};head.isPickable=true;head.actionManager=new ActionManager(scene);
  head.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger,()=>showEmployee(actor)));
  avatarActors.push(actor);
  return actor;
}
for(let i=0;i<12;i++) makeEmployeeCharacter(i,"Karyawan "+(i+1));

// Load authored GLB characters and report asset/rig/animation health per employee.
function resolveGlbAnimation(groups, action) {
  const patterns = {
    Idle: /idle|stand|breath|rest/i,
    Walk: /walk|run|locomotion|move/i,
    Talk: /talk|speak|conversation|gesture/i
  };
  const pattern = patterns[action] || patterns.Idle;
  return groups.find(group => pattern.test(group.name)) || (action === "Idle" ? groups[0] : null);
}
const EMPLOYEE_VISUAL_ACCENTS = [
  { color:"#36c5d8", kind:"headset" }, { color:"#d9a441", kind:"glasses" },
  { color:"#a77be8", kind:"beret" }, { color:"#55b88b", kind:"tie" },
  { color:"#e17b69", kind:"headset" }, { color:"#6d9ee8", kind:"glasses" },
  { color:"#d6b65b", kind:"beret" }, { color:"#4db6ac", kind:"tie" },
  { color:"#d887b5", kind:"headset" }, { color:"#83a7d8", kind:"glasses" },
  { color:"#c78b54", kind:"beret" }, { color:"#72bd79", kind:"tie" }
];

function addEmployeeVisualAccent(actor,index,meshes,modelRoot){
  modelRoot.computeWorldMatrix(true);
  const inverse=modelRoot.getWorldMatrix().clone().invert();
  const points=[];
  for(const mesh of meshes){
    const vectors=mesh.getBoundingInfo?.().boundingBox?.vectorsWorld||[];
    for(const point of vectors)points.push(Vector3.TransformCoordinates(point,inverse));
  }
  if(points.length<8)return;
  const min=new Vector3(Math.min(...points.map(p=>p.x)),Math.min(...points.map(p=>p.y)),Math.min(...points.map(p=>p.z)));
  const max=new Vector3(Math.max(...points.map(p=>p.x)),Math.max(...points.map(p=>p.y)),Math.max(...points.map(p=>p.z)));
  const height=max.y-min.y,width=max.x-min.x,depth=max.z-min.z;
  if(!Number.isFinite(height)||height<=0.2||width<=0||depth<=0)return;
  const centerX=(min.x+max.x)/2;
  const accent=EMPLOYEE_VISUAL_ACCENTS[index%EMPLOYEE_VISUAL_ACCENTS.length];
  const material=lifeMat("glb-accent-"+index,accent.color,true);
  const make=mesh=>{mesh.parent=modelRoot;mesh.material=material;mesh.isPickable=false;return mesh;};
  const chestY=min.y+height*0.57,frontZ=min.z-depth*0.025;
  const badge=make(MeshBuilder.CreateBox("glb-role-badge-"+index,{
    width:Math.max(0.07,width*0.10),height:height*0.075,depth:Math.max(0.025,depth*0.025)
  },scene));
  badge.position.set(centerX-width*0.18,chestY,frontZ);
  if(accent.kind==="headset"){
    const earSize=Math.max(0.055,width*0.055);
    for(const side of [-1,1]){
      const ear=make(MeshBuilder.CreateSphere("glb-headset-"+index+"-"+side,{diameter:earSize*2,segments:12},scene));
      ear.position.set(centerX+side*width*0.34,min.y+height*0.82,(min.z+max.z)/2);
    }
  }else if(accent.kind==="glasses"){
    const y=min.y+height*0.82;
    for(const side of [-1,1]){
      const lens=make(MeshBuilder.CreateTorus("glb-glasses-"+index+"-"+side,{
        diameter:Math.max(0.08,width*0.17),thickness:Math.max(0.012,width*0.012),tessellation:16
      },scene));
      lens.position.set(centerX+side*width*0.105,y,frontZ-depth*0.02);
    }
  }else if(accent.kind==="beret"){
    const hat=make(MeshBuilder.CreateSphere("glb-beret-"+index,{diameter:Math.max(0.13,width*0.42),segments:16},scene));
    hat.scaling.set(1.15,0.30,0.9);
    hat.position.set(centerX,min.y+height*0.985,(min.z+max.z)/2);
  }else{
    const tie=make(MeshBuilder.CreateBox("glb-tie-"+index,{
      width:Math.max(0.035,width*0.055),height:height*0.19,depth:Math.max(0.025,depth*0.03)
    },scene));
    tie.position.set(centerX,chestY-height*0.08,frontZ-depth*0.03);
  }
  actor.visualAccent=accent.kind;
}

async function loadBlenderEmployeeModels(){
  // Android uses the existing lightweight procedural 3D characters. Loading twelve
  // skinned GLB models on mobile can exhaust GPU memory and freeze WebGL during orbit.
  if (isMobileOffice) {
    const status = document.getElementById("office-live-status");
    if (status) status.textContent = "12 karakter 3D aktif · mode Android ringan";
    window.zoreEmployeeAssetReport = avatarActors.map((actor, index) => ({
      employee: index + 1, status: "procedural-mobile-3d", meshes: actor.proceduralParts?.length || 0
    }));
    return;
  }
  // Desktop retains authored Blender GLB models, with two imports at a time.
  const results=new Array(avatarActors.length);
  let nextModelIndex=0;
  const loadNextModel=async()=>{
    while(nextModelIndex<avatarActors.length){
      const index=nextModelIndex++;
      const actor=avatarActors[index];
      results[index]=await (async()=>{
    const file="employee-"+String(index+1).padStart(2,"0")+".glb";
    const imported=await SceneLoader.ImportMeshAsync("", "/models/employees/", file, scene);
    const importedMeshes=imported.meshes.filter(mesh=>mesh!==imported.meshes[0] || mesh.name!=="__root__");
    const modelRoot=new TransformNode("blender-model-root-"+index,scene);
    const importRoot=imported.meshes.find(mesh=>mesh.name==="__root__")||imported.meshes[0];
    if(importRoot)importRoot.parent=modelRoot;
    modelRoot.parent=actor.root;
    modelRoot.position.set(0,0,0);
    // Align GLB local +Z forward with the office movement solver local -Z convention.
    modelRoot.rotation.y=Math.PI;
    actor.glbForwardCorrection="180deg";
    const renderableMeshes=importedMeshes.filter(mesh=>mesh.getTotalVertices?.()>0);
    if(!renderableMeshes.length) throw new Error(file+" berhasil dibaca tetapi tidak memiliki mesh render.");
    // GLB is the single source of truth for the complete head/face. Disable every
     // procedural fallback face layer so eyes, pupils, hair and neck cannot overlap it.
     for(const part of actor.proceduralParts||[]) {
      if(part)part.setEnabled(false);
    }
    actor.modelRoot=modelRoot;
    addEmployeeVisualAccent(actor,index,renderableMeshes,modelRoot);
    actor.glbAnimations=imported.animationGroups||[];
    actor.glbSkeletons=imported.skeletons||[];
    actor.glbAsset=file;
    actor.glbHealth={meshes:renderableMeshes.length,skeletons:actor.glbSkeletons.length,animations:actor.glbAnimations.length};
    actor.activeGlbAnimation=null;
    const idle=resolveGlbAnimation(actor.glbAnimations,"Idle");
    if(idle){idle.loopAnimation=true;idle.start(true);actor.activeGlbAnimation=idle.name;}
    return {file,meshes:renderableMeshes.length,skeletons:actor.glbSkeletons.length,animations:actor.glbAnimations.map(group=>group.name)};
      })().then(value=>({status:"fulfilled",value}),reason=>({status:"rejected",reason}));
    }
  };
  await Promise.all(Array.from({length:Math.min(2,avatarActors.length)},()=>loadNextModel()));
  const loaded=results.filter(result=>result.status==="fulfilled").length;
  const failed=results.filter(result=>result.status==="rejected");
  const animationCount=results.filter(result=>result.status==="fulfilled").reduce((sum,result)=>sum+result.value.animations.length,0);
  const status=document.getElementById("office-live-status");
  if(status)status.textContent=loaded+"/12 model GLB aktif · "+animationCount+" klip animasi"+(failed.length?" · "+failed.length+" fallback":"");
  if(failed.length)console.warn("Model GLB gagal dimuat; fallback prosedural dipertahankan.",failed.map((result,index)=>({employee:result.reason?.message||String(result.reason),index})));
  window.zoreEmployeeAssetReport=results.map((result,index)=>result.status==="fulfilled"
    ? {employee:index+1,status:"loaded",...result.value}
    : {employee:index+1,status:"fallback",error:result.reason?.message||String(result.reason)});
}
function setActorGlbAnimation(actor,action){
  if(!actor.glbAnimations?.length)return;
  const selected=resolveGlbAnimation(actor.glbAnimations,action);
  if(!selected||actor.activeGlbAnimation===selected.name)return;
  actor.glbAnimations.forEach(group=>{if(group!==selected)group.stop();});
  selected.loopAnimation=true;
  selected.start(true);
  actor.activeGlbAnimation=selected.name;
}
loadBlenderEmployeeModels().catch(error=>{
  const status=document.getElementById("office-live-status");
  if(status)status.textContent="Model GLB gagal dimuat · karakter cadangan aktif";
  console.error("Gagal memuat model karakter Blender.",error);
});

// Restore each employee's last position for this signed-in owner on this device.
let restoredPositionOwner=null;
let lastPositionSaveAt=0;
function officePositionStorageKey(ownerId){return "zore-office-positions:"+ownerId;}
function restoreOfficePositions(ownerId){
  if(!ownerId||restoredPositionOwner===ownerId)return;
  restoredPositionOwner=ownerId;
  try{
    const raw=localStorage.getItem(officePositionStorageKey(ownerId));
    if(!raw)return;
    const saved=JSON.parse(raw);
    for(const actor of avatarActors){
      const point=saved?.[actor.employeeIdx];
      if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.z))continue;
      actor.root.position.set(
        Math.max(-15,Math.min(15,point.x)),
        0.12,
        Math.max(-12,Math.min(12,point.z))
      );
      if(Number.isFinite(point.rotationY))actor.root.rotation.y=point.rotationY;
      if(Number.isInteger(point.walkNode))actor.walkNode=((point.walkNode%safeWalkNodes.length)+safeWalkNodes.length)%safeWalkNodes.length;
      actor.target=null;
      actor.activity="idle";
    }
  }catch(error){console.warn("Posisi kantor sebelumnya tidak dapat dipulihkan.",error);}
}
function saveOfficePositions(force=false){
  const ownerId=officePositionOwner;
  if(!ownerId)return;
  const now=performance.now();
  if(!force&&now-lastPositionSaveAt<2000)return;
  lastPositionSaveAt=now;
  try{
    const snapshot={};
    for(const actor of avatarActors){
      snapshot[actor.employeeIdx]={
        x:Number(actor.root.position.x.toFixed(3)),
        z:Number(actor.root.position.z.toFixed(3)),
        rotationY:Number(actor.root.rotation.y.toFixed(3)),
        walkNode:actor.walkNode
      };
    }
    localStorage.setItem(officePositionStorageKey(ownerId),JSON.stringify(snapshot));
  }catch(error){console.warn("Posisi kantor tidak dapat disimpan di perangkat ini.",error);}
}
let officePositionOwner=null;

function setSpeechBubble(actor,message,visible=true){
  if(!actor?.bubble||!actor?.bubbleTexture)return;
  const texture=actor.bubbleTexture;
  const ctx=texture.getContext();
  ctx.clearRect(0,0,640,180);
  if(visible){
    ctx.fillStyle="rgba(5,20,32,0.94)";
    ctx.strokeStyle="#58dfff";
    ctx.lineWidth=6;
    ctx.beginPath();
    ctx.roundRect(8,8,624,164,28);
    ctx.fill();ctx.stroke();
    ctx.fillStyle="#f2fbff";
    ctx.font="bold 31px Arial";
    ctx.textAlign="center";
    ctx.textBaseline="middle";
    const words=String(message||"").split(/\s+/);
    const rows=[];let line="";
    for(const word of words){
      const next=line?line+" "+word:word;
      if(ctx.measureText(next).width>560&&line){rows.push(line);line=word;}else line=next;
    }
    if(line)rows.push(line);
    const shown=rows.slice(0,3);
    shown.forEach((row,index)=>ctx.fillText(row,320,90-(shown.length-1)*19+index*38,570));
  }
  texture.update();
  actor.bubble.setEnabled(!!visible);
}

const MOOD_PRESENTATION = {
  senang:{brow:0.02,mouth:0.34,head:0.015,gesture:0.08},
  ramah:{brow:-0.04,mouth:0.38,head:0.025,gesture:0.12},
  fokus:{brow:0.14,mouth:0.12,head:-0.025,gesture:0.02},
  serius:{brow:0.22,mouth:0.10,head:-0.035,gesture:0.01},
  frustrasi:{brow:0.34,mouth:0.08,head:-0.04,gesture:0.03},
  prihatin:{brow:-0.24,mouth:0.12,head:-0.08,gesture:0.02},
  sedih:{brow:-0.30,mouth:0.10,head:-0.10,gesture:0.00},
  kecewa:{brow:-0.22,mouth:0.08,head:-0.06,gesture:0.00},
  bingung:{brow:-0.20,mouth:0.18,head:0.12,gesture:0.08},
  penasaran:{brow:-0.18,mouth:0.22,head:0.10,gesture:0.10},
  antusias:{brow:-0.08,mouth:0.48,head:0.06,gesture:0.42},
  bangga:{brow:0.00,mouth:0.40,head:0.02,gesture:0.24},
  lelah:{brow:-0.12,mouth:0.08,head:-0.12,gesture:0.00}
};
const EMOTION_STICKERS={
  senang:"😊",ramah:"🤗",fokus:"🧐",serius:"💼",frustrasi:"😤",prihatin:"🥺",
  sedih:"😢",kecewa:"😕",bingung:"🤔",penasaran:"✨",antusias:"🤩",bangga:"🏆",lelah:"😴"
};
function setActorSticker(actor,emotion){
  if(!actor?.stickerTexture||!actor?.sticker)return;
  const ctx=actor.stickerTexture.getContext();
  ctx.clearRect(0,0,256,160);
  ctx.fillStyle="rgba(255,255,255,0.96)";
  ctx.strokeStyle="#42c8ed";ctx.lineWidth=8;
  ctx.beginPath();ctx.roundRect(9,9,238,142,42);ctx.fill();ctx.stroke();
  ctx.font="104px Arial";ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.fillText(EMOTION_STICKERS[emotion]||"😊",128,79);
  actor.stickerTexture.update();
  actor.sticker.setEnabled(true);
  actor.stickerUntil=performance.now()+2600;
}
function setActorEmotion(actor,emotion){
  if(!actor)return;
  const next=MOOD_PRESENTATION[emotion]?emotion:"senang";
  const changed=actor.emotion!==next;
  actor.emotion=next;
  actor.moodSince=performance.now();
  if(changed)setActorSticker(actor,next);
}
function showEmployee(actor){
  if(!officeInfoPanel)return;
  officeInfoPanel.hidden=false;
  officeInfoPanel.querySelector("strong").textContent=actor.name+" · "+actor.emotion;
  officeInfoPanel.querySelector("span").textContent=(statusText[actor.status]||"Siap bekerja")+" · "+actor.activity+" · "+(actor.taskTitle||"Tidak ada tugas aktif");
  window.selectedOfficeActor=actor;
  const actions=document.getElementById("office-employee-actions");
  if(actions) actions.hidden=false;
}
// Controlled gameplay bridge: lets the simulator move existing avatars and camera.
window.__zoreOfficeGame = {
  getEmployees() {
    return avatarActors.map(actor => ({
      idx: actor.employeeIdx, name: actor.name, status: actor.status,
      taskTitle: actor.taskTitle || "", activity: actor.activity || "idle",
      position: { x: actor.root.position.x, z: actor.root.position.z }
    }));
  },
  getDepartments() {
    return departments.map(([name, x, z, description], index) => ({ index, name, x, z, description }));
  },
  focusEmployee(idx) {
    const actor = avatarActors.find(item => item.employeeIdx === Number(idx));
    if (!actor) return false;
    camera.setTarget(actor.root.position.clone());
    camera.radius = Math.max(camera.lowerRadiusLimit || 19, 23);
    showEmployee(actor);
    return true;
  },
  sendEmployeeToDepartment(idx, departmentIndex) {
    const actor = avatarActors.find(item => item.employeeIdx === Number(idx));
    const department = departments[Number(departmentIndex)];
    if (!actor || !department || actor.employeeIdx === 4) return false;
    if (actor.conversation) endConversation();
    actor.target = new Vector3(department[1] + (actor.employeeIdx % 2 ? 0.8 : -0.8), 0.12, department[2] - 0.55);
    actor.activity = "walking to " + department[0].toLowerCase();
    actor.nextAutonomyAt = performance.now() + 9000;
    setActorEmotion(actor, "antusias");
    camera.setTarget(actor.root.position.clone());
    camera.radius = Math.max(camera.lowerRadiusLimit || 19, 24);
    return true;
  },
  focusDepartment(departmentIndex) {
    const department = departments[Number(departmentIndex)];
    if (!department) return false;
    camera.setTarget(new Vector3(department[1], 0.6, department[2]));
    camera.radius = Math.max(camera.lowerRadiusLimit || 19, 29);
    return true;
  },
  resetCamera() {
    camera.setTarget(new Vector3(0, 0, 1));
    camera.alpha = -Math.PI / 4;
    camera.beta = 1.08;
    camera.radius = 42;
    return true;
  }
};
window.dispatchEvent(new CustomEvent("zore-office-game-api-ready"));

function chooseWalkTarget(actor){
  let next=(actor.walkNode+(Math.random()<0.5?1:safeWalkNodes.length-1))%safeWalkNodes.length;
  actor.walkNode=next; actor.target=safeWalkNodes[next].clone();
  actor.nextAutonomyAt=performance.now()+5200+Math.random()*7200;
  actor.activity="walking";
}
const socialLines=[
  ["Aku menemukan ide baru untuk proyek ini.","Ceritakan. Kita uji apakah bisa dibuat lebih sederhana."],
  ["Bagian coding-ku sudah jalan, tapi tampilannya masih kaku.","Aku bisa bantu cari pendekatan visual yang lebih menarik."],
  ["Bagaimana kalau kita pecah tugas ini menjadi beberapa tahap?","Setuju. Itu akan memudahkan pemeriksaan setiap hasil."],
  ["Aku melihat ada detail kecil yang belum konsisten.","Bagus kamu menyadarinya. Mari kita rapikan sebelum lanjut."],
  ["Menurutmu konsep warna ini sudah cocok?","Coba bandingkan dua versi, lalu pilih yang paling mudah dibaca."],
  ["Storyboard ini butuh adegan pembuka yang lebih kuat.","Kita mulai dengan konflik visual agar penonton langsung tertarik."],
  ["Aku punya referensi baru untuk desain karakter.","Menarik! Pastikan bentuknya tetap sesuai kebutuhan proyek."],
  ["Hasil pengujian menemukan satu masalah.","Catat langkah untuk mengulanginya, lalu kita perbaiki sumbernya."],
  ["Bagaimana cara membuat animasinya terasa lebih alami?","Perhatikan timing, jeda, dan perpindahan geraknya."],
  ["Aku ingin mencoba solusi yang lebih ringan untuk ponsel.","Ide bagus. Performa tetap penting untuk pengguna mobile."],
  ["Ada dua opsi untuk menyelesaikan tugas ini.","Tunjukkan kelebihan dan risikonya, lalu kita pilih bersama."],
  ["Aku sudah merapikan struktur file sumber.","Terima kasih. Nama file yang jelas akan membantu tim berikutnya."],
  ["Sepertinya ide awal kita masih bisa dikembangkan.","Jangan takut bereksperimen, selama tujuan tugas tetap terjaga."],
  ["Bisa bantu periksa hasil kerjaku?","Tentu. Aku akan cek fungsi, kerapian, dan konsistensinya."],
  ["Kita belum mendapat hasil yang sesuai harapan.","Tidak apa-apa. Kita pelajari penyebabnya dan coba pendekatan lain."],
  ["Apa prioritas kita setelah ini?","Selesaikan bagian terpenting dulu, lalu lakukan pemeriksaan akhir."]
];
let nextSocialAt=performance.now()+6500;
let activePair=null;
let pendingPair=null;
function beginConversation(a,b){
  if(a.conversation||b.conversation||pendingPair)return;
  setActorEmotion(a,"penasaran"); setActorEmotion(b,"ramah");
  a.activity="walking to colleague"; b.activity="walking to colleague";
  a.target=b.root.position.add(new Vector3(-0.72,0,0));
  b.target=a.root.position.add(new Vector3(0.72,0,0));
  let lineIndex=Math.floor(Math.random()*socialLines.length);
  if(socialLines.length>1&&lineIndex===lastSocialLine)lineIndex=(lineIndex+1+Math.floor(Math.random()*(socialLines.length-1)))%socialLines.length;
  lastSocialLine=lineIndex;
  pendingPair={a,b,lines:socialLines[lineIndex]};
}
function endConversation(){
  if(!activePair)return;
  const {a,b,lines}=activePair;
  const feed=document.getElementById("office-social-feed");
  if(feed) feed.textContent=b.name+": "+lines[1];
  setSpeechBubble(a,"",false);setSpeechBubble(b,"",false);
  a.conversation=null;b.conversation=null;setActorEmotion(a,"senang");setActorEmotion(b,"senang");
  a.activity="idle";b.activity="idle";a.target=null;b.target=null;
  activePair=null;nextSocialAt=performance.now()+8500;
}
function updateLivingEmployees(dt,now){
  if(!activePair && !pendingPair && now>nextSocialAt && avatarActors.length>1){
    const a=avatarActors[Math.floor(Math.random()*avatarActors.length)];
    const b=avatarActors.filter(item=>item!==a&&!item.conversation).sort((x,y)=>Vector3.Distance(a.root.position,x.root.position)-Vector3.Distance(a.root.position,y.root.position))[0];
    if(b)beginConversation(a,b);
  }
  if(pendingPair){
    const {a,b,lines}=pendingPair;
    const distance=Vector3.Distance(a.root.position,b.root.position);
    if(distance<1.55){
      a.conversation=b;b.conversation=a;
      a.activity="talking";b.activity="listening";
      setSpeechBubble(a,lines[0],true);
      setSpeechBubble(b,lines[1],true);
      activePair={a,b,started:now,lines};
      pendingPair=null;
      const feed=document.getElementById("office-social-feed");
      if(feed) feed.textContent=a.name+": "+lines[0];
    }else{
      a.target=b.root.position.add(new Vector3(-0.62,0,0));
      b.target=a.root.position.add(new Vector3(0.62,0,0));
    }
  }
  if(activePair && now-activePair.started>9000) endConversation();
  for(const actor of avatarActors){
    const moving=!!actor.target && !actor.conversation;
    if(actor.glbAnimations?.length)setActorGlbAnimation(actor,actor.conversation?"Talk":moving?"Walk":"Idle");
    if(moving){
      const dx=actor.target.x-actor.root.position.x,dz=actor.target.z-actor.root.position.z;
      const distance=Math.hypot(dx,dz);
      if(distance<0.16){actor.target=null;actor.activity="idle";setActorEmotion(actor,actor.status==="in_progress"?"fokus":"senang");}
      else{
        actor.root.position.x+=(dx/distance)*actor.speed*dt;
        actor.root.position.z+=(dz/distance)*actor.speed*dt;
        actor.root.rotation.y=Math.atan2(-dx,-dz);
        const swing=Math.sin(now*0.009+actor.phase)*0.48;
        actor.legs[0].rotation.x=swing;actor.legs[1].rotation.x=-swing;
        actor.arms[0].rotation.x=-swing*0.65;actor.arms[1].rotation.x=swing*0.65;
      }
    } else {
      actor.root.position.y=0.12+Math.sin(now*0.002+actor.phase)*0.018;
      actor.legs.forEach(leg=>leg.rotation.x*=0.82);
      actor.arms.forEach(arm=>arm.rotation.x*=0.82);
    }
    if(actor.conversation){
      actor.root.rotation.y=Math.atan2(-(actor.conversation.root.position.x-actor.root.position.x),-(actor.conversation.root.position.z-actor.root.position.z));
      actor.mouth.scaling.y=0.22+Math.abs(Math.sin(now*0.012+actor.phase))*0.55;
      actor.arms[0].rotation.x=Math.sin(now*0.006+actor.phase)*0.32;
    }else actor.mouth.scaling.y=actor.activity==="working"?0.12:0.25;
    actor.head.rotation.y=Math.sin(now*0.0015+actor.phase)*0.055;
    const mood=MOOD_PRESENTATION[actor.emotion]||MOOD_PRESENTATION.senang;
    const moodPulse=actor.emotion==="antusias"||actor.emotion==="bangga" ? Math.sin(now*0.006+actor.phase) : 0;
    actor.brows.forEach((brow,i)=>{brow.rotation.z=(i===0?1:-1)*(mood.brow+moodPulse*0.035);});
    actor.mouth.scaling.y=actor.conversation ? 0.22+Math.abs(Math.sin(now*0.012+actor.phase))*0.55 : mood.mouth;
    actor.head.rotation.x=mood.head+Math.sin(now*0.0018+actor.phase)*0.018;
    actor.eyes.forEach((eye,i)=>{const blink=Math.sin(now*0.003+actor.phase+i*2.7)>0.985?0.12:1;eye.scaling.y=blink;});
    if(!actor.target&&!actor.conversation){
      const idleGesture=Math.sin(now*0.0025+actor.phase)*mood.gesture;
      actor.arms[0].rotation.z=-0.24+idleGesture;
      actor.arms[1].rotation.z=0.24-idleGesture;
      if(now>actor.nextAutonomyAt) chooseWalkTarget(actor);
    }
  }
}

box("command-base", 0, 0.22, -0.5, 8, 0.38, 7.2, mats.ground, {
  name: "COMMAND CENTER", description: "Pusat kendali dan pemantauan pekerjaan seluruh unit ZORE AI."
});
box("hologram-table", 0, 0.68, -0.7, 3.2, 0.28, 1.45, mats.glass);
box("command-wall", 0, 1.62, 2.7, 6.7, 2.25, 0.16, mats.ground);
for (let i = 0; i < 6; i++) box("command-screen-" + i, -2.75 + i * 1.1, 1.72, 2.59, 0.88, 1.25, 0.035, mats.screen);
label("ZORE AI COMMAND CENTER", 0, 2.88, 2.52, 6.8);

box("lobby-floor", 0, 0.12, -12.2, 7.4, 0.25, 2, mats.ground);
box("reception", 0, 0.68, -12.35, 2.8, 0.72, 0.72, mats.desk);
label("ZORE AI • LOBBY", 0, 1.35, -13.1, 4.8);

box("mezzanine", 0, 3.05, 10.2, 13, 0.22, 3, mats.ground);
box("glass-rail", 0, 3.55, 8.68, 12.8, 0.85, 0.08, mats.glass);
box("meeting-table", 0, 3.48, 10.15, 4.2, 0.15, 1.1, mats.desk);
label("STRATEGY GALLERY", 0, 4.05, 8.5, 4.4);

[-14.2, 13].forEach(z => box("perimeter-light-" + z, 0, 0, z, 32, 0.045, 0.045, mats.cyan));
[-16.5, 16.5].forEach(x => box("perimeter-light-" + x, x, 0, 0, 0.045, 0.045, 27, mats.cyan));

// Static room geometry never changes. Freeze its world matrices to reduce
// CPU work while the user drags the camera; keep all employee descendants dynamic.
const employeeRoots = new Set(avatarActors.map(actor => actor.root));
for (const mesh of scene.meshes) {
  let parent = mesh;
  let isEmployeeMesh = false;
  while (parent) {
    if (employeeRoots.has(parent)) { isEmployeeMesh = true; break; }
    parent = parent.parent;
  }
  if (!isEmployeeMesh && mesh.getTotalVertices?.() > 0) {
    try { mesh.freezeWorldMatrix(); } catch { /* leave unsupported meshes dynamic */ }
  }
}
scene.skipPointerMovePicking = true;

window.__zoreOffice3DReady = false;
let firstOfficeFrame = true;
let lastMobileRenderAt = 0;
let lastQualityCheckAt = 0;
let consecutiveRenderErrors = 0;
let officeRenderFrameCount = 0;
engine.runRenderLoop(() => {
  const frameNow = performance.now();
  // A conservative 24 FPS cap reduces heat and GPU pressure on mid-range Android.
  // Mobile also uses fewer desk props and disables MSAA to avoid WebGL context loss.
  if (isMobileOffice && frameNow - lastMobileRenderAt < 1000 / 24) return;
  lastMobileRenderAt = frameNow;
  try {
    scene.render();
    consecutiveRenderErrors = 0;
    officeRenderFrameCount++;
  } catch (error) {
    consecutiveRenderErrors++;
    window.__zoreOfficeRenderError = String(error?.stack || error);
    console.error("ZORE office render frame failed:", error);
    if (consecutiveRenderErrors >= 3) {
      try {
        engine.resize();
        camera.detachControl();
        camera.attachControl(canvas, false);
        consecutiveRenderErrors = 0;
      } catch (recoveryError) {
        console.error("ZORE office render recovery failed:", recoveryError);
      }
    }
  }
  if (isMobileOffice && frameNow - lastQualityCheckAt > 2200) {
    lastQualityCheckAt = frameNow;
    adaptOfficeRenderQuality();
  }
  if (firstOfficeFrame) {
    firstOfficeFrame = false;
    window.__zoreOffice3DReady = true;
    window.__zoreOfficeDiagnostics = {
      ...(window.__zoreOfficeDiagnostics || {}),
      renderer: "Babylon WebGL 3D",
      viewport: { width: window.innerWidth, height: window.innerHeight },
      devicePixelRatio: window.devicePixelRatio || 1,
      hardwareScalingLevel: engine.getHardwareScalingLevel(),
      renderSize: { width: engine.getRenderWidth(), height: engine.getRenderHeight() },
      antialias: true,
      cameraInputAttached: Boolean(camera.inputs.attached?.pointers),
      multiTouchPanAndZoom: Boolean(camera.inputs.attached?.pointers?.multiTouchPanAndZoom),
      employees: avatarActors.length
    };
    window.dispatchEvent(new CustomEvent("zore-office-render-ready", { detail: { renderer: "Babylon WebGL", employees: avatarActors.length } }));
  }
});
let officeResizeFrame = 0;
window.addEventListener("resize", () => {
  cancelAnimationFrame(officeResizeFrame);
  officeResizeFrame = requestAnimationFrame(() => {
    engine.setHardwareScalingLevel(getOfficeHardwareScale());
    engine.resize();
    window.__zoreOfficeDiagnostics = {
      ...(window.__zoreOfficeDiagnostics || {}),
      viewport: { width: window.innerWidth, height: window.innerHeight },
      devicePixelRatio: window.devicePixelRatio || 1,
      hardwareScalingLevel: engine.getHardwareScalingLevel(),
      renderSize: { width: engine.getRenderWidth(), height: engine.getRenderHeight() },
      cameraInputAttached: Boolean(camera.inputs.attached?.pointers)
    };
  });
});
canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  window.__zoreOfficeDiagnostics = { ...(window.__zoreOfficeDiagnostics || {}), renderer: "context-lost", message: "WebGL context hilang; browser kehabisan sumber daya grafis atau driver mereset GPU." };
  const feed = document.getElementById("office-social-feed");
  if (feed) feed.textContent = "Renderer 3D kehilangan WebGL context. Muat ulang halaman untuk memulihkan kantor.";
  console.error("ZORE office WebGL context lost.");
});
canvas.addEventListener("webglcontextrestored", () => {
  try {
    engine.resize();
    camera.detachControl();
    camera.attachControl(canvas, false);
    const pointerInput = camera.inputs.attached?.pointers;
    if (pointerInput) pointerInput.multiTouchPanAndZoom = true;
    window.__zoreOfficeDiagnostics = { ...(window.__zoreOfficeDiagnostics || {}), renderer: "Babylon WebGL 3D", contextRestored: true, cameraInputReattached: true };
    console.info("ZORE office WebGL context restored.");
  } catch (error) {
    window.__zoreOfficeDiagnostics = { ...(window.__zoreOfficeDiagnostics || {}), renderer: "context-restore-error", message: String(error) };
    console.error("ZORE office context restore failed:", error);
  }
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  // Android browsers may suspend WebGL while switching tabs or locking the
  // screen. Resize and reattach input when the page becomes visible again.
  requestAnimationFrame(() => {
    if (engine.isDisposed) return;
    engine.resize();
    camera.detachControl();
    camera.attachControl(canvas, false);
    const pointerInput = camera.inputs.attached?.pointers;
    if (pointerInput) pointerInput.multiTouchPanAndZoom = true;
    lastMobileRenderAt = 0;
    window.__zoreOfficeDiagnostics = { ...(window.__zoreOfficeDiagnostics || {}), resumedAfterVisibilityChange: true };
  });
});
window.addEventListener("beforeunload", () => { scene.dispose(); engine.dispose(); });


// Live workforce layer: owner-scoped task/employee data from Supabase.
const officeInfoPanel = document.getElementById("office-info");
const liveStatus = document.createElement("div");
liveStatus.id = "office-live-status";
liveStatus.style.cssText = "font-size:11px;color:#9bdcf3;margin:0 0 9px";
document.querySelector(".drawer-heading")?.after(liveStatus);

const staffToggle = document.getElementById("office-staff-toggle");
const staffDrawer = document.getElementById("office-workforce-drawer");
const staffList = document.getElementById("office-workforce-list");
const menuToggle = document.getElementById("office-menu-toggle");
const menuPopover = document.getElementById("office-menu-popover");
const fullscreenToggle = document.getElementById("office-fullscreen");
const cameraReset = document.getElementById("office-camera-reset");

function setDrawer(open) {
  if (!staffDrawer || !staffToggle) return;
  staffDrawer.hidden = !open;
  staffToggle.setAttribute("aria-expanded", String(open));
  staffToggle.textContent = open ? "Tutup" : `Karyawan · ${employeeNames.size || 12}`;
  if (open && !employeeNames.size) loadOfficeWorkforce();
}
staffToggle?.addEventListener("click", () => setDrawer(staffDrawer?.hidden ?? true));
document.getElementById("office-drawer-close")?.addEventListener("click", () => setDrawer(false));
menuToggle?.addEventListener("click", () => {
  const open = menuPopover?.hidden ?? true;
  if (menuPopover) menuPopover.hidden = !open;
  menuToggle.setAttribute("aria-expanded", String(open));
});
document.addEventListener("pointerdown", event => {
  if (menuPopover && !menuPopover.hidden && !menuPopover.contains(event.target) && !menuToggle?.contains(event.target)) {
    menuPopover.hidden = true;
    menuToggle?.setAttribute("aria-expanded", "false");
  }
});
cameraReset?.addEventListener("click", () => {
  camera.setTarget(new Vector3(0, 0, 1));
  camera.alpha = -Math.PI / 4;
  camera.beta = 1.08;
  camera.radius = 42;
});
fullscreenToggle?.addEventListener("click", async () => {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    else await document.exitFullscreen?.();
  } catch (error) { console.warn("Fullscreen tidak tersedia pada browser ini.", error); }
});
document.addEventListener("fullscreenchange", () => {
  if (fullscreenToggle) fullscreenToggle.textContent = document.fullscreenElement ? "×" : "⛶";
  engine.resize();
});
document.getElementById("office-info-close")?.addEventListener("click", () => { if (officeInfoPanel) officeInfoPanel.hidden = true; });

const employeeNames = new Map();
const employeeTasks = new Map();
const statusText = {
  queued: "Menunggu tugas", in_progress: "Sedang bekerja",
  submitted: "Menunggu pemeriksaan", revision: "Perlu revisi",
  approved: "Selesai", failed: "Terhambat"
};
function refreshActorState() {
  for (const actor of avatarActors) {
    const task = employeeTasks.get(actor.employeeIdx);
    actor.name = employeeNames.get(actor.employeeIdx) || actor.name;
    actor.status = task ? (task.status || "in_progress") : "available";
    actor.taskTitle = task?.title || "";
    setActorEmotion(actor, actor.status === "in_progress" ? "fokus" : actor.status === "failed" ? "frustrasi" : actor.status === "approved" ? "bangga" : actor.status === "revision" ? "bingung" : "senang");
    actor.activity = actor.status === "in_progress" ? "working" : actor.activity;
  }
  const working = [...employeeTasks.values()].filter(t => t.status === "in_progress").length;
  liveStatus.textContent = `Supabase · ${employeeNames.size} karyawan · ${working} aktif · 3D hidup`;
}
async function loadOfficeWorkforce() {
  if (staffList) {
    staffList.hidden = false;
    staffList.textContent = "Memuat 12 karyawan…";
  }
  if (!supabase) { liveStatus.textContent = "Supabase belum dikonfigurasi."; staffList.textContent = "Koneksi database belum tersedia."; return; }
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    liveStatus.textContent = "Sesi login belum terbaca.";
    staffList.textContent = "Silakan masuk melalui dashboard ZORE AI, lalu buka kembali kantor virtual.";
    return;
  }
  const ownerId = authData.user.id;
  officePositionOwner=ownerId;
  restoreOfficePositions(ownerId);
  const [employeesResult, tasksResult] = await Promise.all([
    supabase.from("office_employees").select("idx,name,role").eq("owner_id", ownerId).order("idx"),
    supabase.from("office_tasks").select("id,employee_idx,title,status,progress,updated_at").eq("owner_id", ownerId).in("status", ["queued","in_progress","submitted","revision","failed"]).order("updated_at", { ascending: false }).limit(100)
  ]);
  if (employeesResult.error || tasksResult.error) {
    liveStatus.textContent = "Gagal memuat data karyawan.";
    staffList.textContent = "Data gagal dimuat: " + (employeesResult.error?.message || tasksResult.error?.message || "Kesalahan database");
    console.error("ZORE office data error", employeesResult.error || tasksResult.error);
    return;
  }
  employeeNames.clear();
  for (const employee of employeesResult.data || []) employeeNames.set(Number(employee.idx), employee.name || employee.role || `Karyawan ${employee.idx}`);
  employeeTasks.clear();
  for (const task of tasksResult.data || []) {
    const idx = Number(task.employee_idx);
    if (!employeeTasks.has(idx)) employeeTasks.set(idx, task);
  }
  refreshActorState();
  staffList.innerHTML = "";
  for (const [idx, name] of employeeNames.entries()) {
    const task = employeeTasks.get(idx);
    const status = task?.status || "available";
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.officeEmployee = String(idx);
    const strong = document.createElement("b");
    strong.textContent = name;
    const statusLine = document.createElement("span");
    statusLine.textContent = statusText[status] || "Siap bekerja";
    button.append(strong, document.createElement("br"), statusLine);
    if (task?.title) {
      const titleLine = document.createElement("small");
      titleLine.textContent = task.title.slice(0, 90);
      titleLine.style.cssText = "display:block;margin-top:4px;color:#b8d3df";
      button.append(titleLine);
    }
    staffList.append(button);
  }
  if (!employeeNames.size) staffList.textContent = "Tidak ada karyawan untuk akun ini. Pastikan akun yang digunakan sama dengan pemilik data kantor.";
  staffToggle.textContent = `Karyawan · ${employeeNames.size}`;
}
staffList?.addEventListener("click", event => {
  const button = event.target.closest("[data-office-employee]");
  if (!button) return;
  const idx = Number(button.dataset.officeEmployee);
  const actor = avatarActors.find(item => item.employeeIdx === idx);
  if (actor) showEmployee(actor);
  setDrawer(false);
});
loadOfficeWorkforce();
let workforceChannel;
supabase?.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") loadOfficeWorkforce();
  if (event === "SIGNED_OUT") {
    employeeTasks.clear(); employeeNames.clear(); refreshActorState();
    liveStatus.textContent = "Sesi berakhir. Masuk kembali dari dashboard.";
  }
});
if (supabase) {
  workforceChannel = supabase.channel("zore-virtual-office-workforce")
    .on("postgres_changes", { event: "*", schema: "public", table: "office_tasks" }, () => loadOfficeWorkforce())
    .on("postgres_changes", { event: "*", schema: "public", table: "office_employees" }, () => loadOfficeWorkforce())
    .subscribe();
}
let previousFrame=performance.now();
scene.onBeforeRenderObservable.add(() => {
  const now=performance.now();
  const dt=Math.min((now-previousFrame)/1000,0.05); previousFrame=now;
  updateLivingEmployees(dt,now);
  saveOfficePositions(false);
});
window.addEventListener("pagehide",()=>saveOfficePositions(true));
document.getElementById("office-talk-to-employee")?.addEventListener("click",()=>{
  const actor=window.selectedOfficeActor;
  if(!actor)return;
  const partner=avatarActors.filter(item=>item!==actor&&!item.conversation).sort((a,b)=>Vector3.Distance(actor.root.position,a.root.position)-Vector3.Distance(actor.root.position,b.root.position))[0];
  if(partner){pendingPair=null;activePair=null;beginConversation(actor,partner);}
  const feed=document.getElementById("office-social-feed");
  if(feed)feed.textContent=partner?actor.name+" mengajak "+partner.name+" berbicara.":"Belum ada rekan yang tersedia untuk diajak bicara.";
});
document.getElementById("office-call-employee")?.addEventListener("click",()=>{
  const actor=window.selectedOfficeActor;
  if(!actor)return;
  if(actor.conversation)endConversation();
  actor.target=new Vector3(0,0.12,-6.2);actor.activity="walking to command center";
  setActorEmotion(actor,"antusias");
  if(officeInfoPanel)officeInfoPanel.hidden=true;
});
window.addEventListener("beforeunload", () => {
  if (workforceChannel && supabase) supabase.removeChannel(workforceChannel);
});
