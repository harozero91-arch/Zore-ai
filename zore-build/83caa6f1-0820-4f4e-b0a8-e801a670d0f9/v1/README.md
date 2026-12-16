# Prototipe 3D Babylon.js — ZORE AI Code-First

Prototipe 3D interaktif mandiri yang dibangun menggunakan **Babylon.js** dan **JavaScript murni (ES Modules)** tanpa ketergantungan pada Blender.

## Struktur Berkas
- `index.html`: Halaman utama demo dengan CDN resmi Babylon.js, kanvas responsif layar penuh, serta fallback pesan WebGL.
- `src/main.js`: Logika inisialisasi Babylon Engine, scene, kamera, pencahayaan, material PBR/Standard, dan animasi objek.
- `README.md`: Dokumentasi petunjuk penggunaan dan spesifikasi teknis.

## Cara Menjalankan Lokal
Karena penggunaan ES Modules (`type="module"`), browser memerlukan server HTTP lokal (untuk menghindari pembatasan CORS pada file modules).

1. Pastikan Anda memiliki **Node.js** atau **Python** terinstal di sistem.
2. Jalankan salah satu perintah berikut di direktori proyek:
   - Menggunakan Python 3:
     ```bash
     python -m http.server 8080
     ```
   - Menggunakan Node.js (npx serve):
     ```bash
     npx serve . -l 8080
     ```
3. Buka browser dan akses: `http://localhost:8080`

## Kontrol Kamera
- **Putar (Orbit):** Klik kiri dan seret tetikus / sentuh dan seret pada layar sentuh.
- **Zoom:** Gulir roda tetikus (mouse wheel) ke depan/belakang.
- **Geser (Pan):** Klik kanan dan seret tetikus.

## Keterbatasan Teknis
- Membutuhkan dukungan hardware WebGL aktif pada browser modern.
- Aset material PBR menggunakan shader real-time standar Babylon.js tanpa tekstur gambar eksternal (mengandalkan parameter albedo, metallic, dan roughness procedural).