# SPESIFIKASI TEKNIS ANIMASI 2D & CUE SHEET — PROYEK PEMERINTAH

**Proyek:** Pemerintah (Video 45 Detik — Layanan Publik Kilat ala Gamifikasi)
**Penulis:** Dimas Kurniawan (2D Animator & Creative Coding Specialist, ZORE AI)
**Total Durasi:** 45 Detik

---

## 1. STRUKTUR TIMING, SPACING, & EASING (45 DETIK)

Video dibagi menjadi 4 Scene utama dengan kurva percepatan (easing) kustom berbasis `cubic-bezier`:

### Scene 1: Birokrasi Lama & Frustrasi (00:00 - 00:10)
- **Durasi:** 10 Detik
- **Gerak Kamera (Camera Move):** Static wide shot dengan subtle push-in (`scale(1.0 -> 1.05)`), durasi 10s, easing `ease-in-out`.
- **Timing & Spacing Karakter Rian:** 
  - `00:00 - 00:03`: Rian masuk dari kiri (`translateX(-100px -> 0px`), easing `cubic-bezier(0.1, 0.9, 0.2, 1)` (snappy stop).
  - `00:03 - 00:07`: Pose gelisah (tangan mengetuk meja, `rotate(-2deg -> 2deg)` berulang tiap 0.5s).
  - `00:07 - 00:10`: Ekspresi frustrasi memuncak (mata melebar, keringat SVG muncul dengan scale `0 -> 1`).

### Scene 2: Titik Balik & Transisi Digital (00:10 - 00:22)
- **Durasi:** 12 Detik
- **Gerak Kamera:** Pan ke kanan (`translateX(0px -> -800px)`), durasi 2s, easing `cubic-bezier(0.4, 0, 0.2, 1)` (smooth acceleration).
- **Timing & Spacing Elemen UI:**
  - `00:12 - 00:15`: Smartphone meluncur dari bawah layar (`translateY(200px -> 0px`), easing `cubic-bezier(0, 0, 0.2, 1)`.
  - `00:15 - 00:22`: Animasi tap jari ke tombol hijau, gelombang ripple membesar (`scale(1 -> 2.5)`, opacity `1 -> 0`), latar berubah dari abu-abu suram ke hijau segar.

### Scene 3: Layanan Kilat & Transparansi (00:22 - 00:35)
- **Durasi:** 13 Detik
- **Gerak Kamera:** Tracking shot mengikuti notifikasi centang hijau bergerak ke atas.
- **Timing & Spacing Elemen:**
  - `00:22 - 00:27`: Meteran progress bar melaju dari 0% ke 100% dalam 5 detik (`width(0% -> 100%)`, easing `linear`).
  - `00:27 - 00:35`: Grafik transparansi anggaran berdenyut lembut (`scale(1 -> 1.03)` berulang, durasi 1.5s).

### Scene 4: Resolusi & Call to Action (00:35 - 00:45)
- **Durasi:** 10 Detik
- **Gerak Kamera:** Zoom out penuh untuk memperlihatkan seluruh ekosistem layanan publik yang terintegrasi (`scale(1.1 -> 1.0)`).
- **Timing & Spacing Karakter Maya & Rian:**
  - `00:35 - 00:40`: Senyum sumringah, acungan jempol (`rotate(-10deg -> 0deg)`).
  - `00:40 - 00:45`: Logo instansi pemerintah dan Call to Action muncul dengan efek bounce (`cubic-bezier(0.175, 0.885, 0.32, 1.275)`).

---

## 2. SUBTITLE DUBBING CUE SHEET & VISEME LIP-SYNC

| No | Time IN | Time OUT | Karakter | Dialog / Narasi | Pemetaan Viseme (Lip-Sync) | Catatan Ekspresi |
|----|---------|----------|----------|-----------------|-----------------------------|------------------|
| 1  | 00:01   | 00:04    | Rian     | "Lagi-lagi antre lama... Kapan sih birokrasi bisa cepat?" | M-A-EE-O-EE-M-A-P | Alis menurun, frustrasi |
| 2  | 00:04   | 00:08    | Narator  | "Dulu, mengurus izin butuh waktu berhari-hari dan penuh lika-liku.": | O-U-I-E-A-M-E      | Nada berat, informatif |
| 3  | 00:12   | 00:16    | Maya     | "Tenang, sekarang semua sudah dalam genggaman! Cukup satu aplikasi.": | E-A-O-U-I-M-E    | Senyum ramah, percaya diri |
| 4  | 00:23   | 00:28    | Narator  | "Kini, layanan publik bertransformasi transparan, cepat, dan akuntabel.": | I-A-O-U-E-M-A    | Cepat, dinamis, optimis |
| 5  | 00:36   | 00:42    | Rian     | "Wah, ternyata hitungan menit langsung beres! Hebat!" | W-A-EE-O-E-M-P   | Mata berbinar, takjub |
