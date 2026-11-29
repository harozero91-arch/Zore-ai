# Motion + Lenis di ZORE AI

Integrasi frontend menggunakan Motion dan Lenis pada aplikasi Vite berbasis JavaScript biasa.

## Peran pustaka
- Motion (`motion`): animasi judul dashboard per kata saat masuk viewport, animasi elemen saat masuk viewport, dan umpan balik hover pada kartu karyawan, tahap tim, kartu tugas, serta panel utama.
- Lenis (`lenis`): smooth scrolling untuk navigasi halaman dan tautan anchor.

## Keputusan teknis
- Tidak memasang GSAP/ScrollTrigger agar tidak menambah tiga mesin animasi sekaligus.
- Tidak memakai React; aplikasi saat ini dirender dengan JavaScript DOM biasa.
- Inisialisasi animasi mengamati elemen baru yang ditambahkan saat dashboard dirender ulang.
- Preferensi perangkat `prefers-reduced-motion: reduce` dihormati: animasi dan smooth scrolling tidak diaktifkan.
- Animasi hanya visual; tidak mengubah alur tugas, data karyawan, autentikasi, atau proses produksi.

## Dependensi
- `motion`
- `lenis`

## Verifikasi
Build Vite dijalankan oleh workflow `.github/workflows/verify-web-build.yml` setelah perubahan masuk ke alur CI. Periksa juga navigasi anchor, tampilan ponsel, dan mode reduced-motion pada browser.
