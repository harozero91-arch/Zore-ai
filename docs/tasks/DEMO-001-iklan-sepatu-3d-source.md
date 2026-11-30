# Tugas Uji Karyawan ZORE AI — DEMO-001

**Judul:** Produksi paket source iklan sepatu olahraga 3D berdurasi 30 detik  
**Prioritas:** Tinggi  
**Jenis:** Uji alur kerja lintas-departemen, coding, handoff, integrasi, dan QA  
**Status awal:** Siap dikerjakan  
**Output utama:** Paket source-code ZIP yang dapat dibuka dan dijalankan di aplikasi eksternal  
**Larangan output:** Jangan menjadikan MP4/GIF hasil render sebagai deliverable wajib. ZORE AI menyerahkan kode, aset sumber, konfigurasi, dokumentasi, dan laporan. Proses render dilakukan oleh aplikasi eksternal milik pengguna.

> Catatan merek: gunakan sepatu olahraga orisinal. Jangan menyalin logo, desain produk spesifik, atau mengklaim iklan ini sebagai kampanye resmi merek mana pun tanpa izin.

## 1. Brief utama

Buat konsep iklan produk sepatu olahraga 3D dengan target durasi 30 detik, format 16:9, target resolusi 1920×1080, dan target 24 fps. Hasil harus berupa proyek sumber yang dapat diekstrak, diperiksa, dan dijalankan menggunakan Blender 5.x atau versi kompatibel yang dicatat secara eksplisit.

Adegan harus menggunakan objek 3D sungguhan, kamera, pencahayaan, material, animasi keyframe, dan lingkungan 3D. Jangan mengganti produksi 3D dengan gambar 2D atau rangkaian slide.

## 2. Pembagian tanggung jawab

| Karyawan | Tanggung jawab dan keluaran |
|---|---|
| Arka — Direktur | Menetapkan kriteria penerimaan, meninjau laporan akhir, dan memberi keputusan akhir. |
| Nadia — Creative Manager | Membaca brief, membagi tahapan, mengelola dependensi, dan memastikan semua handoff lengkap. |
| Fajar — Research | Menyerahkan ringkasan referensi visual, ide kreatif, dan sumber referensi yang dapat ditelusuri. |
| Raka — Scriptwriter | Menyerahkan naskah 30 detik, urutan adegan, teks layar, dan narasi bila diperlukan. |
| Sinta — Storyboard Artist | Menyerahkan storyboard berupa gambar per adegan, bukan hanya deskripsi teks. |
| Bima — Product Designer | Menyerahkan rancangan sepatu orisinal, tampak utama, detail bentuk, dan panduan warna. |
| Laras — Environment Designer | Menyerahkan rancangan lingkungan, latar, properti, dan suasana pencahayaan. |
| Dimas — Creative Coding | Menulis kode efek visual/prosedural dan sinkronisasi elemen audio bila digunakan; tidak membuat MP4. |
| Putri — Visual QA | Memeriksa konsistensi visual, struktur adegan, kamera, animasi, dan kelengkapan deliverable. |
| Maya — 3D Modeler / Technical Artist | Menulis skrip Blender untuk geometri 3D, material, tekstur, lampu, kamera dasar, dan organisasi scene. |
| Rizky — 3D Animator / Rigging | Menulis skrip animasi, rig bila diperlukan, keyframe, gerak kamera, dan transisi adegan. |
| Naufal — Senior Software Engineer | Mengintegrasikan source, memeriksa dependensi, membuat runner/entry point, menguji paket, dan menyiapkan ZIP. |

Setiap karyawan tetap wajib memiliki kemampuan membaca instruksi teknis dan menyerahkan pekerjaan dalam bentuk kode/dokumen yang dapat diproses tahap berikutnya. Pembagian di atas tidak menghapus kewajiban membaca konteks bersama.

## 3. Urutan kerja wajib

1. Nadia membuka pekerjaan dan memastikan brief asli tersedia.
2. Setiap karyawan membaca brief, keputusan sebelumnya, laporan, file, dependensi, dan blocker yang relevan sebelum mulai.
3. Fajar, Raka, Sinta, Bima, dan Laras menyiapkan dasar kreatif secara berurutan dengan handoff yang dapat ditelusuri.
4. Maya membuat kode scene dan aset 3D; Rizky melanjutkan dengan animasi; Dimas menambahkan efek berbasis kode bila dibutuhkan.
5. Putri melakukan pemeriksaan per tahap dan mengembalikan temuan yang belum lolos kepada pemiliknya.
6. Naufal mengintegrasikan semua bagian, menjalankan pemeriksaan statis/otomatis yang tersedia, dan membuat paket source.
7. Nadia memeriksa kelengkapan paket; Arka memberi keputusan penerimaan.

Jangan menganggap tugas selesai hanya karena ringkasan teks dibuat. Setiap tahapan harus menyerahkan artefak yang benar-benar ada dan dapat dibaca.

## 4. Struktur paket yang diharapkan

```text
ZORE_AD_3D_SOURCE/
├── README.md
├── REPORT.md
├── project/
│   ├── main.py
│   ├── scene_setup.py
│   ├── materials.py
│   ├── product_model.py
│   ├── animation.py
│   └── effects.py
├── storyboard/
│   ├── storyboard.pdf
│   └── frames/
├── assets/
│   ├── models/
│   ├── textures/
│   ├── audio/
│   └── references/
├── config/
│   └── render_settings.json
└── tests/
    ├── test_package.py
    └── validation_report.json
```

File yang tidak digunakan boleh dihilangkan, tetapi README harus menjelaskan alasannya. Jangan membuat file kosong sebagai pengganti deliverable.

## 5. Format handoff wajib

Setiap karyawan harus menyerahkan laporan terstruktur dengan minimal bidang berikut:

- task_id dan employee_id
- status: completed, partial, blocked, atau failed
- ringkasan pekerjaan
- daftar deliverable dengan path, bahasa/format, dan tujuan
- dependensi dan versi
- file yang dibaca dari tahap sebelumnya
- pengujian yang benar-benar dijalankan dan hasilnya
- bukti atau lokasi log
- blocker dan keputusan yang dibutuhkan
- nama karyawan berikutnya serta instruksi lanjutan

Contoh laporan:

```json
{
  "task_id": "DEMO-001",
  "employee_id": "maya",
  "status": "completed",
  "read_before_work": [
    "brief/DEMO-001.md",
    "handoffs/bima.json",
    "handoffs/laras.json"
  ],
  "deliverables": [
    {
      "path": "project/product_model.py",
      "language": "python",
      "purpose": "Membangun geometri sepatu 3D orisinal"
    }
  ],
  "dependencies": ["Blender 5.x"],
  "tests": [
    {
      "name": "python syntax check",
      "status": "passed",
      "evidence": "reports/maya-test.log"
    }
  ],
  "blockers": [],
  "next_employee": "rizky",
  "next_action": "Tambahkan animasi keyframe pada objek produk"
}
```

Jangan menulis status passed/completed bila pengujian atau artefak belum benar-benar tersedia. Gunakan partial atau blocked bila belum lengkap.

## 6. Kriteria penerimaan

- Brief, storyboard gambar, desain produk, rancangan lingkungan, dan laporan tiap tahap tersedia.
- Kode utama berupa Python untuk Blender dan seluruh file sumber pendukung tersedia.
- Scene menggunakan geometri 3D, material, kamera, pencahayaan, dan keyframe.
- Ada entry point yang jelas dan instruksi menjalankan proyek.
- Dependensi dan versi aplikasi dicatat.
- Tidak ada referensi path lokal yang tidak disertakan atau dijelaskan.
- Pemeriksaan sintaks dan validasi struktur paket dilakukan; hasilnya dilaporkan apa adanya.
- Paket ZIP dapat diekstrak dan seluruh file penting terbaca.
- Tidak ada klaim render berhasil jika render tidak dijalankan.
- MP4/GIF tidak menjadi output wajib ZORE AI.

## 7. Kondisi gagal / perlu revisi

Tugas dikembalikan jika hanya berisi ringkasan, kode tidak diserahkan, storyboard tidak berupa gambar, handoff tidak menyebut file sumber, file penting kosong, dependensi tidak jelas, atau status pengujian dibuat-buat.

Jika aplikasi Blender tidak tersedia di lingkungan worker, karyawan harus tetap menyerahkan source yang valid sejauh dapat diperiksa, mencatat keterbatasan, dan tidak mengklaim telah melakukan render.

## 8. Definisi selesai

DEMO-001 hanya berstatus **accepted** setelah paket source lengkap tersedia, QA menyetujui kriteria di atas, dan laporan akhir menyebutkan dengan jujur apa yang sudah diuji serta apa yang belum dijalankan. Keberhasilan tugas ini menguji proses dan kualitas handoff, bukan sekadar panjangnya laporan.
