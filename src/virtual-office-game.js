import { supabase } from "./supabase.js";

const SAVE_KEY = "zore-company-game-v1";
const DEFAULT_SAVE = { credits: 100, claimedTaskIds: [], upgrades: { office: 0, lab: 0, studio: 0 } };
const UPGRADE_CATALOG = [
  { id: "office", name: "Kantor utama", description: "Membuka level fasilitas kantor.", baseCost: 120, icon: "🏢" },
  { id: "lab", name: "Innovation Lab", description: "Meningkatkan kapasitas pengembangan ide.", baseCost: 160, icon: "🔬" },
  { id: "studio", name: "Creative Studio", description: "Meningkatkan fasilitas produksi kreatif.", baseCost: 140, icon: "🎨" }
];
const $ = (selector, root = document) => root.querySelector(selector);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
function loadSave() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (!parsed || typeof parsed !== "object") return structuredClone(DEFAULT_SAVE);
    return {
      credits: Math.max(0, Number(parsed.credits) || 0),
      claimedTaskIds: Array.isArray(parsed.claimedTaskIds) ? parsed.claimedTaskIds.filter(v => typeof v === "string") : [],
      upgrades: Object.fromEntries(DEFAULT_SAVE.upgrades && Object.keys(DEFAULT_SAVE.upgrades).map(key => [key, Math.max(0, Number(parsed.upgrades?.[key]) || 0)]))
    };
  } catch {
    return structuredClone(DEFAULT_SAVE);
  }
}
let save = loadSave();
let employees = [];
let tasks = [];
let activeTab = "overview";
let isOpen = false;
let loading = false;
let loadError = "";
let ownerId = null;

const style = document.createElement("style");
style.textContent = `
#zore-game-toggle{min-height:38px;border:1px solid #287b9a;border-radius:10px;background:linear-gradient(135deg,#0b3950,#102a42);color:#e9fbff;padding:0 12px;font-size:12px;font-weight:800;box-shadow:0 5px 18px #0003}
#zore-game-panel{position:fixed;z-index:30;top:calc(env(safe-area-inset-top,0px) + 62px);right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);width:min(410px,calc(100vw - 24px));overflow:auto;border:1px solid #2785a5;border-radius:18px;background:linear-gradient(160deg,#071a2bfa,#091522fa 65%,#102b3afa);color:#e9f8ff;box-shadow:0 22px 70px #000b;backdrop-filter:blur(18px);padding:14px;font:13px/1.45 Inter,Arial,sans-serif}
#zore-game-panel[hidden]{display:none}
.zg-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
.zg-brand{font-weight:900;letter-spacing:.08em;color:#6fe0ff}.zg-sub{font-size:10px;color:#9dbacb}
.zg-close,.zg-tab,.zg-action{border:1px solid #28627c;border-radius:10px;background:#102c40;color:#eafaff;padding:8px 10px;font-weight:700}
.zg-close{font-size:18px;min-width:36px}
.zg-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:12px}
.zg-tab[aria-selected=true]{background:#0c526c;border-color:#53d8ff;color:#fff}
.zg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.zg-stat,.zg-card{border:1px solid #214c64;border-radius:12px;background:#0b2234;padding:11px;min-width:0}
.zg-stat small,.zg-muted{display:block;color:#9bb8ca;font-size:10px}
.zg-stat strong{display:block;font-size:21px;color:#f0fbff;margin-top:3px}
.zg-section-title{font-size:13px;color:#70ddff;margin:15px 0 8px;font-weight:800}
.zg-progress{height:7px;background:#19374a;border-radius:99px;overflow:hidden;margin:8px 0}
.zg-progress span{display:block;height:100%;background:linear-gradient(90deg,#11a9d2,#7ae6ff);border-radius:99px}
.zg-row{display:flex;align-items:center;justify-content:space-between;gap:8px}
.zg-person,.zg-upgrade{border:1px solid #214c64;border-radius:11px;background:#0b2234;padding:10px;margin:7px 0}
.zg-person strong,.zg-person small{display:block}.zg-person small{color:#9bb8ca;font-size:10px;margin-top:2px}
.zg-action{background:#0d4c64;border-color:#2b8bab;white-space:nowrap}
.zg-action:disabled{opacity:.45}
.zg-notice{padding:10px;border:1px solid #36566a;border-radius:10px;background:#10283a;color:#bdd5e2;font-size:11px}
@media(max-width:600px){#zore-game-toggle{min-height:34px;padding:0 9px;font-size:10px}#zore-game-panel{top:calc(env(safe-area-inset-top,0px) + 52px);right:8px;bottom:calc(env(safe-area-inset-bottom,0px) + 9px);width:calc(100vw - 16px);padding:11px}}
`;
document.head.append(style);

const toolbar = $(".office-actions");
if (!toolbar) {
  console.warn("ZORE Game: toolbar kantor tidak ditemukan.");
} else {
  const toggle = document.createElement("button");
  toggle.id = "zore-game-toggle";
  toggle.type = "button";
  toggle.textContent = "🎮 Game";
  toggle.setAttribute("aria-expanded", "false");
  toolbar.insertBefore(toggle, $("#office-camera-reset"));

  const panel = document.createElement("aside");
  panel.id = "zore-game-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Manajemen game perusahaan ZORE");
  document.body.append(panel);

  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
    catch (error) { console.warn("Penyimpanan progres game lokal tidak tersedia:", error); }
  }
  function approvedTasks() {
    return tasks.filter(task => task.status === "approved" || task.status === "completed");
  }
  function pendingRewards() {
    const claimed = new Set(save.claimedTaskIds);
    return approvedTasks().filter(task => !claimed.has(String(task.id)));
  }
  function companyLevel() {
    const xp = approvedTasks().length * 100 + Object.values(save.upgrades).reduce((sum, value) => sum + value * 50, 0);
    return { xp, level: Math.floor(xp / 500) + 1, next: 500 - xp % 500 };
  }
  function renderOverview() {
    const level = companyLevel();
    const rewardTasks = pendingRewards();
    const reward = rewardTasks.length * 25;
    const active = tasks.filter(task => task.status === "in_progress").length;
    const completed = approvedTasks().length;
    return `
      <div class="zg-grid">
        <div class="zg-stat"><small>LEVEL PERUSAHAAN</small><strong>Lv. ${level.level}</strong><small>${level.xp} XP total</small></div>
        <div class="zg-stat"><small>KREDIT VIRTUAL</small><strong>🪙 ${save.credits}</strong><small>Hanya untuk fitur game</small></div>
        <div class="zg-stat"><small>PROYEK DIKERJAKAN</small><strong>${active}</strong><small>Status dari Supabase</small></div>
        <div class="zg-stat"><small>PROYEK DISETUJUI</small><strong>${completed}</strong><small>Terbaca dari data tugas</small></div>
      </div>
      <div class="zg-section-title">Perkembangan perusahaan</div>
      <div class="zg-row"><strong>Level ${level.level}</strong><span class="zg-muted">${level.next} XP menuju level berikutnya</span></div>
      <div class="zg-progress"><span style="width:${Math.round((level.xp % 500) / 5)}%"></span></div>
      <div class="zg-section-title">Misi dan reward</div>
      <div class="zg-card"><div class="zg-row"><strong>🎯 Hasil kerja terverifikasi</strong><strong>+🪙 ${reward}</strong></div><p class="zg-muted">${rewardTasks.length} tugas berstatus disetujui yang belum diklaim. Reward hanya diberikan di dalam game, tidak mengubah data tugas.</p><button class="zg-action" type="button" data-game-action="claim" ${reward ? "" : "disabled"}>Klaim reward</button></div>
      <div class="zg-section-title">Aktivitas perusahaan</div>
      <div class="zg-notice">Status karyawan dan proyek dibaca dari Supabase. Animasi karakter tetap mengikuti status pekerjaan nyata; panel game tidak membuat tugas palsu atau mengubah status pekerjaan.</div>`;
  }
  function renderEmployees() {
    if (!employees.length) return '<div class="zg-notice">Data karyawan belum tersedia. Masuk melalui dashboard ZORE lalu muat ulang panel ini.</div>';
    const taskByEmployee = new Map();
    for (const task of tasks) if (!taskByEmployee.has(Number(task.employee_idx))) taskByEmployee.set(Number(task.employee_idx), task);
    return employees.map(employee => {
      const task = taskByEmployee.get(Number(employee.idx));
      const count = approvedTasks().filter(item => Number(item.employee_idx) === Number(employee.idx)).length;
      const xp = count * 100;
      const level = Math.floor(xp / 300) + 1;
      return `<div class="zg-person"><div class="zg-row"><strong>${escapeHtml(employee.name || employee.role || "Karyawan AI")}</strong><span>Lv. ${level}</span></div><small>${escapeHtml(employee.role || "Spesialis AI")} · ${escapeHtml(task?.status || "available")}</small><div class="zg-progress"><span style="width:${Math.min(100, xp % 300 / 3)}%"></span></div><small>${count} tugas disetujui · ${xp} XP</small></div>`;
    }).join("");
  }
  function renderUpgrades() {
    return UPGRADE_CATALOG.map(item => {
      const level = save.upgrades[item.id] || 0;
      const cost = item.baseCost * (level + 1);
      return `<div class="zg-upgrade"><div class="zg-row"><strong>${item.icon} ${item.name}</strong><strong>Lv. ${level}</strong></div><p class="zg-muted">${item.description}</p><div class="zg-row"><span class="zg-muted">Biaya: 🪙 ${cost}</span><button class="zg-action" type="button" data-game-upgrade="${item.id}" ${save.credits < cost ? "disabled" : ""}>Tingkatkan</button></div></div>`;
    }).join("");
  }
  function render() {
    panel.innerHTML = `
      <div class="zg-head"><div><div class="zg-brand">ZORE COMPANY SIMULATOR</div><div class="zg-sub">Mode Hybrid · Game + pekerjaan AI nyata</div></div><button class="zg-close" type="button" aria-label="Tutup game">×</button></div>
      <div class="zg-tabs" role="tablist" aria-label="Menu game">
        <button class="zg-tab" type="button" data-game-tab="overview" aria-selected="${activeTab === "overview"}">Perusahaan</button>
        <button class="zg-tab" type="button" data-game-tab="employees" aria-selected="${activeTab === "employees"}">Karyawan</button>
        <button class="zg-tab" type="button" data-game-tab="upgrades" aria-selected="${activeTab === "upgrades"}">Bangunan</button>
      </div>
      ${loading ? '<div class="zg-notice">Memuat data perusahaan…</div>' : ""}
      ${loadError ? '<div class="zg-notice">Data belum dapat disinkronkan: ' + escapeHtml(loadError) + '</div>' : ""}
      ${activeTab === "overview" ? renderOverview() : activeTab === "employees" ? renderEmployees() : renderUpgrades()}
      <div class="zg-muted" style="margin-top:12px">Progres level, kredit, dan upgrade disimpan di browser perangkat ini. Tidak ada tabel Supabase baru.</div>`;
    $(".zg-close", panel)?.addEventListener("click", () => setOpen(false));
    panel.querySelectorAll("[data-game-tab]").forEach(button => button.addEventListener("click", () => {
      activeTab = button.dataset.gameTab;
      render();
    }));
    $("[data-game-action=claim]", panel)?.addEventListener("click", () => {
      const rewards = pendingRewards();
      if (!rewards.length) return;
      save.credits += rewards.length * 25;
      save.claimedTaskIds.push(...rewards.map(task => String(task.id)));
      persist();
      render();
    });
    panel.querySelectorAll("[data-game-upgrade]").forEach(button => button.addEventListener("click", () => {
      const item = UPGRADE_CATALOG.find(entry => entry.id === button.dataset.gameUpgrade);
      if (!item) return;
      const level = save.upgrades[item.id] || 0;
      const cost = item.baseCost * (level + 1);
      if (save.credits < cost) return;
      save.credits -= cost;
      save.upgrades[item.id] = level + 1;
      persist();
      render();
    }));
  }
  function setOpen(open) {
    isOpen = open;
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) {
      render();
      if (!employees.length && !loading) syncCompanyData();
    }
  }
  async function syncCompanyData() {
    if (!supabase) { loadError = "Koneksi Supabase tidak tersedia."; render(); return; }
    loading = true;
    loadError = "";
    render();
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData?.user) throw new Error("Sesi login belum tersedia. Masuk dari dashboard ZORE.");
      ownerId = authData.user.id;
      const [staffResult, taskResult] = await Promise.all([
        supabase.from("office_employees").select("idx,name,role").eq("owner_id", ownerId).order("idx"),
        supabase.from("office_tasks").select("id,employee_idx,title,status,updated_at").eq("owner_id", ownerId).order("updated_at", { ascending: false }).limit(300)
      ]);
      if (staffResult.error) throw staffResult.error;
      if (taskResult.error) throw taskResult.error;
      employees = staffResult.data || [];
      tasks = taskResult.data || [];
    } catch (error) {
      loadError = error?.message || String(error);
    } finally {
      loading = false;
      if (isOpen) render();
    }
  }
  toggle.addEventListener("click", () => setOpen(!isOpen));
  supabase?.auth.onAuthStateChange(event => {
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
      employees = [];
      tasks = [];
      if (isOpen) syncCompanyData();
    }
    if (event === "SIGNED_OUT") {
      ownerId = null;
      employees = [];
      tasks = [];
      loadError = "Sesi berakhir. Silakan masuk kembali.";
      if (isOpen) render();
    }
  });
  supabase?.channel("zore-game-company-sync")
    .on("postgres_changes", { event: "*", schema: "public", table: "office_tasks" }, () => {
      if (isOpen && ownerId) syncCompanyData();
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "office_employees" }, () => {
      if (isOpen && ownerId) syncCompanyData();
    })
    .subscribe();
}
