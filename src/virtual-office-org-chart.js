import { supabase } from "./supabase.js";

const style = document.createElement("style");
style.textContent = `
#zore-org-toggle{min-height:38px;border:1px solid #28617a;border-radius:10px;background:#071a2be8;color:#e5faff;padding:0 11px;font-size:12px;font-weight:700;backdrop-filter:blur(14px)}
#zore-org-panel{position:fixed;z-index:20;inset:calc(env(safe-area-inset-top,0px) + 62px) 12px calc(env(safe-area-inset-bottom,0px) + 12px);max-width:780px;margin-left:auto;padding:14px;border:1px solid #267d9c;border-radius:16px;background:#061522f5;color:#e5faff;box-shadow:0 18px 55px #0009;backdrop-filter:blur(18px);overflow:auto}
#zore-org-panel[hidden]{display:none}
.zore-org-head{display:flex;justify-content:space-between;align-items:center;gap:10px;position:sticky;top:-14px;background:#061522f5;padding:2px 0 12px;z-index:2}
.zore-org-head h2{font-size:16px;margin:0;color:#67dcff}
.zore-org-head button,.zore-org-person{border:1px solid #24516a;border-radius:10px;background:#0d2638;color:#e5faff}
.zore-org-head button{min-width:34px;min-height:32px;font-size:20px}
.zore-org-tree{display:grid;gap:12px}
.zore-org-lead{display:flex;justify-content:center;gap:8px;flex-wrap:wrap}
.zore-org-branches{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px}
.zore-org-team{border:1px solid #234b61;border-radius:12px;padding:10px;background:#0a2030}
.zore-org-team h3{font-size:12px;color:#7bdcf6;margin:0 0 8px}
.zore-org-person{display:block;width:100%;padding:9px;text-align:left;margin:5px 0;cursor:pointer}
.zore-org-person strong,.zore-org-person small{display:block}
.zore-org-person strong{font-size:12px}
.zore-org-person small{font-size:10px;color:#9bdcf3;margin-top:3px;line-height:1.4}
.zore-org-person[aria-pressed=true]{border-color:#55d8ff;background:#10405a}
.zore-org-detail{margin-top:12px;border:1px solid #267d9c;border-radius:12px;padding:12px;background:#0b2638}
.zore-org-detail h3{margin:0 0 5px;color:#6bdfff;font-size:14px}
.zore-org-detail p{margin:5px 0;font-size:12px;line-height:1.5;color:#d2e9f4}
.zore-org-note{font-size:11px;line-height:1.5;color:#9bbaca;margin:8px 0}
@media(max-width:600px){#zore-org-toggle{min-height:34px;padding:0 8px;font-size:10px}#zore-org-panel{inset:calc(env(safe-area-inset-top,0px) + 52px) 8px calc(env(safe-area-inset-bottom,0px) + 9px);padding:11px}}
`;
document.head.append(style);

const topbar = document.querySelector(".office-actions");
if (!topbar || !supabase) {
  console.warn("ZORE org chart: toolbar or Supabase client unavailable.");
} else {
  const toggle = document.createElement("button");
  toggle.id = "zore-org-toggle";
  toggle.type = "button";
  toggle.textContent = "Struktur";
  toggle.setAttribute("aria-expanded", "false");
  topbar.insertBefore(toggle, document.getElementById("office-camera-reset"));

  const panel = document.createElement("section");
  panel.id = "zore-org-panel";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Struktur organisasi karyawan ZORE AI");
  panel.innerHTML = `
    <div class="zore-org-head"><h2>Struktur Karyawan ZORE AI</h2><button type="button" aria-label="Tutup struktur">×</button></div>
    <p class="zore-org-note">Bagan operasional 12 karyawan. Pilih nama untuk melihat jabatan, tugas aktif, dan detail peran. Tampilan ini berada di atas kantor 3D dan tidak mengganti scene.</p>
    <div class="zore-org-tree" aria-live="polite">Memuat struktur karyawan…</div>
    <div class="zore-org-detail" hidden></div>`;
  document.body.append(panel);
  const tree = panel.querySelector(".zore-org-tree");
  const detail = panel.querySelector(".zore-org-detail");
  const close = panel.querySelector(".zore-org-head button");
  const ROLE_BY_IDX = {
    0:"CEO / Direktur Utama",
    1:"AI Creative Manager / Kepala Operasional",
    2:"AI Scriptwriter",
    3:"AI Storyboard Artist",
    4:"AI Character Designer",
    5:"AI Environment & Background Designer",
    6:"AI 2D Animator & Creative Coding",
    7:"AI Visual Cleanup, SVG Artist & Visual QA",
    8:"AI Research & Creative Intelligence",
    9:"AI 3D Modeler & Technical Artist",
    10:"AI 3D Animator & Rigging Technical Artist",
    11:"AI Software Engineer & Visual Reverse Engineer"
  };
  const displayRole = employee => ROLE_BY_IDX[Number(employee.idx)] || employee.role || "Karyawan AI";
  const statusLabels = {queued:"Menunggu tugas",in_progress:"Sedang bekerja",submitted:"Menunggu pemeriksaan",revision:"Perlu revisi",approved:"Disetujui",failed:"Terhambat"};
  const escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const teamFor = role => {
    const r = String(role || "").toLowerCase();
    if (/research|riset|intelligence/.test(r)) return "Riset & Intelijen Kreatif";
    if (/script|story|naskah/.test(r)) return "Naskah & Storyboard";
    if (/storyboard/.test(r)) return "Naskah & Storyboard";
    if (/character|background|visual design|desain/.test(r)) return "Desain Visual";
    if (/animat|blender|3d/.test(r)) return "Produksi & Animasi";
    if (/cleanup|color|qa|quality|test/.test(r)) return "Kualitas & Finishing";
    if (/program|engineer|frontend|ui|developer|technical/.test(r)) return "Teknologi";
    return "Operasional & Pendukung";
  };
  let employees = [];
  let tasksByIdx = new Map();
  function personButton(employee) {
    const task = tasksByIdx.get(Number(employee.idx));
    const status = task ? (statusLabels[task.status] || task.status) : "Siap bekerja";
    return `<button class="zore-org-person" type="button" data-employee-idx="${Number(employee.idx)}" aria-pressed="false"><strong>${escape(employee.name)}</strong><small>${escape(displayRole(employee))} · ${escape(status)}</small></button>`;
  }
  function render() {
    if (!employees.length) { tree.textContent = "Belum ada data karyawan pada akun ini."; return; }
    const ceo = employees.find(e => Number(e.idx) === 0);
    const manager = employees.find(e => Number(e.idx) === 1);
    const others = employees.filter(e => ![0,1].includes(Number(e.idx)));
    const groups = new Map();
    for (const employee of others) {
      const key = teamFor(displayRole(employee));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(employee);
    }
    tree.innerHTML = `
      <div class="zore-org-lead">${ceo ? personButton(ceo) : ""}</div>
      <div class="zore-org-lead">${manager ? personButton(manager) : ""}</div>
      <div class="zore-org-branches">${[...groups.entries()].map(([name,members]) => `<section class="zore-org-team"><h3>${escape(name)} · ${members.length}</h3>${members.map(personButton).join("")}</section>`).join("")}</div>`;
    tree.querySelectorAll("[data-employee-idx]").forEach(button => button.addEventListener("click", () => {
      tree.querySelectorAll("[data-employee-idx]").forEach(item => item.setAttribute("aria-pressed", String(item === button)));
      const employee = employees.find(e => Number(e.idx) === Number(button.dataset.employeeIdx));
      const task = tasksByIdx.get(Number(employee.idx));
      detail.hidden = false;
      detail.innerHTML = `<h3>${escape(employee.name)}</h3><p><strong>Jabatan:</strong> ${escape(displayRole(employee))}</p><p><strong>Unit:</strong> ${escape(Number(employee.idx)===0?"Direksi":Number(employee.idx)===1?"Manajemen Operasional":teamFor(employee.role))}</p><p><strong>Status:</strong> ${escape(task ? statusLabels[task.status] || task.status : "Siap bekerja")}</p><p><strong>Tugas:</strong> ${escape(task?.title || "Belum ada tugas aktif")}</p><p class="zore-org-note">Klik nama lain untuk melihat detail karyawan tersebut.</p>`;
    }));
    const total = employees.length;
    const active = [...tasksByIdx.values()].filter(t => t.status === "in_progress").length;
    panel.querySelector(".zore-org-note").textContent = `Bagan operasional ${total} karyawan · ${active} sedang bekerja. Pilih nama untuk melihat jabatan, status, dan tugas aktif. Susunan tim dikelompokkan menurut jabatan yang tersimpan di database.`;
  }
  async function load() {
    tree.textContent = "Memuat data karyawan dari Supabase…";
    try {
      const {data:auth,error:authError} = await supabase.auth.getUser();
      if (authError || !auth?.user) throw new Error("Sesi login tidak ditemukan. Masuk melalui dashboard lalu buka kembali kantor virtual.");
      const ownerId = auth.user.id;
      const [staffResult, taskResult] = await Promise.all([
        supabase.from("office_employees").select("idx,name,role").eq("owner_id",ownerId).order("idx"),
        supabase.from("office_tasks").select("employee_idx,title,status,updated_at").eq("owner_id",ownerId).in("status",["queued","in_progress","submitted","revision","failed"]).order("updated_at",{ascending:false}).limit(100)
      ]);
      if (staffResult.error) throw staffResult.error;
      if (taskResult.error) throw taskResult.error;
      employees = staffResult.data || [];
      tasksByIdx = new Map();
      for (const task of taskResult.data || []) if (!tasksByIdx.has(Number(task.employee_idx))) tasksByIdx.set(Number(task.employee_idx),task);
      render();
    } catch (error) {
      tree.textContent = "Tidak dapat memuat struktur: " + (error?.message || String(error));
    }
  }
  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded",String(open));
    if (open && !employees.length) load();
  }
  toggle.addEventListener("click",() => setOpen(panel.hidden));
  close.addEventListener("click",() => setOpen(false));
  supabase.auth.onAuthStateChange(event => { if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") load(); });
  supabase.channel("zore-org-chart-live")
    .on("postgres_changes",{event:"*",schema:"public",table:"office_employees"},() => { if(!panel.hidden) load(); })
    .on("postgres_changes",{event:"*",schema:"public",table:"office_tasks"},() => { if(!panel.hidden) load(); })
    .subscribe();
}
