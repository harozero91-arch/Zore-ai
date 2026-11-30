// ZORE AI Piper TTS browser runtime. Based on the Piper browser pipeline.
// Piper voice model: Indonesian id_ID-news_tts-medium (Q8), MIT voice model.
const PH_CFG = { pad: "_", bos: "^", eos: "$", interspersePad: true, addBos: true, addEos: true };
const ORT_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.3/dist/";
const PHONEMIZER_BASE = "https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/";
ort.env.wasm.wasmPaths = ORT_BASE;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
let phonemizerPromise;
function getPhonemizer() {
  return phonemizerPromise ??= (async () => {
    let out = [];
    const mod = await createPiperPhonemize({
      print: line => out.push(JSON.parse(line)),
      printErr: line => console.warn("[ZORE Piper phonemizer]", line),
      locateFile: file => PHONEMIZER_BASE + file,
    });
    return {
      phonemize(texts, lang) {
        out = [];
        const rc = mod.callMain(["--espeak_data", "/espeak-ng-data", "--language", lang, "--input", JSON.stringify(texts.map(text => ({ text })))]);
        if (rc !== 0) throw new Error("Piper phonemizer gagal (kode " + rc + ").");
        return out;
      },
    };
  })();
}
async function createEngine(onnxUrl, cfgUrl) {
  const [modelResponse, configResponse] = await Promise.all([fetch(onnxUrl), fetch(cfgUrl)]);
  if (!modelResponse.ok || !configResponse.ok) throw new Error("Model suara Piper Indonesia tidak dapat diunduh.");
  const [modelBuffer, cfg] = await Promise.all([modelResponse.arrayBuffer(), configResponse.json()]);
  const session = await ort.InferenceSession.create(modelBuffer, { executionProviders: ["wasm"] });
  const inf = cfg.inference ?? {};
  const sampleRate = cfg.audio?.sample_rate ?? 22050;
  const lang = cfg.espeak?.voice ?? "id";
  return {
    cfg, sampleRate,
    async infer(ids, speakerId, opts = {}) {
      const feeds = {
        input: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
        input_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
        scales: new ort.Tensor("float32", Float32Array.from([opts.noiseScale ?? inf.noise_scale ?? 0.667, opts.lengthScale ?? inf.length_scale ?? 1, opts.noiseW ?? inf.noise_w ?? 0.8]), [3]),
      };
      if (speakerId != null) feeds.sid = new ort.Tensor("int64", BigInt64Array.from([BigInt(speakerId)]), [1]);
      const { output } = await session.run(feeds);
      return output.data;
    },
    async speak(text, opts = {}) {
      const ph = await getPhonemizer();
      const [{ phoneme_ids: ids }] = ph.phonemize([text], lang);
      const eos = cfg.phoneme_id_map[PH_CFG.eos][0];
      const sentences = []; let current = [];
      for (const id of ids) { current.push(id); if (id === eos) { sentences.push(current); current = []; } }
      if (current.length) sentences.push(current);
      const gap = new Float32Array(Math.round(sampleRate * (opts.sentenceSilence ?? 0.2)));
      const chunks = [];
      for (const sentence of sentences) chunks.push(await this.infer(sentence, opts.speakerId ?? 0, opts), gap);
      const pcm = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
      let offset = 0;
      for (const chunk of chunks) { pcm.set(chunk, offset); offset += chunk.length; }
      return pcm;
    },
    dispose: () => session.release(),
  };
}
function toWav(samples, sampleRate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2), view = new DataView(buffer);
  const write = (offset, value) => [...value].forEach((char, index) => view.setUint8(offset + index, char.charCodeAt(0)));
  write(0, "RIFF"); view.setUint32(4, 36 + samples.length * 2, true); write(8, "WAVE"); write(12, "fmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, "data"); view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i])) * 32767, true);
  return new Blob([buffer], { type: "audio/wav" });
}
window.Piper = { createEngine, getPhonemizer, toWav };
