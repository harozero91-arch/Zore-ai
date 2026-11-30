/**
 * ZORE AI — strict free-only creative provider policy.
 * No paid API, credit purchase, subscription, billing fallback, or automatic charge.
 * This module intentionally does not call third-party generation APIs.
 */
export const CREATIVE_COST_POLICY = Object.freeze({
  mode: "free-only",
  allowPaidProviders: false,
  allowCreditPurchase: false,
  allowAutomaticBilling: false,
  providers: Object.freeze({
    picsart: Object.freeze({ enabled: false, reason: "Picsart API tidak diaktifkan karena penggunaan API/kredit berpotensi berbayar." }),
    runway: Object.freeze({ enabled: false, reason: "Penyedia hosted berbayar tidak diaktifkan." }),
    fal: Object.freeze({ enabled: false, reason: "Penyedia hosted berbayar tidak diaktifkan." }),
    local: Object.freeze({ enabled: true, reason: "Aplikasi gratis/open-source yang dijalankan di perangkat sendiri." })
  })
});

export function assertFreeCreativeProvider(provider) {
  const key = String(provider || "").trim().toLowerCase();
  const config = CREATIVE_COST_POLICY.providers[key];
  if (!config || !config.enabled || !CREATIVE_COST_POLICY.allowPaidProviders) {
    throw new Error("ZORE AI FREE-ONLY: penyedia ini dinonaktifkan. Tidak ada pembayaran atau pembelian kredit yang diizinkan.");
  }
  return config;
}

export function chooseCreativeProvider({ localAvailable = false } = {}) {
  if (localAvailable) return { provider: "local", mode: "free-only" };
  return { provider: "manual-free-tools", mode: "free-only", requiresLocalSetup: true };
}

export function renderFreeCreativeTools() {
  return `<section class="free-tools-panel" id="free-creative-tools" aria-labelledby="free-tools-title">
    <div class="section-heading"><div><span>ZERO-COST POLICY · ZORE AI</span><h2 id="free-tools-title">Studio kreatif gratis</h2></div><span class="free-tools-status">BEBAS BIAYA</span></div>
    <p class="free-tools-lead">ZORE AI hanya memakai aplikasi gratis/open-source. Tidak ada API berbayar, pembelian kredit, langganan, atau pembayaran otomatis.</p>
    <div class="free-tools-grid">
      <article><strong>Blender</strong><p>Model 3D, animasi, rigging, lighting, dan render.</p><a href="https://www.blender.org/download/" target="_blank" rel="noopener noreferrer">Unduh gratis ↗</a></article>
      <article><strong>Krita</strong><p>Ilustrasi karakter, background, paint-over, dan cleanup.</p><a href="https://krita.org/en/download/" target="_blank" rel="noopener noreferrer">Unduh gratis ↗</a></article>
      <article><strong>GIMP</strong><p>Editing gambar, komposisi, retouch, dan aset grafis.</p><a href="https://www.gimp.org/downloads/" target="_blank" rel="noopener noreferrer">Unduh gratis ↗</a></article>
      <article><strong>Inkscape</strong><p>Desain vektor, ikon, logo, dan grafis SVG.</p><a href="https://inkscape.org/release/" target="_blank" rel="noopener noreferrer">Unduh gratis ↗</a></article>
      <article><strong>Storyboarder</strong><p>Storyboard panel dan animatic untuk perencanaan adegan.</p><a href="https://wonderunit.com/storyboarder/" target="_blank" rel="noopener noreferrer">Unduh gratis ↗</a></article>
      <article><strong>ComfyUI (lokal)</strong><p>Alur generasi AI lokal; perlu instalasi, model, dan perangkat keras yang memadai.</p><a href="https://github.com/comfyanonymous/ComfyUI" target="_blank" rel="noopener noreferrer">Panduan open-source ↗</a></article>
    </div>
    <div class="free-tools-blocked"><strong>Picsart AI Playground: NONAKTIF</strong><span>Integrasi API dan penggunaan kredit diblokir. Picsart tidak akan dipanggil dari ZORE AI dan tidak akan ada biaya yang ditagihkan melalui aplikasi ini.</span></div>
    <p class="free-tools-note">Catatan jujur: perangkat lunak di atas gratis digunakan, tetapi menjalankan model AI lokal membutuhkan komputer dan listrik. ZORE AI tidak menjanjikan layanan cloud AI tanpa batas yang belum terbukti gratis.</p>
  </section>`;
}
