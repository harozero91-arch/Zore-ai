# Hugging Face ZeroGPU — ZORE AI

## Implementasi yang tersedia
- Gradio Space FLUX ada di `hf-space/` dan memakai model `black-forest-labs/FLUX.1-schnell`.
- Supabase Edge Function `hf-flux-visual-engine` sudah dideploy dengan JWT verification aktif.
- Panel ZORE AI memiliki tombol khusus untuk mengirim prompt ke Hugging Face.
- Proxy server menerima hasil gambar dan mengembalikannya ke UI; token Hugging Face tidak dikirim ke browser.

## Yang masih diperlukan pemilik akun
Buat Space Gradio baru di Hugging Face dengan hardware ZeroGPU (jika akun memenuhi syarat), lalu unggah isi folder `hf-space/`. Setelah Space selesai build, simpan konfigurasi berikut di Supabase Edge Function Secrets:
- `HF_SPACE_URL`: URL publik Space, misalnya `https://username-nama-space.hf.space`.
- `HF_TOKEN`: opsional, hanya jika Space privat atau memerlukan autentikasi. Jangan masukkan token ke source code atau chat.
- `APP_ORIGIN`: domain produksi ZORE AI (jika ingin membatasi CORS).

Jangan gunakan secret `HF_TOKEN` pada variabel frontend. Jangan mengaktifkan GPU berbayar; pilih ZeroGPU dan periksa kuota akun.

## Cara kerja
1. Pengguna masuk ke ZORE AI dan membuka panel ComfyUI + FLUX Studio.
2. Isi prompt dan tekan tombol Hugging Face ZeroGPU.
3. Browser memanggil Edge Function dengan sesi Supabase/JWT.
4. Edge Function memanggil Gradio API Space, menunggu hasil, lalu mengambil gambar.
5. Gambar dikirim kembali ke browser untuk ditampilkan dan diunduh.

## Catatan batas
- Space belum dibuat atau dijalankan oleh repository ini.
- Tanpa `HF_SPACE_URL`, endpoint akan memberi pesan konfigurasi yang jelas.
- ZeroGPU memiliki kuota dan antrean; pemrosesan dapat gagal atau timeout saat padat.
- Model FLUX.1-schnell memerlukan penerimaan lisensi model oleh pemilik akun Hugging Face.
- Fungsi membatasi ukuran hasil gambar hingga 12 MB. Belum ada penyimpanan otomatis ke Supabase Storage.
