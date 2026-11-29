# ZORE AI — ComfyUI + FLUX Visual Engine

## Status
Integrasi aplikasi dan proxy Edge Function tersedia pada branch `feat/comfyui-flux-visual-engine`. Mesin GPU belum dinyalakan otomatis: ComfyUI harus berjalan pada host GPU yang dapat diakses dari internet melalui HTTPS.

## Arsitektur
- UI ZORE memanggil Supabase Edge Function `comfyui-visual-engine`.
- Edge Function menyimpan rahasia di server dan mengirim workflow ke ComfyUI API.
- ComfyUI menjalankan workflow FLUX dan mengembalikan gambar melalui proxy.
- Browser tidak pernah menerima API key ComfyUI.

## Persiapan server
1. Jalankan ComfyUI pada server GPU.
2. Pasang model FLUX yang lisensinya sesuai kebutuhan penggunaan.
3. Di ComfyUI, siapkan workflow API (bukan workflow UI biasa) yang menghasilkan gambar.
4. Pastikan workflow memiliki node prompt teks yang dapat diedit.
5. Host ComfyUI wajib dapat dijangkau oleh Supabase Edge Function melalui HTTPS. Jangan membuka port ComfyUI tanpa autentikasi ke internet.

## Supabase Edge Function Secrets
Atur secrets berikut pada project Supabase:
- `COMFYUI_BASE_URL`: URL HTTPS server ComfyUI tanpa garis miring di akhir.
- `COMFYUI_API_KEY`: token akses server jika gateway ComfyUI mendukung bearer token (opsional).
- `COMFYUI_WORKFLOW_JSON`: seluruh JSON workflow API ComfyUI satu baris.
- `COMFYUI_PROMPT_NODE_ID`: ID node yang berisi prompt.
- `COMFYUI_PROMPT_INPUT`: nama input prompt node; default `text`.
- `APP_ORIGIN`: domain produksi ZORE AI untuk pembatasan CORS.

Contoh perintah (jalankan dari lingkungan yang sudah login ke Supabase CLI):
```bash
supabase secrets set COMFYUI_BASE_URL="https://YOUR-COMFYUI-HOST"
supabase secrets set COMFYUI_API_KEY="YOUR_SERVER_TOKEN"
supabase secrets set COMFYUI_WORKFLOW_JSON="$(cat workflow-api.json)"
supabase secrets set COMFYUI_PROMPT_NODE_ID="6"
supabase secrets set COMFYUI_PROMPT_INPUT="text"
supabase secrets set APP_ORIGIN="https://YOUR-ZORE-DOMAIN"
supabase functions deploy comfyui-visual-engine
```

Edge Function harus tetap memakai verifikasi JWT Supabase (default). Jangan set `--no-verify-jwt`.

## Batasan tahap awal
- UI saat ini menghasilkan satu gambar per prompt dan menyediakan unduhan lokal.
- Gambar belum otomatis disimpan ke Supabase Storage atau ditautkan ke task/result.
- Status dan antrean mengikuti riwayat ComfyUI.
- Workflow harus diuji dengan node prompt yang benar. FLUX model, resolusi, sampler, dan kebutuhan VRAM mengikuti workflow dan host GPU.
- Jangan menganggap Colab gratis sebagai server produksi 24/7; sesi dapat terputus. Biaya GPU cloud bergantung penyedia dan durasi penggunaan.

## Uji penerimaan
1. Pengguna login ZORE AI dan membuka panel Alat AI pendukung.
2. Panel ComfyUI + FLUX tampil.
3. Tanpa secrets, UI menampilkan pesan konfigurasi yang jelas.
4. Setelah secrets dan workflow valid, prompt masuk antrean ComfyUI.
5. Gambar hasil tampil dan dapat diunduh.
6. API key tidak pernah muncul di browser, source map, atau log klien.
