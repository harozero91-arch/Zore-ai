const FUNCTION_NAME = "comfyui-visual-engine";
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));

export function initComfyUIVisualEngine({ supabase, employees = [] } = {}) {
  if (!supabase) return;
  let activePromptId = null;
  let pollTimer = null;
  const observer = new MutationObserver(() => mount());
  observer.observe(document.body, { childList: true, subtree: true });
  mount();

  function mount() {
    const host = document.querySelector(".google-tools-panel");
    if (!host || document.querySelector("#zore-comfyui-panel")) return;
    const panel = document.createElement("section");
    panel.id = "zore-comfyui-panel";
    panel.className = "google-tools-panel zore-comfyui-panel";
    panel.innerHTML = `
      <div class="section-heading"><div><span>AI VISUAL PRODUCTION</span><h2>ComfyUI + FLUX Studio</h2></div><span>GPU WORKER</span></div>
      <p class="google-tools-intro">Karyawan ZORE dapat mengubah brief menjadi konsep karakter, latar, ilustrasi, dan aset storyboard. Permintaan dikirim ke mesin ComfyUI yang dikonfigurasi pemilik; kunci API tetap berada di server.</p>
      <div class="comfyui-form">
        <label for="zore-comfy-employee">Karyawan / pengarah visual</label>
        <select id="zore-comfy-employee"><option value="">Tim kreatif ZORE AI</option>${employees.filter(e=>[3,4,5,6,8].includes(Number(e.idx))).map(e=>`<option value="${esc(e.name)}">${esc(e.name)} — ${esc(e.title)}</option>`).join("")}</select>
        <label for="zore-comfy-prompt">Deskripsi visual</label>
        <textarea id="zore-comfy-prompt" rows="4" maxlength="4000" placeholder="Contoh: karakter robot kecil biru, desain 3D sinematik, tampak depan, latar studio sederhana..."></textarea>
        <div class="comfyui-actions"><button type="button" class="primary" id="zore-comfy-generate">Buat melalui ComfyUI</button><button type="button" class="primary" id="zore-hf-generate">Buat melalui Hugging Face ZeroGPU</button><span id="zore-comfy-status" role="status">Menunggu koneksi mesin GPU.</span></div>
      </div>
      <div id="zore-comfy-result" class="comfyui-result" aria-live="polite"></div>
      <p class="google-tools-note">Catatan: GPU ComfyUI bukan bagian dari Vercel. Pemilik perlu menghubungkan URL server ComfyUI dan workflow API FLUX melalui secret Supabase. Tanpa konfigurasi tersebut, tombol akan menampilkan pesan setup, bukan membuat gambar palsu.</p>`;
    host.insertAdjacentElement("afterend", panel);
    panel.querySelector("#zore-comfy-generate").addEventListener("click", generate);
    panel.querySelector("#zore-hf-generate").addEventListener("click", generateWithHuggingFace);
  }

  async function invoke(body) {
    const { data, error } = await supabase.functions.invoke(FUNCTION_NAME, { body });
    if (error) throw new Error(error.message || "Koneksi ke mesin visual gagal.");
    if (!data?.ok) throw new Error(data?.error || "Mesin visual belum siap.");
    return data;
  }

  async function generateWithHuggingFace() {
    const button = document.querySelector("#zore-hf-generate");
    const status = document.querySelector("#zore-comfy-status");
    const output = document.querySelector("#zore-comfy-result");
    const prompt = document.querySelector("#zore-comfy-prompt")?.value.trim();
    if (!prompt) { status.textContent = "Isi deskripsi visual terlebih dahulu."; return; }
    button.disabled = true;
    status.textContent = "Mengirim brief ke Hugging Face ZeroGPU...";
    output.replaceChildren();
    try {
      const { data, error } = await supabase.functions.invoke("hf-flux-visual-engine", { body: { action: "generate", prompt } });
      if (error) throw new Error(error.message || "Koneksi ke Hugging Face gagal.");
      if (!data?.ok) throw new Error(data?.error || "Hugging Face belum siap.");
      const image = document.createElement("img");
      image.alt = "Hasil gambar FLUX dari Hugging Face ZeroGPU";
      image.src = "data:" + (data.mime_type || "image/png") + ";base64," + data.image_base64;
      const caption = document.createElement("p");
      caption.textContent = "Gambar selesai dibuat melalui Hugging Face ZeroGPU.";
      const save = document.createElement("a");
      save.href = image.src;
      save.download = "zore-flux-hf-" + Date.now() + ".png";
      save.textContent = "Unduh gambar";
      output.replaceChildren(image, caption, save);
      status.textContent = "Produksi gambar Hugging Face selesai.";
    } catch (error) {
      status.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }

  async function generate() {
    const button = document.querySelector("#zore-comfy-generate");
    const status = document.querySelector("#zore-comfy-status");
    const output = document.querySelector("#zore-comfy-result");
    const prompt = document.querySelector("#zore-comfy-prompt")?.value.trim();
    const employee = document.querySelector("#zore-comfy-employee")?.value || "Tim kreatif ZORE AI";
    if (!prompt) { status.textContent = "Isi deskripsi visual terlebih dahulu."; return; }
    button.disabled = true;
    status.textContent = "Mengirim brief ke ComfyUI...";
    output.replaceChildren();
    try {
      const started = await invoke({ action: "start", prompt, employee });
      activePromptId = started.prompt_id;
      status.textContent = "GPU sedang membuat gambar. ID: " + activePromptId;
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(checkStatus, 4500);
      await checkStatus();
    } catch (error) {
      status.textContent = error.message;
      button.disabled = false;
    }
  }

  async function checkStatus() {
    if (!activePromptId) return;
    const status = document.querySelector("#zore-comfy-status");
    const button = document.querySelector("#zore-comfy-generate");
    try {
      const result = await invoke({ action: "status", prompt_id: activePromptId });
      if (result.state === "running") { status.textContent = "ComfyUI sedang memproses gambar..."; return; }
      if (result.state === "pending") { status.textContent = "Menunggu antrean GPU..."; return; }
      if (result.state === "failed") throw new Error(result.error || "Workflow ComfyUI gagal.");
      if (result.state === "completed" && result.image_base64) {
        const image = document.createElement("img");
        image.alt = "Hasil gambar FLUX dari ComfyUI";
        image.src = "data:" + (result.mime_type || "image/png") + ";base64," + result.image_base64;
        const caption = document.createElement("p");
        caption.textContent = "Gambar selesai dibuat oleh ComfyUI. Prompt: " + result.prompt;
        const save = document.createElement("a");
        save.href = image.src; save.download = "zore-flux-" + Date.now() + ".png"; save.textContent = "Unduh gambar";
        const output = document.querySelector("#zore-comfy-result");
        output.replaceChildren(image, caption, save);
        status.textContent = "Produksi gambar selesai.";
        activePromptId = null;
        clearInterval(pollTimer); pollTimer = null;
        button.disabled = false;
      }
    } catch (error) {
      status.textContent = error.message;
      activePromptId = null;
      clearInterval(pollTimer); pollTimer = null;
      button.disabled = false;
    }
  }
}
