const VOICE_MODEL = "https://huggingface.co/okasi/piper-indonesian-news-tts-onnx-q8/resolve/main/id_ID-news_tts-medium-q8.onnx";
const VOICE_CONFIG = "https://huggingface.co/rhasspy/piper-voices/resolve/main/id/id_ID/news_tts/medium/id_ID-news_tts-medium.onnx.json";
let runtimePromise = null;
let enginePromise = null;

function loadScript(src, ready) {
  if (ready()) return Promise.resolve();
  const existing = [...document.scripts].find(script => script.src === src);
  if (existing) return new Promise((resolve, reject) => {
    existing.addEventListener("load", resolve, { once: true });
    existing.addEventListener("error", () => reject(new Error("Gagal memuat mesin suara Piper.")), { once: true });
  });
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.onload = resolve;
    script.onerror = () => reject(new Error("Tidak dapat memuat komponen Piper TTS."));
    document.head.appendChild(script);
  });
}

async function getRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      await loadScript("https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/ort.wasm.min.js", () => !!window.ort);
      await loadScript("https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize.js", () => typeof window.createPiperPhonemize === "function");
      await loadScript(new URL("/piper-browser.js", window.location.origin).href, () => !!window.Piper?.createEngine);
      if (!window.Piper?.createEngine) throw new Error("Mesin Piper tidak berhasil diinisialisasi.");
      return window.Piper;
    })().catch(error => { runtimePromise = null; throw error; });
  }
  return runtimePromise;
}

function splitNarration(text, max = 900) {
  const parts = [];
  let rest = String(text || "").trim();
  while (rest.length > max) {
    let cut = rest.lastIndexOf(". ", max);
    if (cut < max * 0.45) cut = rest.lastIndexOf(" ", max);
    if (cut < 1) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

function pcmToBase64(pcm) {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

export async function createPiperFallbackAudio(text, onProgress = () => {}) {
  const Piper = await getRuntime();
  if (!enginePromise) {
    onProgress("Mengunduh model suara Indonesia Piper (sekitar 16 MB, pertama kali)...");
    enginePromise = Piper.createEngine(VOICE_MODEL, VOICE_CONFIG).catch(error => { enginePromise = null; throw error; });
  }
  const engine = await enginePromise;
  const segments = splitNarration(text);
  const silence = new Float32Array(Math.round(engine.sampleRate * 0.22));
  const chunks = [];
  for (let index = 0; index < segments.length; index++) {
    onProgress("Membuat suara cadangan Piper: bagian " + (index + 1) + " dari " + segments.length + "...");
    const audio = await engine.speak(segments[index], { lengthScale: 1.04 });
    if (!audio?.length) throw new Error("Piper tidak menghasilkan audio.");
    chunks.push(audio);
    if (index < segments.length - 1) chunks.push(silence);
  }
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const combined = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.length; }
  const wav = Piper.toWav(combined, engine.sampleRate);
  const audioContext = new AudioContext();
  try {
    const decoded = await audioContext.decodeAudioData(await wav.arrayBuffer());
    const source = decoded.getChannelData(0);
    const targetRate = 24000;
    const targetLength = Math.max(1, Math.round(source.length * targetRate / decoded.sampleRate));
    const pcm = new Int16Array(targetLength);
    for (let i = 0; i < targetLength; i++) {
      const position = i * decoded.sampleRate / targetRate;
      const left = Math.floor(position);
      const right = Math.min(source.length - 1, left + 1);
      const fraction = position - left;
      const sample = source[left] * (1 - fraction) + source[right] * fraction;
      pcm[i] = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    }
    onProgress("Suara Piper siap. Menyusun video MP4...");
    return {
      audio_base64: pcmToBase64(pcm),
      sample_rate: targetRate,
      format: "pcm_s16le",
      voice: "Piper Indonesia news_tts medium Q8",
      provider: "piper-local"
    };
  } finally {
    await audioContext.close().catch(() => {});
  }
}
