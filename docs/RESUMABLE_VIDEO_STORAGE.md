# Upload Resumable untuk Video Besar ZORE AI

## Batas aplikasi

| Jenis | Maksimum |
|---|---:|
| Gambar | 10 MiB |
| Dokumen | 10 MiB |
| Audio | 15 MiB |
| Model 3D | 18 MiB |
| Video MP4 | 18 MiB (sesuai bucket aktif) |
| Arsip proyek | 18 MiB |
| Kode dan file sumber | 5 MiB |
| Total satu kelompok artefak | 80 MiB |

## Upload TUS

- Upload memakai TUS Supabase Storage dengan potongan 6 MiB.
- Batas video yang aman saat ini 18 MiB karena bucket produksi yang terakhir diverifikasi masih 20 MiB; jangan menaikkan limit kode sebelum batas bucket dan global Storage benar-benar dinaikkan.
- Hostname Storage langsung digunakan untuk project Supabase standar.
- Kredensial service-role hanya dipakai di Edge Function; tidak pernah dikirim ke browser atau ditulis ke log.
- Path, host sesi, ukuran, offset, dan status tiap potongan divalidasi.
- Jika koneksi terputus, uploader memeriksa offset dan melanjutkan dari byte terakhir yang dikonfirmasi.
- Jalur MP4, artefak karyawan, file pendukung, manifest, dan ZIP menggunakan uploader resumable.

## Perubahan dashboard yang masih diperlukan

Audit sebelumnya menemukan bucket `zore-work-results` dibatasi 20 MiB. Dokumentasi Supabase menyebut batas global paket Free maksimal 50 MB. Agar file 20–45 MiB dapat disimpan tanpa paket berbayar, pemilik proyek perlu memastikan Global file size limit = 50 MB dan mengubah batas bucket `zore-work-results` dari 20 MiB menjadi 50 MB di Supabase Dashboard > Storage > Buckets > zore-work-results > Edit bucket. Setelah perubahan tersebut diverifikasi, batas kode dapat dinaikkan menjadi 45 MiB dengan margin aman.

**Perubahan dashboard tersebut belum dilakukan.** TUS tidak dapat melewati batas bucket/global. Tidak ada perubahan produksi, schema, database, billing, secrets, atau layanan eksternal dalam commit ini.

## Batas TUS

TUS membuat transfer dapat dilanjutkan setelah koneksi terputus dan mengirim data per potongan. TUS tidak menghilangkan batas ukuran objek, menambah kuota Storage, atau membuat file 500 MiB bisa disimpan pada limit Free 50 MB.

## Verifikasi

Tes Deno memeriksa hostname Storage langsung, sesi TUS, dua potongan 6 MiB, dan penolakan file di atas 18 MiB sebelum jaringan dipanggil.
