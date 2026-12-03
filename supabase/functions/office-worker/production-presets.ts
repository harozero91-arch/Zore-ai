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
  return /\b3d\b|blender|model(?:ing)?\s+3d|scene\s+3d|animasi\s+3d|3d\s+animation|render\s+3d/i.test(text);
}

export function cinematicPresetInstruction(task: { title?: string; instructions?: string }) {
  if (!isBlender3DProduction(task)) return "";
  return "\n\nZORE CINEMATIC PRODUCTION PRESET — DEFAULT WAJIB UNTUK TUGAS 3D/BLENDER\n" +
    "Gunakan konfigurasi terpusat berikut sebagai target source proyek:\n" +
    JSON.stringify(ZORE_CINEMATIC_PRESET, null, 2) +
    "\n\nAturan implementasi:\n" +
    "- Sertakan production-config.json dengan nilai preset ini sebagai satu sumber konfigurasi proyek.\n" +
    "- Dalam Blender Python, atur resolution_x=1920, resolution_y=1080, resolution_percentage=100, fps=24, fps_base=1.0, dan color management AgX bila tersedia.\n" +
    "- Gunakan Eevee: pilih BLENDER_EEVEE_NEXT bila tersedia; jika tidak, gunakan BLENDER_EEVEE. Periksa engine yang tersedia; jangan diam-diam beralih ke Cycles.\n" +
    "- Aktifkan anti-aliasing, ambient occlusion, kualitas bayangan tinggi, dan glow/bloom halus hanya melalui API yang benar-benar tersedia pada versi Blender target. Gunakan hasattr/try-catch dan catat fitur yang tidak didukung; jangan menulis properti fiktif.\n" +
    "- Gunakan motion blur dan depth of field hanya jika sesuai kebutuhan shot.\n" +
    "- Tetapkan PNG sequence sebagai master output. Jika brief meminta MP4, sertakan petunjuk encoding H.264 untuk dijalankan pemilik secara eksternal setelah render. ZORE tidak menjalankan Blender, render, FFmpeg, encoding, atau workflow video.\n" +
    "- Semua script harus membaca production-config.json atau memakai nilai yang sama secara konsisten.\n" +
    "- Jangan mengklaim file .blend, PNG, atau MP4 telah dibuat. Serahkan source lengkap, konfigurasi, dependensi, dan instruksi menjalankan secara eksternal.\n" +
    "- Laporkan versi Blender target dan fitur yang memerlukan penyesuaian versi.\n" +
    "\nSTANDAR LIVING ENVIRONMENT & CINEMATIC ATMOSPHERE — WAJIB UNTUK ADEGAN 3D:\n" +
    "- Rancang background sebagai lingkungan yang punya cerita, bukan bidang kosong: tentukan lokasi, waktu, cuaca, fungsi ruang, aktivitas, dan detail yang mendukung narasi. Buat foreground, midground, background dengan kedalaman dan komposisi yang jelas.\n" +
    "- Bangun detail lingkungan yang relevan dan bervariasi: properti, tekstur, material, tanda pemakaian, tanaman, bangunan, furnitur, atau elemen alam sesuai lokasi. Hindari pengulangan aset, ruang kosong tanpa tujuan, dan dekorasi acak.\n" +
    "- Hidupkan lingkungan dengan gerak halus yang masuk akal dan terarah: daun/rerumputan tertiup angin, kain atau tirai bergerak, air mengalir/beriak, awan bergerak, asap/uap tipis, lampu berkedip wajar, layar/indikator aktif, atau partikel atmosfer seperlunya. Pilih hanya elemen yang cocok dengan cerita; jangan menambahkan semuanya secara otomatis.\n" +
    "- Tambahkan tanda kehidupan dan aktivitas latar bila sesuai adegan: objek digunakan, kendaraan/orang latar bergerak dengan jalur dan timing wajar, bayangan berubah, pintu/mesin bekerja, atau aktivitas ruang. Gerak latar tidak boleh mencuri fokus dari subjek utama.\n" +
    "- Bangun atmosfer melalui pencahayaan lingkungan, arah dan kelembutan bayangan, warna udara, kabut volumetrik tipis bila sesuai, pantulan, ambient occlusion, serta kontras foreground-background. Hindari kabut berlebihan, glow berlebihan, warna datar, dan background yang terlalu terang.\n" +
    "- Gunakan variasi visual yang konsisten dengan waktu dan lokasi: langit, horizon, cuaca, sumber cahaya praktis, jendela, lampu jalan, pantulan basah/kering, debu atau partikel hanya bila termotivasi. Pastikan semua elemen selaras dengan arah cahaya dan skala dunia.\n" +
    "- Kamera harus memperlihatkan kedalaman lingkungan dan hubungan karakter dengan tempatnya. Sisipkan establishing shot atau environmental shot bila dibutuhkan; jangan terus memakai framing rapat yang menghilangkan suasana lokasi.\n" +
    "- Setiap elemen lingkungan yang bergerak harus punya keyframe/prosedur animasi, rentang frame, kecepatan, dan loop yang mulus bila berulang. Jangan menyebut background hidup jika hanya membuat objek statis atau menamai efek tanpa implementasi.\n" +
    "- QA environment wajib memeriksa komposisi dan kedalaman, kualitas material/tekstur, konsistensi skala, pencahayaan dan bayangan, keterbacaan subjek, aktivitas latar, gerak elemen lingkungan, serta kestabilan loop pada frame sampel. Sertakan daftar elemen background yang benar-benar dibuat dan dianimasikan.\n" +
    "\nSTANDAR CHARACTER ACTING — WAJIB UNTUK ANIMASI KARAKTER:\n" +
    "- Rancang facial rig yang dapat dianimasikan: alis, kelopak mata atas/bawah, bola mata/pupil, pipi, rahang, dan bentuk mulut. Jika full facial rig tidak realistis, jelaskan batasannya dan buat alternatif yang benar-benar berfungsi.\n" +
    "- Buat ekspresi yang punya tujuan cerita: netral, senang, sedih, terkejut, khawatir, fokus. Transisi ekspresi harus bertahap, tidak meloncat atau mengubah identitas wajah.\n" +
    "- Animasi mata wajib: kedipan alami dengan interval bervariasi, arah pandangan/eye tracking ke objek atau lawan bicara, gerak pupil yang halus, serta jeda pandangan yang masuk akal. Hindari kedipan serempak yang mekanis.\n" +
    "- Jika ada dialog, buat lip-sync berdasarkan timing fonem/suku kata dan buka-tutup rahang; jika tidak ada dialog, jangan membuat gerakan mulut acak.\n" +
    "- Buat character acting seluruh tubuh: gerak kepala, bahu, torso, tangan, jari, perpindahan berat badan, anticipation, follow-through, overlap, dan idle micro-motion. Setiap gestur harus punya motivasi adegan.\n" +
    "- Kamera sinematik harus direncanakan per shot: shot size, angle, focal length, komposisi, gerak kamera, fokus, durasi, serta alasan dramatis. Gunakan close-up saat emosi perlu terbaca; jangan menggerakkan kamera tanpa tujuan.\n" +
    "- Lighting per shot minimal memiliki key/fill/rim atau setup setara yang masuk akal, arah cahaya konsisten, pemisahan karakter dari latar, bayangan yang terbaca, dan color mood sesuai emosi. Hindari pencahayaan datar atau overexposed.\n" +
    "- Susun animation beat sheet per shot: aksi, emosi awal/akhir, arah mata, ekspresi, gestur, kamera, lighting, dan timing frame. Jangan hanya memberi satu aksi umum untuk seluruh durasi.\n" +
    "- QA wajib memeriksa pada frame sampel dan rentang gerak: kedipan benar-benar berubah, mata mengikuti target, ekspresi terbaca, mulut sinkron jika dialog ada, tubuh tidak kaku, kamera dan cahaya mendukung adegan, serta tidak ada clipping/deformasi rig.\n" +
    "- Jangan mengklaim fitur sudah dianimasikan hanya karena rig atau nama kontrol dibuat. Sertakan keyframe/driver/script yang menggerakkan fitur dan pemeriksaan konkret pada timeline.\n" +
    "- Serahkan kode Blender lengkap yang membuat rig/animasi/kamera/lampu, daftar shot dan frame range, serta laporan QA per kriteria.";
}
