# Batas File Cerdas ZORE AI

## Kebijakan kode (tahap aman)

Batas berikut diterapkan di worker dan jalur impor artefak. Semua angka adalah batas maksimum per file; satu kelompok unggahan umum dibatasi 80 MiB untuk mengendalikan lonjakan memori.

| Jenis | Batas per file |
|---|---:|
| Gambar | 10 MiB |
| Dokumen | 10 MiB |
| Audio | 15 MiB |
| Model 3D (GLB/GLTF/BLEND/OBJ/FBX/STL) | 18 MiB |
| Video | 18 MiB |
| Arsip proyek (ZIP dan sejenisnya) | 18 MiB |
| Kode dan file sumber | 5 MiB |
| Jenis lain | 5 MiB |
| Total satu kelompok unggahan | 80 MiB |
| Total sumber untuk build manifest Base64 | 13 MiB |

## Batas infrastruktur yang harus dibedakan

Audit konfigurasi produksi sebelumnya menemukan bucket Supabase `zore-work-results` memiliki batas objek 20 MiB. Karena itu, kebijakan kode sengaja tidak melampaui 20 MiB dan memberi ruang di bawah batas infrastruktur. Build manifest membawa isi file dalam Base64, sehingga total sumber untuk manifest dibatasi 13 MiB agar JSON manifest tetap muat dalam bucket.

Mengubah batas bucket menjadi ratusan MiB bukan bagian dari perubahan ini: itu memerlukan persetujuan eksplisit, pemeriksaan kuota/retensi, pengujian upload dan download, serta evaluasi memori dan batas waktu Edge Function.

Batas ini bukan "tanpa batas" dan tidak menjamin file 500 MiB bisa diunggah. Untuk video besar, arsitektur berikutnya perlu unggah multipart/resumable langsung ke object storage yang mendukungnya, dengan verifikasi owner, checksum, ukuran, dan URL bertanda tangan. Jangan mengaktifkan Tigris atau layanan berbayar secara otomatis.

## Pengamanan yang diterapkan

- Ukuran diperiksa sebelum upload ke Supabase Storage.
- Estimasi ukuran Base64 diperiksa sebelum decode untuk mengurangi lonjakan memori.
- Batch file dibatasi agar satu tugas tidak mengirim payload tak terkendali.
- Video yang diimpor dari hasil build dan ZIP yang dibuat untuk unduhan juga divalidasi.
- Pesan penolakan menyebutkan file dan batas kategori.
- Tidak ada perubahan bucket, database, secret, billing, atau deployment produksi.

## Pengujian

`supabase/functions/_shared/file-limits.test.ts` menguji batas kategori, batas global Storage, batas batch, batas payload manifest, dan estimasi Base64.
