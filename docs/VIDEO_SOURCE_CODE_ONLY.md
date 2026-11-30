# ZORE AI — Video Source-Code Only

## Keputusan produk
ZORE AI hanya membuat paket kode proyek video. Worker tidak menjalankan Blender, Krita, FFmpeg, render frame, encoding, atau pembuatan MP4. Pengguna menyalin/mengunduh ZIP lalu membuka kode di aplikasi eksternal.

## Paket keluaran
Permintaan video yang sebelumnya meminta MP4 sekarang menghasilkan produk utama ZIP:
- `project-manifest.json`: engine, entrypoint, durasi, FPS, resolusi, dan status source-only.
- `src/production.py`: skrip Python Blender untuk membangun scene 3D, material, kamera, lighting, dan keyframe.
- `storyboard.md`: brief dan arahan adegan dari tahapan tim.
- `README.md`: petunjuk penggunaan berbahasa Indonesia.

## Cara menjalankan proyek 3D
1. Ekstrak ZIP.
2. Buka Blender 5.0.1 atau lebih baru.
3. Masuk ke tab Scripting, buka `src/production.py`, lalu Run Script.
4. Skrip menyiapkan scene dan menyimpan `project.blend`; tidak menjalankan render.
5. Pengguna dapat memeriksa/mengedit scene dan memutuskan sendiri apakah ingin merendernya.

## QA dan batasan
- Pemeriksaan worker bersifat statis: pola keamanan serta keberadaan API kamera, lighting, keyframe, FPS, dan save .blend.
- Worker tidak mengeksekusi kode Python AI dan tidak mengklaim scene/animasi berhasil dijalankan.
- Tidak ada file .blend, frame, GIF, atau MP4 yang diklaim tersedia sebelum pengguna menjalankan skrip.
- Source yang dihasilkan AI tetap harus ditinjau sebelum dijalankan.
- Tidak ada perubahan skema/database, kuota storage, secret, billing, atau layanan berbayar.
- Workflow render lama tetap ada di repository untuk referensi/manual use, tetapi tidak dipanggil oleh alur tugas ZORE AI.