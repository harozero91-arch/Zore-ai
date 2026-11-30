# ZORE AI — Virtual Office

Aplikasi kantor virtual dengan 12 karyawan AI.

## Fitur
- 12 karakter karyawan virtual dengan pembagian peran.
- Kepribadian dan keahlian berbeda.
- Profil karyawan.
- Aktivitas dan animasi karakter.
- Sistem pemberian dan koordinasi tugas.
- Rekomendasi kolaborasi.

## Teknologi
- HTML
- CSS
- JavaScript
- Vite

## Menjalankan aplikasi

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Pengembangan dengan Google Antigravity (opsional)

Repositori ini menyediakan `AGENTS.md` dan skill `.agents/skills/zore-development/SKILL.md` untuk memberi Antigravity konteks serta aturan kerja khusus ZORE AI.

1. Buka Google Antigravity di komputer.
2. Buka folder hasil clone/download repositori `Zore-ai` sebagai workspace.
3. Pastikan file `AGENTS.md` terdeteksi sebagai aturan workspace. Skill ZORE tersedia di `.agents/skills/zore-development/SKILL.md`.
4. Gunakan Antigravity untuk mengedit kode, menelusuri bug, dan menjalankan tes. Periksa diff sebelum menerima perubahan.

**Batas integrasi:** Antigravity adalah alat pengembangan yang dijalankan manusia di workspace lokal. Antigravity tidak menjadi API, tidak berjalan sebagai karyawan ZORE di server, dan tidak menggantikan Gemini atau Hermes Gateway. Tidak diperlukan API key Antigravity untuk aturan workspace ini. Koneksi MCP tambahan bersifat opsional dan harus dipasang serta diberi izin oleh pemilik workspace; jangan menaruh token atau rahasia di repositori.

## Blender Cloud tanpa komputer

Jalankan Blender melalui Google Colab dan simpan aset ke Google Drive:
[**Buka ZORE AI Blender Cloud Worker**](https://colab.research.google.com/github/harozero91-arch/Zore-ai/blob/main/cloud/blender_colab.ipynb)

Catatan: Colab gratis memiliki batas sesi. Worker otomatis yang mengambil tugas karyawan dan mengirim hasil kembali ke aplikasi belum diaktifkan oleh notebook awal ini.
