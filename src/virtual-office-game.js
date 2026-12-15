import { supabase } from "./supabase.js";

const SAVE_KEY = "zore-company-game-v2";
const DEFAULT_SAVE = { credits: 100, claimedTaskIds: [], upgrades: { office: 0, lab: 0, studio: 0 } };
const UPGRADE_CATALOG = [
  { id: "office", name: "Kantor utama", description: "Meningkatkan fasilitas dan reputasi kantor.", baseCost: 120, icon: "🏢" },
  { id: "lab", name: "Innovation Lab", description: "Membuka ruang eksplorasi ide dan eksperimen.", baseCost: 160, icon: "🔬" },
  { id: "studio", name: "Creative Studio", description: "Meningkatkan fasilitas produksi kreatif.", baseCost: 140, icon: "🎨" }
];
const DEPARTMENT_BY_EMPLOYEE = [11, 8, 0, 2, 4, 4, 5, 1, 3, 6, 6, 0];
const STATUS_LABELS = {
  queued: "Menunggu", in_progress: "Sedang bekerja", submitted: "Menunggu pemeriksaan",
  revision: "Perlu revisi", approved: "Disetujui", failed: "Terhambat"
};
const $ = (selector, root = document) => root.querySelector(selector);
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);
function readSave() {
  try {
    const value = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    return {
      credits: Math.max(0, Number(value?.credits ?? DEFAULT_SAVE.credits) || 0),
      claimedTaskIds: Array.isArray(value?.claimedTaskIds) ? value.claimedTaskIds.filter(x => typeof x === "string") : [],
      upgrades: Object.fromEntries(Object.keys(DEFAULT_SAVE.upgrades).map(key => [key, Math.max(0, Number(value?.upgrades?.[key]) || 0)]))
    };
  } catch { return { credits: 100, claimedTaskIds: [], upgrades: { office: 0, lab: 0, studio: 0 } }; }
}
let save = readSave();
let employees = [];
let tasks = [];
let departments = [];
let ownerId = null;
let coinBalances = { company: 0, employees: {} };
let activeTab = "overview";
let isOpen = false;
let loading = false;
let loadError = "";
let channel = null;

const style = document.createElement("style");
style.textContent = `
#zore-game-toggle{min-height:38px;border:1px solid #287b9a;border-radius:10px;background:linear-gradient(135deg,#0b3950,#102a42);color:#e9fbff;padding:0 12px;font-size:12px;font-weight:800;box-shadow:0 5px 18px #0003}
#zore-game-panel{position:fixed;z-index:30;top:calc(env(safe-area-inset-top,0px) + 62px);right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 12px);width:min(430px,calc(100vw - 24px));overflow:auto;border:1px solid #2785a5;border-radius:18px;background:linear-gradient(160deg,#071a2bfa,#091522fa 65%,#102b3afa);color:#e9f8ff;box-shadow:0 22px 70px #000b;backdrop-filter:blur(18px);padding:14px;font:13px/1.45 Inter,Arial,sans-serif}
#zore-game-panel[hidden]{display:none}
.zg-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px}
.zg-brand{font-weight:900;letter-spacing:.08em;color:#6fe0ff}.zg-sub{font-size:10px;color:#9dbacb}
.zg-close,.zg-tab,.zg-action{border:1px solid #28627c;border-radius:10px;background:#102c40;color:#eafaff;padding:8px 10px;font-weight:700}
.zg-close{font-size:18px;min-width:36px}.zg-tabs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px;margin-bottom:12px}
.zg-tab{padding:8px 3px;font-size:10px}.zg-tab[aria-selected=true]{background:#0c526c;border-color:#53d8ff;color:#fff}
.zg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
.zg-stat,.zg-card,.zg-person,.zg-upgrade,.zg-department,.zg-mission{border:1px solid #214c64;border-radius:12px;background:#0b2234;padding:11px;min-width:0}
.zg-stat small,.zg-muted{display:block;color:#9bb8ca;font-size:10px}.zg-stat strong{display:block;font-size:21px;color:#f0fbff;margin-top:3px}
.zg-section-title{font-size:13px;color:#70ddff;margin:15px 0 8px;font-weight:800}
.zg-progress{height:7px;background:#19374a;border-radius:99px;overflow:hidden;margin:8px 0}.zg-progress span{display:block;height:100%;background:linear-gradient(90deg,#11a9d2,#7ae6ff);border-radius:99px}
.zg-row{display:flex;align-items:center;justify-content:space-between;gap:8px}.zg-person,.zg-upgrade,.zg-department,.zg-mission{margin:7px 0}
.zg-person strong,.zg-person small{display:block}.zg-person small{color:#9bb8ca;font-size:10px;margin-top:2px}
.zg-action{background:#0d4c64;border-color:#2b8bab;white-space:nowrap;cursor:pointer}.zg-action:disabled{opacity:.45;cursor:not-allowed}
.zg-notice{padding:10px;border:1px solid #36566a;border-radius:10px;background:#10283a;color:#bdd5e2;font-size:11px}
.zg-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.zg-actions .zg-action{font-size:10px;padding:7px 9px}
.zg-select{max-width:145px;min-width:0;background:#102c40;color:#eafaff;border:1px solid #28627c;border-radius:8px;padding:7px;font-size:10px}
.zg-pill{display:inline-block;border:1px solid #28627c;border-radius:99px;padding:2px 7px;color:#9bdcf3;font-size:9px}
.zg-link{color:#7de1ff;font-weight:800;text-decoration:none}.zg-link:hover{text-decoration:underline}
@media(max-width:600px){#zore-game-toggle{min-height:34px;padding:0 9px;font-size:10px}#zore-game-panel{top:calc(env(safe-area-inset-top,0px) + 52px);right:8px;bottom:calc(env(safe-area-inset-bottom,0px) + 9px);width:calc(100vw - 16px);padding:11px}.zg-tabs{gap:3px}.zg-tab{font-size:9px}}
`;
document.head.append(style);

const toolbar = $(".office-actions");
if (toolbar && !$("#zore-game-toggle")) {
  const toggle = document.createElement("button");
  toggle.id = "zore-game-toggle";
  toggle.type = "button";
  toggle.textContent = "🎮 Game";
  toggle.setAttribute("aria-expanded", "false");
  toolbar.insertBefore(toggle, $("#office-camera-reset"));

  const panel = document.createElement("aside");
  panel.id = "zore-game-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "ZORE Hybrid Company Simulator");
  document.body.append(panel);

  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }
    catch (error) { console.warn("ZORE game save unavailable:", error); }
  }
  function activeTasks() { return tasks.filter(task => Number(task.employee_idx) !== 4); }
  function approvedTasks() { return activeTasks().filter(task => task.status === "approved"); }
  function pendingRewards() {
    const claimed = new Set(save.claimedTaskIds);
    return approvedTasks().filter(task => !claimed.has(String(task.id)));
  }
  function levelData() {
    const xp = approvedTasks().length * 100 + Object.values(save.upgrades).reduce((sum, value) => sum + value * 50, 0);
    return { xp, level: Math.floor(xp / 500) + 1, next: 500 - xp % 500 };
  }
  function gameApi() { return window.__zoreOfficeGame || null; }
  function renderOverview() {
    const level = levelData();
    const active = activeTasks().filter(task => task.status === "in_progress").length;
    const employeeTotal = Object.values(coinBalances.employees).reduce((sum, value) => sum + value, 0);
    const approved = approvedTasks().length;
    return `
      <div class="zg-grid">
        <div class="zg-stat"><small>LEVEL PERUSAHAAN</small><strong>Lv. ${level.level}</strong><small>${level.xp} XP</small></div>
        <div class="zg-stat"><small>KREDIT VIRTUAL</small><strong>🪙 ${coinBalances.company}</strong><small>Kas perusahaan</small></div>
        <div class="zg-stat"><small>PROYEK AKTIF</small><strong>${active}</strong><small>Data tugas ZORE</small></div>
        <div class="zg-stat"><small>PROYEK DISETUJUI</small><strong>${approved}</strong><small>Hasil yang disetujui</small></div>
      </div>
      <div class="zg-section-title">Kemajuan perusahaan</div>
      <div class="zg-row"><strong>Level ${level.level}</strong><span class="zg-muted">${level.next} XP menuju level berikutnya</span></div>
      <div class="zg-progress"><span style="width:${Math.round((level.xp % 500) / 5)}%"></span></div>
      <div class="zg-section-title">Ekonomi ZORE · saldo terverifikasi</div>
      <div class="zg-card"><div class="zg-row"><strong>🏢 Kas perusahaan</strong><strong>🪙 ${coinBalances.company}</strong></div><div class="zg-row"><span class="zg-muted">Saldo seluruh karyawan</span><strong>🪙 ${employeeTotal}</strong></div><p class="zg-muted">Koin dibukukan otomatis satu kali ketika tugas berstatus Disetujui dan memiliki hasil tersimpan. Pembagian: 70% karyawan, 20% kas perusahaan, 10% bonus kualitas.</p></div>
      <div class="zg-section-title">Mulai bermain</div>
      <div class="zg-card"><p class="zg-muted">Jelajahi kantor 3D, ikuti karyawan, arahkan mereka ke departemen, dan pantau misi yang benar-benar tercatat di ZORE.</p><div class="zg-actions"><button class="zg-action" data-go-tab="world">Jelajahi kantor</button><button class="zg-action" data-go-tab="missions">Lihat misi</button></div></div>
      <div class="zg-notice">Gerakan karakter di mode game tidak membuat atau menyelesaikan pekerjaan AI. Status tugas tetap mengikuti Supabase dan pemeriksaan hasil.</div>`;
  }
  function renderEmployees() {
    if (!employees.length) return '<div class="zg-notice">Belum ada data karyawan. Pastikan sudah masuk melalui dashboard ZORE.</div>';
    const taskByEmployee = new Map();
    for (const task of activeTasks().sort((a,b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0))) {
      if (!taskByEmployee.has(Number(task.employee_idx))) taskByEmployee.set(Number(task.employee_idx), task);
    }
    return employees.map(employee => {
      const idx = Number(employee.idx);
      const archived = idx === 4;
      const task = archived ? null : taskByEmployee.get(idx);
      const count = archived ? 0 : approvedTasks().filter(item => Number(item.employee_idx) === idx).length;
      const xp = count * 100;
      const level = Math.floor(xp / 300) + 1;
      const coinBalance = Number(coinBalances.employees[idx] || 0);
      const departmentIndex = DEPARTMENT_BY_EMPLOYEE[idx] ?? 0;
      const departmentOptions = departments.map(d => `<option value="${d.index}" ${d.index === departmentIndex ? "selected" : ""}>${escapeHtml(d.name)}</option>`).join("");
      return `<div class="zg-person">
        <div class="zg-row"><strong>${escapeHtml(employee.name || "Karyawan AI")}</strong><span class="zg-pill">${archived ? "Profil tersimpan" : "Lv. " + level}</span></div>
        <small>${escapeHtml(archived ? "Tidak masuk susunan penugasan" : employee.role || "Spesialis AI")}</small>
        <small>${archived ? "Profil dipertahankan; tidak menerima penugasan game." : (task ? (STATUS_LABELS[task.status] || task.status) + " · " + escapeHtml(task.title) : "Belum ada misi aktif")}</small>
        ${archived ? "" : `<small>🪙 Saldo karyawan: ${coinBalance} koin</small>`}
        ${archived ? "" : `<div class="zg-progress"><span style="width:${Math.min(100, xp % 300 / 3)}%"></span></div><small>${count} tugas disetujui · ${xp} XP</small>
        <div class="zg-actions"><button class="zg-action" data-focus-employee="${idx}">Ikuti karakter</button><select class="zg-select" aria-label="Departemen tujuan" data-department-for="${idx}">${departmentOptions}</select><button class="zg-action" data-send-employee="${idx}">Arahkan</button></div>`}
      </div>`;
    }).join("");
  }
  function renderWorld() {
    if (!departments.length) return '<div class="zg-notice">Menunggu koneksi ke dunia 3D Babylon.js…</div>';
    return `<div class="zg-notice">Pilih departemen untuk memindahkan kamera. Kamu juga bisa mengarahkan karyawan melalui menu Karyawan.</div>` +
      departments.map(department => `<div class="zg-department"><div class="zg-row"><strong>🏢 ${escapeHtml(department.name)}</strong><span class="zg-pill">Zona ${department.index + 1}</span></div><small class="zg-muted">${escapeHtml(department.description || "Area perusahaan ZORE")}</small><div class="zg-actions"><button class="zg-action" data-focus-department="${department.index}">Jelajahi area</button></div></div>`).join("") +
      '<div class="zg-actions"><button class="zg-action" data-reset-camera="true">Reset kamera</button></div>';
  }
  function renderMissions() {
    const visible = activeTasks().sort((a,b) => new Date(b.updated_at || b.created_at || 0) - new Date(a.updated_at || a.created_at || 0));
    if (!visible.length) return `<div class="zg-notice">Belum ada misi aktif pada tabel office_tasks. Buat pekerjaan melalui Pusat Tugas ZORE agar misi tampil di sini.<p><a class="zg-link" href="/#work-monitor">Buka Pusat Tugas ZORE →</a></p></div>`;
    return `<div class="zg-notice">Misi diambil langsung dari data pekerjaan ZORE. Karyawan dengan idx 4 tidak ditampilkan dalam susunan penugasan.</div>` +
      visible.slice(0,80).map(task => {
        const employee = employees.find(item => Number(item.idx) === Number(task.employee_idx));
        const progress = Math.max(0, Math.min(100, Number(task.progress || 0) * 100));
        return `<div class="zg-mission"><div class="zg-row"><strong>${escapeHtml(task.title)}</strong><span class="zg-pill">${escapeHtml(STATUS_LABELS[task.status] || task.status)}</span></div><small class="zg-muted">${escapeHtml(employee?.name || "Karyawan ZORE")} · ${new Date(task.updated_at || task.created_at || Date.now()).toLocaleDateString("id-ID")}</small><div class="zg-progress"><span style="width:${progress}%"></span></div><small class="zg-muted">${Math.round(progress)}% · progres dari Supabase</small><div class="zg-actions"><button class="zg-action" data-focus-employee="${Number(task.employee_idx)}">Lihat karyawan</button></div></div>`;
      }).join("") + '<p><a class="zg-link" href="/#work-monitor">Kelola atau buat misi baru di Pusat Tugas →</a></p>';
  }
  function renderBuildings() {
    return UPGRADE_CATALOG.map(item => {
      const level = save.upgrades[item.id] || 0;
      const cost = item.baseCost * (level + 1);
      return `<div class="zg-upgrade"><div class="zg-row"><strong>${item.icon} ${item.name}</strong><strong>Lv. ${level}</strong></div><p class="zg-muted">${item.description}</p><div class="zg-row"><span class="zg-muted">Biaya: 🪙 ${cost}</span><button class="zg-action" data-upgrade="${item.id}" ${save.credits < cost ? "disabled" : ""}>Tingkatkan</button></div></div>`;
    }).join("") + '<div class="zg-notice">Upgrade dan kredit disimpan lokal di browser ini. Belum memengaruhi tagihan, database, atau layanan berbayar.</div>';
  }
  function render() {
    const tabs = [["overview","Ringkas"],["employees","Karyawan"],["world","Dunia"],["missions","Misi"],["buildings","Bangunan"]];
    const body = activeTab === "overview" ? renderOverview() : activeTab === "employees" ? renderEmployees() : activeTab === "world" ? renderWorld() : activeTab === "missions" ? renderMissions() : renderBuildings();
    panel.innerHTML = `
      <div class="zg-head"><div><div class="zg-brand">ZORE COMPANY SIMULATOR</div><div class="zg-sub">Hybrid mode · dunia game + AI office</div></div><button class="zg-close" type="button" aria-label="Tutup game">×</button></div>
      <div class="zg-tabs" role="tablist" aria-label="Menu game">${tabs.map(([id,label]) => `<button class="zg-tab" type="button" data-tab="${id}" aria-selected="${activeTab === id}">${label}</button>`).join("")}</div>
      ${loading ? '<div class="zg-notice">Menyinkronkan data perusahaan…</div>' : ""}
      ${loadError ? '<div class="zg-notice">Sinkronisasi belum berhasil: ' + escapeHtml(loadError) + '</div>' : ""}
      ${body}
      <div class="zg-muted" style="margin-top:12px">ZORE AI · Data pekerjaan nyata tetap terpisah dari progres permainan.</div>`;
    $(".zg-close", panel)?.addEventListener("click", () => setOpen(false));
    panel.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => { activeTab = button.dataset.tab; render(); }));
    panel.querySelectorAll("[data-go-tab]").forEach(button => button.addEventListener("click", () => { activeTab = button.dataset.goTab; render(); }));
    $("[data-action=claim]", panel)?.addEventListener("click", () => {
      const rewards = pendingRewards();
      if (!rewards.length) return;
      save.credits += rewards.length * 25;
      save.claimedTaskIds.push(...rewards.map(task => String(task.id)));
      persist(); render();
    });
    panel.querySelectorAll("[data-upgrade]").forEach(button => button.addEventListener("click", () => {
      const item = UPGRADE_CATALOG.find(entry => entry.id === button.dataset.upgrade);
      if (!item) return;
      const level = save.upgrades[item.id] || 0;
      const cost = item.baseCost * (level + 1);
      if (save.credits < cost) return;
      save.credits -= cost; save.upgrades[item.id] = level + 1; persist(); render();
    }));
    panel.querySelectorAll("[data-focus-employee]").forEach(button => button.addEventListener("click", () => {
      const idx = Number(button.dataset.focusEmployee);
      if (idx === 4) return;
      const api = gameApi();
      if (!api?.focusEmployee(idx)) showApiNotice("Karakter 3D sedang disiapkan. Tunggu sampai kantor selesai dimuat.");
    }));
    panel.querySelectorAll("[data-send-employee]").forEach(button => button.addEventListener("click", () => {
      const idx = Number(button.dataset.sendEmployee);
      const select = $("[data-department-for='" + idx + "']", panel);
      const api = gameApi();
      if (!api?.sendEmployeeToDepartment(idx, Number(select?.value))) showApiNotice("Kontrol karakter 3D belum siap. Coba lagi setelah kantor aktif.");
    }));
    panel.querySelectorAll("[data-focus-department]").forEach(button => button.addEventListener("click", () => {
      const api = gameApi();
      if (!api?.focusDepartment(Number(button.dataset.focusDepartment))) showApiNotice("Dunia 3D sedang disiapkan.");
    }));
    $("[data-reset-camera]", panel)?.addEventListener("click", () => gameApi()?.resetCamera());
  }
  function showApiNotice(message) {
    const notice = document.createElement("div");
    notice.className = "zg-notice";
    notice.textContent = message;
    panel.prepend(notice);
  }
  function setOpen(open) {
    isOpen = open;
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) { render(); if (!employees.length && !loading) syncCompanyData(); }
  }
  async function syncCompanyData() {
    if (!supabase) { loadError = "Koneksi Supabase tidak tersedia."; render(); return; }
    loading = true; loadError = ""; render();
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData?.user) throw new Error("Masuk melalui dashboard ZORE terlebih dahulu.");
      ownerId = authData.user.id;
      const [staffResult, taskResult, coinResult] = await Promise.all([
        supabase.from("office_employees").select("idx,name,role").eq("owner_id", ownerId).order("idx"),
        supabase.from("office_tasks").select("id,employee_idx,title,status,progress,updated_at,created_at").eq("owner_id", ownerId).order("updated_at", { ascending: false }).limit(300),
        supabase.from("zore_coin_balances").select("wallet_type,employee_idx,balance").eq("owner_id", ownerId)
      ]);
      if (staffResult.error) throw staffResult.error;
      if (taskResult.error) throw taskResult.error;
      if (coinResult.error) throw coinResult.error;
      employees = staffResult.data || [];
      tasks = taskResult.data || [];
      coinBalances = { company: 0, employees: {} };
      for (const row of coinResult.data || []) {
        if (row.wallet_type === "company") coinBalances.company = Number(row.balance || 0);
        if (row.wallet_type === "employee") coinBalances.employees[Number(row.employee_idx)] = Number(row.balance || 0);
      }
      departments = gameApi()?.getDepartments() || departments;
    } catch (error) {
      loadError = error?.message || String(error);
    } finally {
      loading = false;
      if (isOpen) render();
    }
  }
  toggle.addEventListener("click", () => setOpen(!isOpen));
  window.addEventListener("zore-office-game-api-ready", () => {
    departments = gameApi()?.getDepartments() || [];
    if (isOpen) render();
  });
  supabase?.auth.onAuthStateChange(event => {
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") { employees = []; tasks = []; if (isOpen) syncCompanyData(); }
    if (event === "SIGNED_OUT") { ownerId = null; employees = []; tasks = []; loadError = "Sesi berakhir. Masuk kembali."; if (isOpen) render(); }
  });
  if (supabase) {
    channel = supabase.channel("zore-game-company-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "office_tasks" }, () => { if (isOpen && ownerId) syncCompanyData(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "office_employees" }, () => { if (isOpen && ownerId) syncCompanyData(); })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "zore_coin_ledger" }, () => { if (isOpen && ownerId) syncCompanyData(); })
      .subscribe();
    window.addEventListener("pagehide", () => { if (channel) supabase.removeChannel(channel); }, { once: true });
  }
}
