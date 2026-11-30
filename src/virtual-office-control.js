import { supabase } from "./supabase.js";

const topbar = document.querySelector(".office-actions");
if (!topbar || !supabase) {
  console.warn("ZORE AI Control Center: toolbar or Supabase client unavailable.");
} else {
  const style = document.createElement("style");
  style.textContent = `
    #zore-ai-center-toggle{min-height:38px;border:1px solid #28617a;border-radius:10px;background:#071a2be8;color:#e5faff;padding:0 11px;font-size:12px;font-weight:700;backdrop-filter:blur(14px)}
    #zore-ai-center{position:fixed;z-index:25;inset:calc(env(safe-area-inset-top,0px) + 62px) 12px calc(env(safe-area-inset-bottom,0px) + 12px);max-width:820px;margin-left:auto;padding:14px;border:1px solid #267d9c;border-radius:16px;background:#061522f7;color:#e5faff;box-shadow:0 18px 55px #0009;backdrop-filter:blur(18px);overflow:auto}
    #zore-ai-center[hidden]{display:none}
    .zai-head{display:flex;align-items:center;justify-content:space-between;gap:10px;position:sticky;top:-14px;z-index:3;background:#061522f7;padding:2px 0 12px}
    .zai-head h2{font-size:16px;color:#67dcff;margin:0}
    .zai-actions{display:flex;gap:7px}
    .zai-actions button{min-height:32px;border:1px solid #28617a;border-radius:9px;background:#0d2638;color:#e5faff;padding:0 10px;font-size:12px}
    .zai-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
    .zai-card{min-width:0;border:1px solid #234b61;border-radius:12px;background:#0a2030;padding:11px}
    .zai-card h3{font-size:11px;color:#83dff8;margin:0 0 7px}
    .zai-value{font-size:19px;font-weight:800;color:#f0fbff;overflow-wrap:anywhere}
    .zai-sub{font-size:10px;line-height:1.5;color:#9bbaca;margin-top:4px}
    .zai-section{margin-top:13px;border:1px solid #234b61;border-radius:12px;background:#091e2d;padding:11px}
    .zai-section h3{font-size:13px;color:#70dcfa;margin:0 0 8px}
    .zai-row{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:8px 0;border-bottom:1px solid #18394c;font-size:11px}
    .zai-row:last-child{border-bottom:0}
    .zai-row strong{font-weight:700}
    .zai-state{color:#a8c9d8;text-align:right;max-width:58%}
    .zai-state.ok{color:#83e0b2}.zai-state.warn{color:#ffd08b}.zai-state.bad{color:#ffad9d}
    .zai-feed{display:grid;gap:7px}
    .zai-feed-item{padding:8px;border-radius:8px;background:#0d2638;font-size:11px;line-height:1.45;color:#d7eaf3}
    .zai-feed-item small{display:block;color:#8eb7ca;margin-top:3px}
    .zai-note{font-size:10px;line-height:1.5;color:#9bbaca;margin:9px 0 0}
    @media(max-width:600px){#zore-ai-center-toggle{min-height:34px;padding:0 8px;font-size:10px}#zore-ai-center{inset:calc(env(safe-area-inset-top,0px) + 52px) 8px calc(env(safe-area-inset-bottom,0px) + 9px);padding:11px}.zai-grid{gap:7px}.zai-card{padding:9px}}
  `;
  document.head.append(style);

  const toggle = document.createElement("button");
  toggle.id = "zore-ai-center-toggle";
  toggle.type = "button";
  toggle.textContent = "Pusat AI";
  toggle.setAttribute("aria-expanded", "false");
  topbar.insertBefore(toggle, document.getElementById("office-camera-reset"));

  const panel = document.createElement("section");
  panel.id = "zore-ai-center";
  panel.hidden = true;
  panel.setAttribute("aria-label", "Pusat kendali AI ZORE");
  panel.innerHTML = `
    <div class="zai-head"><h2>Pusat Kendali AI ZORE</h2><div class="zai-actions"><button type="button" data-refresh>Perbarui</button><button type="button" data-close aria-label="Tutup">×</button></div></div>
    <div class="zai-grid" data-summary><div class="zai-card">Memuat data ZORE…</div></div>
    <section class="zai-section"><h3>Status bot dan mesin AI</h3><div data-systems>Memeriksa konfigurasi…</div></section>
    <section class="zai-section"><h3>Aktivitas karyawan terbaru</h3><div class="zai-feed" data-activity>Memuat aktivitas…</div></section>
    <p class="zai-note">Panel ini hanya membaca data milik akun yang sedang masuk. Status konfigurasi model bukan bukti bahwa layanan inferensi sedang berhasil. OpenBot, Hermes, FLUX, ComfyUI, dan Blender hanya ditandai aktif setelah koneksi atau pengujian nyata berhasil. Panel ini tidak menjalankan tindakan berbayar.</p>`;
  document.body.append(panel);

  const summary = panel.querySelector("[data-summary]");
  const systems = panel.querySelector("[data-systems]");
  const activity = panel.querySelector("[data-activity]");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const when = value => {
    if (!value) return "Waktu tidak tersedia";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "Waktu tidak tersedia" : date.toLocaleString("id-ID");
  };
  const status = (label, tone = "warn") => `<span class="zai-state ${tone}">${esc(label)}</span>`;

  async function load() {
    summary.innerHTML = '<div class="zai-card">Memuat ringkasan…</div>';
    systems.textContent = "Memeriksa konfigurasi…";
    activity.textContent = "Memuat aktivitas…";
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser();
      if (authError || !authData?.user) throw new Error("Sesi masuk tidak ditemukan. Masuk melalui dashboard ZORE AI terlebih dahulu.");
      const ownerId = authData.user.id;
      const [staffRes, profileRes, taskRes, activityRes] = await Promise.all([
        supabase.from("office_employees").select("idx,name,role").eq("owner_id", ownerId).order("idx"),
        supabase.from("office_employee_ai_profiles").select("employee_idx,provider,model,enabled,updated_at").eq("owner_id", ownerId),
        supabase.from("office_tasks").select("id,status,progress_kind,updated_at").eq("owner_id", ownerId).order("updated_at", { ascending: false }).limit(250),
        supabase.from("office_activity").select("employee_idx,kind,message,created_at").eq("owner_id", ownerId).order("created_at", { ascending: false }).limit(12)
      ]);
      for (const result of [staffRes, profileRes, taskRes, activityRes]) if (result.error) throw result.error;

      const staff = staffRes.data || [];
      const profiles = profileRes.data || [];
      const tasks = taskRes.data || [];
      const events = activityRes.data || [];
      const counts = tasks.reduce((acc, task) => { acc[task.status] = (acc[task.status] || 0) + 1; return acc; }, {});
      const enabled = profiles.filter(profile => profile.enabled);
      const providers = new Map();
      for (const profile of enabled) {
        const key = `${profile.provider || "provider tidak diketahui"} / ${profile.model || "model tidak diketahui"}`;
        providers.set(key, (providers.get(key) || 0) + 1);
      }
      const simulated = tasks.filter(task => task.progress_kind === "simulated").length;
      const aiGenerated = tasks.filter(task => task.progress_kind === "ai_generated").length;

      summary.innerHTML = [
        ["Karyawan AI", staff.length, "Data karyawan tersimpan di Supabase"],
        ["Profil model aktif", enabled.length + " / " + profiles.length, "Konfigurasi profil, bukan uji inferensi"],
        ["Tugas berjalan", counts.in_progress || 0, "Dari maksimal 250 tugas terbaru"],
        ["Menunggu / pemeriksaan", (counts.queued || 0) + (counts.submitted || 0), "Antrean/pemeriksaan dari maksimal 250 tugas terbaru"]
      ].map(([title, value, note]) => `<div class="zai-card"><h3>${esc(title)}</h3><div class="zai-value">${esc(value)}</div><div class="zai-sub">${esc(note)}</div></div>`).join("");

      const providerRows = [...providers.entries()].map(([name, count]) =>
        `<div class="zai-row"><strong>${esc(name)}</strong>${status(count + " profil", "ok")}</div>`).join("");
      systems.innerHTML = `
        <div class="zai-row"><strong>Supabase ZORE</strong>${status("Terhubung · sesi akun valid", "ok")}</div>
        <div class="zai-row"><strong>Profil mesin karyawan</strong>${status(enabled.length + " profil aktif dari " + profiles.length, enabled.length ? "ok" : "bad")}</div>
        ${providerRows || '<div class="zai-row"><strong>Provider</strong>' + status("Belum ada profil aktif", "bad") + '</div>'}
        <div class="zai-row"><strong>OpenBot workspace</strong>${status("Belum dipasang / belum terhubung", "warn")}</div>
        <div class="zai-row"><strong>Hermes / GroqCloud</strong>${status("Integrasi perlu uji end-to-end; belum dinyatakan aktif", "warn")}</div>
        <div class="zai-row"><strong>FLUX / ComfyUI</strong>${status("Koneksi dan hasil generasi belum diverifikasi", "warn")}</div>
        <div class="zai-row"><strong>Blender / render 3D</strong>${status("Worker dan hasil render perlu validasi per tugas", "warn")}</div>
        <div class="zai-row"><strong>Progress tugas</strong>${status(aiGenerated + " AI-generated · " + simulated + " simulated", "warn")}</div>`;

      const names = new Map(staff.map(employee => [Number(employee.idx), employee.name]));
      activity.innerHTML = events.length ? events.map(event =>
        `<div class="zai-feed-item">${esc(event.message || event.kind || "Aktivitas tanpa keterangan")}<small>${esc(names.get(Number(event.employee_idx)) || "Sistem ZORE")} · ${esc(event.kind || "aktivitas")} · ${esc(when(event.created_at))}</small></div>`
      ).join("") : '<div class="zai-feed-item">Belum ada aktivitas yang tercatat.</div>';
    } catch (error) {
      summary.innerHTML = `<div class="zai-card"><h3>Data belum tersedia</h3><div class="zai-sub">${esc(error?.message || String(error))}</div></div>`;
      systems.textContent = "Status sistem tidak dapat diverifikasi.";
      activity.textContent = "Aktivitas tidak dapat dimuat.";
    }
  }

  function setOpen(open) {
    panel.hidden = !open;
    toggle.setAttribute("aria-expanded", String(open));
    if (open) load();
  }
  toggle.addEventListener("click", () => setOpen(panel.hidden));
  panel.querySelector("[data-close]").addEventListener("click", () => setOpen(false));
  panel.querySelector("[data-refresh]").addEventListener("click", load);
  supabase.auth.onAuthStateChange(event => {
    if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") if (!panel.hidden) load();
  });
  supabase.channel("zore-ai-control-center-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "office_activity" }, () => { if (!panel.hidden) load(); })
    .on("postgres_changes", { event: "*", schema: "public", table: "office_tasks" }, () => { if (!panel.hidden) load(); })
    .on("postgres_changes", { event: "*", schema: "public", table: "office_employee_ai_profiles" }, () => { if (!panel.hidden) load(); })
    .subscribe();
}
