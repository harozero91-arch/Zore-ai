import { supabase } from "./supabase.js";

const STYLE_ID = "zore-knowledge-hub-style";
const SECTION_ID = "zore-knowledge-hub";
let cachedRecords = [];
let activeFilter = "all";
let searchTerm = "";
let loading = false;

const styles = `
#${SECTION_ID}{margin:34px 0;padding:clamp(18px,3vw,30px);border:1px solid rgba(198,161,91,.35);border-radius:22px;background:linear-gradient(145deg,rgba(42,32,23,.96),rgba(24,21,19,.96));color:#f3e9d7;scroll-margin-top:24px}
#${SECTION_ID} .kh-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
#${SECTION_ID} .kh-kicker{font-size:11px;letter-spacing:.16em;color:#c6a15b;font-weight:800}
#${SECTION_ID} h2{margin:7px 0;font-size:clamp(22px,3vw,30px)}
#${SECTION_ID} .kh-desc{color:#b7a58b;max-width:680px;line-height:1.65;margin:8px 0 18px}
#${SECTION_ID} .kh-actions{display:flex;gap:9px;flex-wrap:wrap}
#${SECTION_ID} button,#${SECTION_ID} input{font:inherit}
#${SECTION_ID} button{cursor:pointer}
#${SECTION_ID} .kh-refresh{border:1px solid #80643b;border-radius:10px;padding:10px 14px;background:#352719;color:#f3e9d7}
#${SECTION_ID} .kh-search{width:100%;padding:13px 15px;border:1px solid #80643b;border-radius:12px;background:#17130f;color:#fff;outline-offset:2px}
#${SECTION_ID} .kh-filters{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}
#${SECTION_ID} .kh-filter{padding:8px 12px;border:1px solid #665034;border-radius:999px;background:transparent;color:#d8c8ad}
#${SECTION_ID} .kh-filter[aria-pressed=true]{background:#c6a15b;color:#21170f;border-color:#c6a15b;font-weight:800}
#${SECTION_ID} .kh-stats{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0 18px}
#${SECTION_ID} .kh-stat{padding:10px 13px;border:1px solid rgba(198,161,91,.2);border-radius:12px;background:rgba(0,0,0,.16);min-width:100px}
#${SECTION_ID} .kh-stat strong{display:block;font-size:20px;color:#e3bd77}
#${SECTION_ID} .kh-stat span{font-size:11px;color:#b7a58b}
#${SECTION_ID} .kh-list{display:grid;gap:10px}
#${SECTION_ID} .kh-card{border:1px solid rgba(198,161,91,.22);border-radius:14px;background:rgba(0,0,0,.16);overflow:hidden}
#${SECTION_ID} .kh-card summary{list-style:none;cursor:pointer;padding:15px;display:flex;gap:12px;align-items:flex-start}
#${SECTION_ID} .kh-card summary::-webkit-details-marker{display:none}
#${SECTION_ID} .kh-type{flex:0 0 auto;font-size:10px;letter-spacing:.08em;font-weight:800;color:#e3bd77;border:1px solid rgba(198,161,91,.35);padding:5px 7px;border-radius:7px}
#${SECTION_ID} .kh-card-title{font-weight:750;line-height:1.4}
#${SECTION_ID} .kh-meta{display:block;margin-top:5px;color:#b7a58b;font-size:11px}
#${SECTION_ID} .kh-body{padding:0 15px 16px;color:#e2d5c2;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px}
#${SECTION_ID} .kh-empty{padding:24px;text-align:center;color:#b7a58b;border:1px dashed #80643b;border-radius:12px}
#${SECTION_ID} .kh-error{color:#ffb4a9}
@media(max-width:600px){#${SECTION_ID} .kh-card summary{padding:12px}#${SECTION_ID} .kh-type{font-size:9px}#${SECTION_ID} .kh-stat{flex:1}}
`;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text ?? "");
  return node;
}

function dateLabel(value) {
  if (!value) return "Tanggal tidak tersedia";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Tanggal tidak tersedia" : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" });
}

function makeRecord(type, title, body, date, meta = "") {
  const clean = String(body ?? "").trim();
  if (!title && !clean) return null;
  return { type, title: String(title || "Dokumen tanpa judul"), body: clean || "Belum ada isi yang tersimpan.", date: date || null, meta };
}

function buildRecords(tasks, results, reports, activity) {
  const taskMap = new Map((tasks || []).map(task => [String(task.id), task]));
  const records = [];
  for (const task of tasks || []) {
    records.push(makeRecord("TUGAS", task.title, [
      "Status: " + (task.status || "—"),
      "",
      "Instruksi:",
      task.instructions || "Tidak ada instruksi tersimpan."
    ].join("\n"), task.updated_at || task.created_at, "Karyawan #" + (task.employee_idx ?? "—")));
  }
  for (const result of results || []) {
    const task = taskMap.get(String(result.task_id));
    records.push(makeRecord("HASIL AI", task?.title || "Hasil pekerjaan AI", [
      "Versi: " + (result.version ?? "—"),
      "Model: " + (result.model || "—"),
      "Status build: " + (result.build_status || "—"),
      "File: " + (result.file_name || "Tidak ada file lampiran"),
      "",
      result.content || "Konten hasil belum tersedia."
    ].join("\n"), result.created_at, "Versi " + (result.version ?? "—")));
  }
  for (const report of reports || []) {
    const task = taskMap.get(String(report.task_id));
    records.push(makeRecord("LAPORAN", task?.title || report.kind || "Laporan karyawan", [
      report.final_summary ? "Ringkasan akhir:\n" + report.final_summary : "",
      report.recommendation ? "\nRekomendasi:\n" + report.recommendation : "",
      report.blockers ? "\nHambatan:\n" + (typeof report.blockers === "string" ? report.blockers : JSON.stringify(report.blockers, null, 2)) : "",
      report.interim ? "\nCatatan sementara:\n" + (typeof report.interim === "string" ? report.interim : JSON.stringify(report.interim, null, 2)) : "",
      "\nStatus: " + (report.status || "—") + " · Progres: " + (report.progress ?? "—")
    ].filter(Boolean).join("\n"), report.created_at || report.report_date, report.kind || "Laporan karyawan"));
  }
  for (const item of activity || []) {
    records.push(makeRecord("AKTIVITAS", item.message || item.kind || "Aktivitas tim", item.message || item.kind, item.created_at, "Karyawan #" + (item.employee_idx ?? "—")));
  }
  return records.filter(Boolean).sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
}

function filteredRecords() {
  const query = searchTerm.toLocaleLowerCase("id-ID");
  return cachedRecords.filter(record => {
    const categoryMatch = activeFilter === "all" || record.type === activeFilter;
    const text = (record.title + " " + record.body + " " + record.meta).toLocaleLowerCase("id-ID");
    return categoryMatch && (!query || text.includes(query));
  });
}

function renderList(list) {
  const host = document.querySelector("#" + SECTION_ID + " .kh-list");
  if (!host) return;
  host.replaceChildren();
  const records = filteredRecords();
  if (!records.length) {
    host.append(el("div", "kh-empty", searchTerm ? "Tidak ada dokumen yang cocok dengan pencarian." : "Belum ada dokumentasi yang tersedia."));
    return;
  }
  for (const record of records.slice(0, 100)) {
    const card = el("details", "kh-card");
    const summary = document.createElement("summary");
    summary.append(el("span", "kh-type", record.type));
    const heading = document.createElement("span");
    heading.style.flex = "1";
    heading.append(el("span", "kh-card-title", record.title));
    heading.append(el("small", "kh-meta", dateLabel(record.date) + (record.meta ? " · " + record.meta : "")));
    summary.append(heading);
    card.append(summary);
    card.append(el("div", "kh-body", record.body.slice(0, 18000)));
    host.append(card);
  }
  if (records.length > 100) host.append(el("p", "kh-meta", "Menampilkan 100 dari " + records.length + " dokumen terbaru."));
}

function updateStats() {
  const host = document.querySelector("#" + SECTION_ID + " .kh-stats");
  if (!host) return;
  host.replaceChildren();
  const counts = [
    ["TOTAL", cachedRecords.length],
    ["TUGAS", cachedRecords.filter(x => x.type === "TUGAS").length],
    ["HASIL AI", cachedRecords.filter(x => x.type === "HASIL AI").length],
    ["LAPORAN", cachedRecords.filter(x => x.type === "LAPORAN").length]
  ];
  for (const [label, count] of counts) {
    const stat = el("div", "kh-stat");
    stat.append(el("strong", "", count), el("span", "", label));
    host.append(stat);
  }
}

function setLoading(value) {
  loading = value;
  const button = document.querySelector("#" + SECTION_ID + " .kh-refresh");
  if (button) {
    button.disabled = value;
    button.textContent = value ? "Memuat…" : "Perbarui dokumentasi";
  }
}

async function loadKnowledge() {
  if (loading) return;
  if (!supabase) {
    const host = document.querySelector("#" + SECTION_ID + " .kh-list");
    if (host) host.replaceChildren(el("p", "kh-empty kh-error", "Koneksi database belum tersedia."));
    return;
  }
  setLoading(true);
  const requests = await Promise.all([
    supabase.from("office_tasks").select("id,title,instructions,status,employee_idx,created_at,updated_at").order("updated_at", { ascending: false }).limit(80),
    supabase.from("office_task_results").select("id,task_id,version,content,model,created_at,file_name,build_status").order("created_at", { ascending: false }).limit(50),
    supabase.from("employee_reports").select("task_id,kind,report_date,status,progress,interim,blockers,recommendation,final_summary,created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("office_activity").select("kind,message,created_at,employee_idx,task_id").order("created_at", { ascending: false }).limit(60)
  ]);
  const errors = requests.filter(result => result.error);
  if (errors.length === requests.length) {
    const host = document.querySelector("#" + SECTION_ID + " .kh-list");
    if (host) host.replaceChildren(el("p", "kh-empty kh-error", "Dokumentasi gagal dimuat. Periksa koneksi dan izin database, lalu tekan Perbarui."));
    setLoading(false);
    return;
  }
  cachedRecords = buildRecords(
    requests[0].data || [],
    requests[1].data || [],
    requests[2].data || [],
    requests[3].data || []
  );
  updateStats();
  renderList();
  const note = document.querySelector("#" + SECTION_ID + " .kh-status");
  if (note) note.textContent = errors.length ? "Sebagian sumber belum dapat dibaca; data yang tersedia tetap ditampilkan." : "Diperbarui otomatis dari data kerja ZORE AI · tidak membuat salinan database baru.";
  setLoading(false);
}

function mountKnowledgeHub() {
  const home = document.querySelector("#home");
  if (!home || document.getElementById(SECTION_ID)) return;
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = styles;
    document.head.append(style);
  }
  const nav = document.querySelector(".quick-nav");
  if (nav && !nav.querySelector('[href="#' + SECTION_ID + '"]')) {
    const link = el("a", "", "Pusat Pengetahuan");
    link.href = "#" + SECTION_ID;
    nav.append(link);
  }
  const section = el("section");
  section.id = SECTION_ID;
  const head = el("div", "kh-head");
  const titleBlock = document.createElement("div");
  titleBlock.append(el("span", "kh-kicker", "ZORE AI KNOWLEDGE CENTER"));
  titleBlock.append(el("h2", "", "Pusat Pengetahuan"));
  titleBlock.append(el("p", "kh-desc", "Dokumentasi otomatis dari tugas, hasil AI, laporan, dan aktivitas karyawan. Cari kembali keputusan dan hasil kerja tanpa memindahkan data ke layanan lain."));
  head.append(titleBlock);
  const actions = el("div", "kh-actions");
  const refresh = el("button", "kh-refresh", "Perbarui dokumentasi");
  refresh.type = "button";
  refresh.addEventListener("click", loadKnowledge);
  actions.append(refresh);
  head.append(actions);
  section.append(head);
  const search = el("input", "kh-search");
  search.type = "search";
  search.placeholder = "Cari judul, instruksi, hasil kerja, rekomendasi…";
  search.setAttribute("aria-label", "Cari dokumentasi ZORE AI");
  search.addEventListener("input", () => { searchTerm = search.value; renderList(); });
  section.append(search);
  const filters = el("div", "kh-filters");
  for (const [id, label] of [["all","Semua"],["TUGAS","Tugas"],["HASIL AI","Hasil AI"],["LAPORAN","Laporan"],["AKTIVITAS","Aktivitas"]]) {
    const button = el("button", "kh-filter", label);
    button.type = "button";
    button.dataset.filter = id;
    button.setAttribute("aria-pressed", id === activeFilter);
    button.addEventListener("click", () => {
      activeFilter = id;
      filters.querySelectorAll("button").forEach(item => item.setAttribute("aria-pressed", String(item.dataset.filter === activeFilter)));
      renderList();
    });
    filters.append(button);
  }
  section.append(filters);
  section.append(el("div", "kh-stats"));
  section.append(el("p", "kh-meta kh-status", "Menghubungkan dokumentasi dengan data kerja…"));
  section.append(el("div", "kh-list"));
  const activity = home.querySelector(".activity-feed");
  if (activity) activity.insertAdjacentElement("afterend", section);
  else home.append(section);
  updateStats();
  renderList();
  void loadKnowledge();
}

const observer = new MutationObserver(() => mountKnowledgeHub());
observer.observe(document.documentElement, { childList: true, subtree: true });
mountKnowledgeHub();
