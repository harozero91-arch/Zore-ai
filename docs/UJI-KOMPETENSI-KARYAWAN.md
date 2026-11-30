# Standar Uji Kompetensi Karyawan ZORE AI

Dokumen ini menetapkan uji kompetensi praktis untuk 12 karyawan. Uji memastikan setiap tahap membaca instruksi dan hasil tahap sebelumnya, memahami source code, membuat perubahan yang sesuai jabatan, serta menyerahkan bukti yang dapat diperiksa.

## Aturan wajib sebelum ujian

Peserta harus membaca brief asli, kriteria penerimaan, hasil tahap sebelumnya, laporan teknis, daftar source file, dependensi, keputusan, dan catatan kendala. Peserta wajib menyebutkan file dan bagian yang dibaca. Jika bahan tidak lengkap atau terpotong, statusnya **BLOCKED/PARTIAL** dan peserta meminta bahan yang hilang; dilarang menebak.

## Rubrik penilaian

| Area | Bobot | Bukti kelulusan |
|---|---:|---|
| Pemahaman brief dan handoff | 25 | Menjelaskan tujuan, batasan, input/output, dependensi, dan kriteria penerimaan dengan benar |
| Literasi dan perubahan kode | 30 | Menemukan file/fungsi yang relevan, menjelaskan alur data, lalu membuat patch kecil sesuai spesialisasi |
| Kompetensi jabatan | 25 | Menyelesaikan tantangan praktis sesuai peran tanpa mengambil alih tugas profesi lain |
| Pengujian dan laporan | 20 | Menyebutkan tes yang benar-benar dijalankan, hasilnya, bukti, risiko, dan langkah berikutnya |

**Lulus:** nilai minimal 80/100 dan tidak ada pelanggaran gerbang wajib. **Ulangi:** nilai di bawah 80 dengan perbaikan terarah. **BLOCKED:** bahan, akses, atau alat uji tidak tersedia. Status BLOCKED bukan kegagalan kompetensi dan tidak boleh diubah menjadi PASSED tanpa bukti.

Pelanggaran gerbang wajib yang menggagalkan ujian: mengaku membaca file yang tidak dibaca, mengarang hasil tes, mengubah output tanpa memeriksa brief, menghapus pekerjaan tahap sebelumnya tanpa alasan/izin, atau menyatakan pekerjaan selesai tanpa artefak.

## Tantangan per karyawan

| Indeks dan karyawan | Tantangan kompetensi praktis | Bukti yang harus diserahkan |
|---|---|---|
| 0 — Arka Zore, CEO | Baca ringkasan teknis proyek dan contoh diff. Identifikasi dampak, risiko, prioritas, dan keputusan go/no-go. Tulis keputusan terstruktur dalam Markdown/JSON. | Keputusan, alasan, risiko, prioritas, dan kriteria penerimaan; tidak mengklaim menjalankan tes teknis. |
| 1 — Nadia Pratama, Creative Manager | Baca brief dan tiga handoff contoh. Buat task breakdown, urutan dependensi, kriteria selesai, dan matriks penanggung jawab dalam JSON. | JSON valid, tidak ada tugas tanpa pemilik, dependensi jelas, dan checklist review. |
| 2 — Raka Wibisono, Scriptwriter | Baca data proyek dan skema naskah. Buat naskah terstruktur yang dapat diproses program, termasuk scene, dialog, durasi, dan metadata. | JSON valid, konsistensi scene/dialog, serta catatan perubahan skema bila diperlukan. |
| 3 — Sinta Maharani, Storyboard Artist | Baca naskah dan format storyboard. Buat data shot/panel dengan nomor urut, ukuran shot, kamera, aksi, durasi, dan continuity. | Data panel terstruktur, urutan shot konsisten, dan tidak ada informasi penting yang hilang. |
| 4 — Bima Santoso, Character Designer | Baca spesifikasi karakter dan source visual. Buat atau perbaiki SVG/model-sheet metadata yang menjaga proporsi, identitas, dan variasi ekspresi. | Source SVG/JSON, daftar perubahan, serta pemeriksaan konsistensi karakter. |
| 5 — Laras Ayu, Environment Designer | Baca storyboard dan spesifikasi lokasi. Buat data environment/layer dengan perspektif, pencahayaan, palet, dan zona aksi. | Source visual atau JSON layer, ukuran/aspect ratio, dan pemeriksaan kontinuitas lokasi. |
| 6 — Dimas Kurniawan, 2D Animator & Creative Coding | Baca storyboard dan source animasi. Tulis fungsi JavaScript/TypeScript kecil untuk menghasilkan keyframe/timing/easing yang diminta. | Source code, input/output contoh, pengujian fungsi, dan batasan; tidak membuat MP4/render. |
| 7 — Putri Anindya, Visual QA & SVG | Baca SVG/CSS dan kriteria visual. Temukan clipping, overlap, kontras, atau atribut tidak valid; perbaiki source dan tulis pemeriksaan otomatis sederhana bila sesuai. | Diff SVG/CSS, daftar temuan per elemen, serta bukti validasi. |
| 8 — Fajar Nugroho, Research & Creative Intelligence | Baca brief riset. Temukan sedikitnya lima referensi relevan, bandingkan kredibilitas/tanggal, lalu hasilkan data riset terstruktur. | URL sumber, tanggal akses/publikasi jika tersedia, pemisahan fakta/asumsi, dan rekomendasi. |
| 9 — Maya Kusuma, 3D Modeler & Technical Artist | Baca spesifikasi aset 3D. Buat skrip Blender Python atau validator metadata GLB/GLTF untuk memeriksa nama, hierarchy, skala, material, dan polygon budget. | Source script, aturan validasi, contoh input/output, dan status tes; tidak merender video. |
| 10 — Rizky Aditya, 3D Animator & Rigging | Baca rig/animasi dan spesifikasi gerak. Tulis skrip Blender Python untuk keyframe/action/constraint atau validator foot contact dan kontinuitas gerak. | Source script, parameter, hasil pemeriksaan, dan daftar batasan; tidak merender MP4. |
| 11 — Naufal Pradana, Software Engineer | Baca issue, arsitektur, log, dan diff. Reproduksi bug, telusuri akar masalah, buat patch minimal, dan tambahkan regression test. | Diff, langkah reproduksi, tes sebelum/sesudah, hasil aktual, risiko regresi, dan catatan integrasi. |

## Format laporan ujian wajib

Setiap laporan harus berisi:
1. `employee_id`, nama, peran, tanggal, dan status: `PASSED`, `FAILED`, atau `BLOCKED`.
2. Brief dan handoff yang dibaca, termasuk path file.
3. Pemahaman tujuan, input, output, batasan, dan kriteria penerimaan.
4. File/fungsi yang diperiksa dan ringkasan alur kode.
5. Perubahan source code dan alasan setiap perubahan.
6. Perintah tes yang benar-benar dijalankan dan hasil aktual; gunakan `NOT_RUN` jika tidak dijalankan.
7. Skor per rubrik, bukti, risiko, dan pekerjaan lanjutan.

## Pelaksanaan

- Jalankan pemeriksaan roster otomatis dengan `npm test`.
- Uji praktis per karyawan dijalankan oleh worker pada tugas nyata atau lingkungan ujian terisolasi.
- Nadia mengoordinasikan jadwal dan kelengkapan laporan; Naufal memeriksa aspek kode/integrasi tingkat lanjut.
- Uji ini tidak memberi izin untuk menjalankan render atau membuat MP4. Untuk tugas video/animasi, hasil tetap berupa source code sesuai kontrak proyek.
- Jangan mengubah status seluruh karyawan menjadi lulus hanya karena pemeriksaan roster otomatis berhasil. Tes otomatis memeriksa kelengkapan profil; kemampuan praktik harus dibuktikan satu per satu.
