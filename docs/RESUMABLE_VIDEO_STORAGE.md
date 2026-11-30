# Penyimpanan Artefak Besar ZORE AI

## Prinsip kualitas

- Tidak ada kompresi paksa, pengurangan resolusi, pemotongan durasi, pengurangan FPS, atau pengurangan detail render untuk mengejar batas unggahan.
- Semua jenis artefak memakai seluruh kuota objek Storage yang tersedia; tidak ada lagi batas kategori buatan yang lebih kecil untuk gambar, audio, dokumen, kode, model 3D, atau video.
- File asli tetap menjadi master. File teroptimasi, jika dibuat, hanya salinan tambahan dan tidak boleh menggantikan master.
- Kegagalan penyimpanan tidak boleh dilaporkan sebagai keberhasilan penyerahan tugas.

## Batas infrastruktur yang masih berlaku

Bucket produksi zore-work-results terakhir diverifikasi memiliki batas 20 MiB per objek. Kode menggunakan batas aman 18 MiB untuk margin 2 MiB. Ini bukan batas kualitas render; ini batas teknis satu objek pada Storage yang sedang aktif.

Artinya, file di atas 18 MiB masih dapat dibuat oleh proses produksi, tetapi belum dapat disimpan sebagai satu objek di bucket saat ini. Jangan mengubah limit kode menjadi 45 MiB sebelum batas bucket dan batas global proyek benar-benar dinaikkan dan diverifikasi. Tidak ada perubahan konfigurasi produksi atau billing yang dilakukan oleh patch ini.

## Upload TUS

- Upload memakai TUS Supabase Storage dengan potongan 6 MiB.
- TUS memungkinkan transfer satu objek dilanjutkan setelah koneksi terputus.
- TUS tidak menghilangkan batas maksimum ukuran satu objek pada bucket.
- Kredensial service-role hanya dipakai di Edge Function; tidak pernah dikirim ke browser atau ditulis ke log.
- Path, host sesi, ukuran, offset, dan status tiap potongan divalidasi.

## Batas batch dan manifest

Batas batch 80 MiB dan payload manifest 13 MiB adalah batas payload workflow/manifest, bukan instruksi untuk menurunkan kualitas aset. Keduanya perlu diganti dengan alur penyimpanan multi-objek/manifest untuk deliverable besar yang terdiri dari banyak file.

## Langkah berikutnya untuk video besar

Agar MP4 yang lebih besar dari 18 MiB tetap tersimpan utuh tanpa kompresi paksa, diperlukan jalur artefak tersegmentasi: pecah transfer menjadi beberapa objek Storage di bawah batas objek, simpan manifest berurutan dengan ukuran dan SHA-256 tiap bagian, lalu sediakan endpoint unduh yang memverifikasi dan menyusun kembali byte asli. Ini harus diuji end-to-end pada jalur penyerahan, unduh, ZIP, dan QA sebelum diaktifkan. Jangan mengubah schema atau data produksi sebelum rencana migrasi dan uji kompatibilitas disetujui.

## Verifikasi

Tes Deno memeriksa bahwa semua tipe file memakai seluruh kuota objek 18 MiB, objek yang melebihi batas ditolak sebelum jaringan, dan TUS tetap mengirim potongan 6 MiB.
