/**
 * ZORE production presets.
 * Cinematic is the default technical target for Blender 3D tasks.
 * ZORE workers generate source/configuration only; rendering stays external.
 */
export const ZORE_CINEMATIC_PRESET = Object.freeze({
  id: "cinematic",
  name: "Cinematic",
  resolution: Object.freeze({ width: 1920, height: 1080, percentage: 100 }),
  aspectRatio: "16:9",
  frameRate: 24,
  renderEngine: "BLENDER_EEVEE_NEXT",
  renderEngineFallback: "BLENDER_EEVEE",
  quality: "high",
  antiAliasing: "enabled",
  ambientOcclusion: "enabled_when_supported",
  bloomGlow: "subtle_when_supported",
  shadowQuality: "high_when_supported",
  colorManagement: "AgX",
  motionBlur: "when_motion_requires",
  depthOfField: "when_shot_requires",
  masterOutput: "PNG_SEQUENCE",
  externalVideoCodec: "H.264",
});

export function isBlender3DProduction(task: { title?: string; instructions?: string }) {
  const text = String(task.title ?? "") + " " + String(task.instructions ?? "");
  return /\\b3d\\b|blender|model(?:ing)?\\s+3d|scene\\s+3d|animasi\\s+3d|3d\\s+animation|render\\s+3d/i.test(text);
}

export function cinematicPresetInstruction(task: { title?: string; instructions?: string }) {
  if (!isBlender3DProduction(task)) return "";
  return "\\n\\nZORE CINEMATIC PRODUCTION PRESET — DEFAULT WAJIB UNTUK TUGAS 3D/BLENDER\\n" +
    "Gunakan konfigurasi terpusat berikut sebagai target source proyek:\\n" +
    JSON.stringify(ZORE_CINEMATIC_PRESET, null, 2) +
    "\\n\\nAturan implementasi:\\n" +
    "- Sertakan production-config.json dengan nilai preset ini sebagai satu sumber konfigurasi proyek.\\n" +
    "- Dalam Blender Python, atur resolution_x=1920, resolution_y=1080, resolution_percentage=100, fps=24, fps_base=1.0, dan color management AgX bila tersedia.\\n" +
    "- Gunakan Eevee: pilih BLENDER_EEVEE_NEXT bila tersedia; jika tidak, gunakan BLENDER_EEVEE. Periksa engine yang tersedia; jangan diam-diam beralih ke Cycles.\\n" +
    "- Aktifkan anti-aliasing, ambient occlusion, kualitas bayangan tinggi, dan glow/bloom halus hanya melalui API yang benar-benar tersedia pada versi Blender target. Gunakan hasattr/try-catch dan catat fitur yang tidak didukung; jangan menulis properti fiktif.\\n" +
    "- Gunakan motion blur dan depth of field hanya jika sesuai kebutuhan shot.\\n" +
    "- Tetapkan PNG sequence sebagai master output. Jika brief meminta MP4, sertakan petunjuk encoding H.264 untuk dijalankan pemilik secara eksternal setelah render. ZORE tidak menjalankan Blender, render, FFmpeg, encoding, atau workflow video.\\n" +
    "- Semua script harus membaca production-config.json atau memakai nilai yang sama secara konsisten.\\n" +
    "- Jangan mengklaim file .blend, PNG, atau MP4 telah dibuat. Serahkan source lengkap, konfigurasi, dependensi, dan instruksi menjalankan secara eksternal.\\n" +
    "- Laporkan versi Blender target dan fitur yang memerlukan penyesuaian versi.";
}
