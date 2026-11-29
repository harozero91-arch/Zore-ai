# Mengaktifkan Tigris untuk ZORE AI

Integrasi ini bersifat opsional. Workflow video ZORE AI tetap berjalan dengan mekanisme penyimpanan GitHub yang lama jika Tigris belum dikonfigurasi.

## 1. Buat bucket Tigris

1. Masuk ke https://console.tigris.dev/ atau ikuti petunjuk resmi di https://fly.io/docs/tigris/.
2. Buat satu bucket khusus, misalnya `zore-ai-results`.
3. Buat access key khusus untuk bucket tersebut. Berikan izin unggah/Editor hanya pada bucket ZORE AI bila opsi izin tersedia.
4. Simpan Access Key ID dan Secret Access Key dengan aman. Secret biasanya hanya ditampilkan saat dibuat.

## 2. Tambahkan GitHub Actions Secrets

Buka repository GitHub ZORE AI:
Settings → Secrets and variables → Actions → New repository secret.

Tambahkan tiga secret berikut:

| Nama secret | Isi |
|---|---|
| `TIGRIS_ACCESS_KEY_ID` | Tigris Access Key ID |
| `TIGRIS_SECRET_ACCESS_KEY` | Tigris Secret Access Key |
| `TIGRIS_BUCKET` | Nama bucket yang dibuat |

Jangan memasukkan secret ke source code, issue, chat, atau file yang dikomit.

## 3. Jalankan workflow produksi video

Jalankan workflow **ZORE AI Video Production MP4** seperti biasa. Jika ketiga secret tersedia, workflow mengunggah MP4 asli, MP4 teroptimasi, preview GIF, storyboard, ZIP aset, skrip, dan laporan QA ke prefix:

`zore-ai/<task-id>/v<version>/`

Bucket dan objek dibuat private secara default. Jangan mengubah bucket menjadi public hanya untuk membuat tautan unduhan. Aplikasi perlu membuat presigned URL atau endpoint unduhan terautentikasi sebelum file ditampilkan kepada pengguna.

## 4. Batas integrasi saat ini

- Upload Tigris dijalankan setelah MP4 lolos FFprobe dan full-decode QA.
- Jika Tigris belum dikonfigurasi, langkah upload dilewati dan penyimpanan GitHub lama tetap digunakan.
- Integrasi ini belum mengalihkan Supabase Storage atau membuat tautan unduhan Tigris di Work Monitor.
- Jangan menghapus salinan lama dari Supabase/GitHub sampai pembacaan file, otorisasi, unduhan, dan pemulihan sudah diuji end-to-end.
- Tigris ditagihkan berdasarkan penggunaan melalui akun Fly.io; periksa harga dan kuota akun sebelum mengaktifkannya.

Dokumentasi resmi: https://fly.io/docs/tigris/ dan https://www.tigrisdata.com/docs/api/s3/
