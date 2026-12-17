# AI lokal ZORE dari HP Android (tanpa Oracle Cloud)

Status: rancangan dan panduan awal; belum dipasang atau dihubungkan ke sistem produksi.

## Pilihan yang paling sederhana

Gunakan aplikasi Android yang memang menjalankan model di perangkat (on-device inference), bukan memasang Ollama server di HP. Ollama desktop/server biasa bukan pilihan instalasi langsung yang sederhana untuk Android.

- Mulai dengan model kecil/quantized sekitar 1B–3B parameter.
- Unduh model hanya melalui aplikasi tepercaya dan periksa ukuran unduhan serta izin aplikasi.
- Uji dulu kemampuan perangkat, suhu, baterai, RAM, dan kecepatan respons.
- Jika aplikasi tidak menyediakan local API yang terdokumentasi dan bisa diamankan, model hanya dipakai manual di HP; jangan menganggap ZORE backend sudah bisa memanggilnya.

## Batas penting integrasi

ZORE saat ini berjalan melalui Supabase Edge Functions. Server ZORE tidak otomatis dapat mengakses model yang berjalan di HP karena HP berada di balik jaringan seluler/Wi-Fi, aplikasi bisa ditutup Android, dan alamat perangkat dapat berubah.

Karena itu rollout yang aman:

1. **Tahap A — uji lokal pribadi:** jalankan model kecil di aplikasi Android. Gunakan untuk mencoba prompt, merangkum, dan membuat contoh kode. Tidak mengubah tugas karyawan ZORE.
2. **Tahap B — koneksi terkontrol (opsional):** hanya jika aplikasi menyediakan API lokal yang terdokumentasi, buat bridge yang hanya aktif saat HP dan aplikasi menyala. Wajib autentikasi, TLS atau kanal privat yang aman, batas ukuran, timeout, rate limit, dan tombol nonaktif. Jangan membuka port HP ke internet.
3. **Tahap C — integrasi ZORE (belum dilakukan):** buat provider adapter server-side dengan feature flag OFF secara default. Gemini tetap utama. Model HP hanya untuk tugas yang secara eksplisit diizinkan dan hanya saat bridge sehat.
4. Jika HP offline, baterai habis, aplikasi tertutup, atau bridge gagal, ZORE tetap memakai alur Gemini yang ada. Jangan menganggap AI lokal tersedia 24/7.

## Kompatibilitas perangkat

Kapasitas model bergantung pada RAM kosong, chipset, dukungan aplikasi, dan quantization; ukuran parameter saja tidak menjamin performa. Pada HP kelas menengah, mulai dari model paling kecil yang ditawarkan aplikasi. Jika sering menutup sendiri, lambat, panas, atau kehabisan memori, jangan memaksakan model lebih besar.

## Keamanan

- Jangan masukkan API key, password, private key, atau token ZORE ke aplikasi model pihak ketiga.
- Jangan menonaktifkan keamanan Android atau memasang APK dari sumber tidak tepercaya.
- Jangan publikasikan endpoint model HP atau membuat port-forward publik.
- Jangan kirim data rahasia perusahaan atau data pribadi karyawan ke model lokal pihak ketiga tanpa pemeriksaan privasi.
- Hasil model tetap harus diperiksa; model kecil bukan pengganti Gemini, Hermes, atau validator deterministik.

## Yang belum dilakukan

- Tidak ada aplikasi AI lokal yang dipasang di HP.
- Tidak ada model yang diunduh atau dijalankan.
- Tidak ada API lokal HP yang dikonfigurasi.
- Tidak ada perubahan pada Supabase, Edge Functions, database, secrets, Gemini, Hermes, atau OpenBot.
- Tidak ada aktivasi otomatis untuk karyawan ZORE.

## Keputusan arsitektur

Oracle Cloud tidak wajib untuk eksperimen AI lokal. Untuk saat ini, HP dapat menjadi tempat uji model pribadi. Menghubungkan model HP sebagai mesin AI otomatis seluruh karyawan ZORE adalah pekerjaan terpisah dan memerlukan API lokal yang aman serta pengujian jaringan dan keamanan.
