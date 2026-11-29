import {
  Engine, Scene, ArcRotateCamera, Vector3, Color4, Color3,
  HemisphericLight, DirectionalLight, MeshBuilder, StandardMaterial,
  DynamicTexture, GlowLayer, ActionManager, ExecuteCodeAction
} from "@babylonjs/core";
import { supabase } from "./supabase.js";

const canvas = document.getElementById("zore-office-canvas");
const engine = new Engine(canvas, true, { antialias: true, preserveDrawingBuffer: false, stencil: true });
const scene = new Scene(engine);
scene.clearColor = new Color4(0.018, 0.035, 0.06, 1);

const camera = new ArcRotateCamera("ZORE-Isometric", -Math.PI / 4, 1.08, 42, new Vector3(0, 0, 1), scene);
camera.attachControl(canvas, true);
camera.lowerRadiusLimit = 19;
camera.upperRadiusLimit = 65;
camera.wheelPrecision = 38;
camera.panningSensibility = 85;

new HemisphericLight("ambient", new Vector3(0, 1, 0), scene).intensity = 0.85;
const key = new DirectionalLight("key", new Vector3(-0.5, -1, -1), scene);
key.position = new Vector3(12, 18, 24);
key.intensity = 1.15;
const glow = new GlowLayer("cyan-glow", scene);
glow.intensity = 0.45;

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
box("campus-plinth", 0, -0.38, 0, 36, 0.55, 29, mats.ground);
box("main-floor", 0, -0.12, 0, 33.5, 0.22, 26, mats.floor);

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
  ["MEETING HUB", 11, -10, "Rapat, evaluasi, dan perencanaan tim."]
];

departments.forEach(([name, x, z, description], index) => {
  const info = { name, description };
  box("floor-" + index, x, 0.12, z, 4.8, 0.22, 3.7, mats.floor, info);
  box("back-" + index, x, 0.92, z + 1.84, 4.8, 1.55, 0.13, mats.wall, info);
  box("left-" + index, x - 2.4, 0.92, z, 0.13, 1.55, 3.7, mats.wall, info);
  box("right-" + index, x + 2.4, 0.92, z, 0.13, 1.55, 3.7, mats.wall, info);
  box("neon-" + index, x, 1.08, z - 1.84, 4.8, 0.07, 0.055, mats.cyan, info);
  label(name, x, 1.82, z + 1.18, 4.1);
  [-0.9, 0.9].forEach((dx, j) => {
    box("desk-" + index + "-" + j, x + dx, 0.66, z - 0.35, 1.15, 0.12, 0.62, mats.desk);
    box("monitor-" + index + "-" + j, x + dx, 1.05, z - 0.08, 0.58, 0.48, 0.10, mats.seat);
    box("screen-" + index + "-" + j, x + dx, 1.06, z - 0.137, 0.46, 0.34, 0.015, mats.screen);
    box("chair-" + index + "-" + j, x + dx, 0.48, z - 0.98, 0.48, 0.48, 0.46, mats.seat);
    const body = MeshBuilder.CreateCapsule("avatar-body-" + index + "-" + j, { height: 0.85, radius: 0.18 }, scene);
    body.position.set(x + dx, 0.95, z - 0.98);
    body.material = mats.glass;
    const head = MeshBuilder.CreateSphere("avatar-head-" + index + "-" + j, { diameter: 0.34, segments: 12 }, scene);
    head.position.set(x + dx, 1.52, z - 0.98);
    head.material = mats.white;
    avatarActors.push({ index, employeeIdx: index, body, head, baseY: body.position.y, phase: Math.random() * Math.PI * 2, status: "available", taskTitle: "" });
  });
});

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

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());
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
    actor.status = task ? (task.status || "in_progress") : "available";
    actor.taskTitle = task?.title || "";
    actor.body.material = actor.status === "in_progress" ? mats.cyan : mats.glass;
    actor.head.material = mats.white;
  }
  const working = [...employeeTasks.values()].filter(t => t.status === "in_progress").length;
  liveStatus.textContent = `Supabase · ${employeeNames.size} karyawan · ${working} aktif`;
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
  const task = employeeTasks.get(idx);
  const name = employeeNames.get(idx) || "Karyawan";
  officeInfoPanel.hidden = false;
  officeInfoPanel.querySelector("strong").textContent = name;
  officeInfoPanel.querySelector("span").textContent = task
    ? `${statusText[task.status] || task.status} · ${task.title || "Tugas aktif"} · progres ${Math.round(Number(task.progress || 0))}%`
    : "Tidak ada tugas aktif saat ini.";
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
scene.onBeforeRenderObservable.add(() => {
  const t = performance.now() * 0.001;
  for (const actor of avatarActors) {
    const isWorking = actor.status === "in_progress";
    const bob = isWorking ? Math.sin(t * 3.4 + actor.phase) * 0.045 : Math.sin(t * 1.1 + actor.phase) * 0.012;
    actor.body.position.y = actor.baseY + bob;
    actor.head.position.y = actor.baseY + 0.57 + bob;
  }
});
window.addEventListener("beforeunload", () => {
  if (workforceChannel && supabase) supabase.removeChannel(workforceChannel);
});
