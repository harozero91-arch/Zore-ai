# Menyiapkan VM model lokal ZORE (Oracle Cloud)

Dokumen ini menyiapkan mesin inferensi lokal. Ini belum menghubungkan OpenBot atau ZORE ke VM.

## Sebelum mulai

- Buat/login akun Oracle Cloud dan buka Always Free, jika kapasitas tersedia.
- Pilih Ubuntu 22.04 atau 24.04 ARM64 (A1 Flex) bila tersedia.
- Mulai konservatif: 2 OCPU dan 8–12 GB RAM; CPU-only, tanpa GPU.
- Pilih boot volume secukupnya dan pantau kuota Always Free serta biaya. Jangan mengaktifkan opsi berbayar.
- Buat SSH key sendiri. Jangan pernah mengirim private key, password, atau token ke chat/repository.

## Provisioning

1. Buat VM di Oracle Cloud Console.
2. Pada ingress rules/security list, izinkan SSH (TCP 22) hanya dari IP publik Anda. Jangan izinkan TCP 11434.
3. Saat membuat VM, masukkan isi `cloud/local-model/cloud-init.yaml` ke bagian cloud-init/user data.
4. Tunggu cloud-init selesai. Hubungkan dengan SSH menggunakan private key yang Anda simpan sendiri.
5. Periksa:
   ```bash
   sudo systemctl status ollama --no-pager
   curl -fsS http://127.0.0.1:11434/api/version
   ollama list
   ```
6. Uji model:
   ```bash
   ollama run qwen2.5:1.5b "Jelaskan fungsi API dalam dua kalimat."
   ```

Alternatif bila cloud-init tidak digunakan:
```bash
sudo bash bootstrap-ollama.sh
```

## Batas keamanan

- Script mengikat Ollama ke `127.0.0.1:11434`; port model tidak boleh dipublikasikan.
- Jangan membuat aturan ingress untuk port 11434.
- Jangan menaruh credential di GitHub, frontend, atau chat.
- ZORE Edge Function belum dapat mengakses VM secara aman hanya dengan Ollama loopback. Sebelum integrasi, perlu HTTPS gateway yang terautentikasi (misalnya reverse proxy dengan TLS dan secret server-side), firewall allowlist bila memungkinkan, pembatasan ukuran request, timeout, rate limit, dan log.
- Jangan memakai Cloudflare Tunnel atau membuka port publik tanpa konfigurasi autentikasi dan TLS yang benar.

## Validasi setelah VM hidup

Catat RAM yang tersedia, arsitektur CPU, waktu cold-start, kecepatan token, penggunaan disk, serta hasil tes restart. Model 1.5B adalah baseline hemat sumber daya; kualitas penalaran dan coding lebih rendah dari Gemini.

## Status

- Bootstrap script dan cloud-init disediakan di repository.
- VM belum dibuat; perlu login dan tindakan pemilik di Oracle Cloud Console.
- Ollama/model belum dijalankan atau diuji pada server nyata.
- Belum ada gateway HTTPS dan belum ada koneksi dari OpenBot/ZORE.
