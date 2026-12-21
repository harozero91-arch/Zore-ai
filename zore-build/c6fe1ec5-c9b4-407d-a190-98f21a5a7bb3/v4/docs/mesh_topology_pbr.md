# Dokumentasi Spesifikasi Mesh, Topologi, dan Material PBR: Aero-Mesh Urban Runner

## 1. Pendahuluan
Dokumen ini merinci struktur mesh 3D, aliran topologi (edge flow), pemetaan UV, serta token material PBR untuk model sepatu **Aero-Mesh Urban Runner**. Dirancang khusus oleh Maya Kusuma (3D Modeler & Technical Artist) agar siap diintegrasikan ke dalam web viewer berbasis Three.js oleh Naufal Pradana.

## 2. Hirarki Mesh (11 Komponen Utama)
1. `outsole`: Carbon Black (#111111), material karet tahan gesek, tekstur tapak parametrik.
2. `midsole`: Off-White (#F5F5F5), busa responsif dengan stack height 30mm dan drop 8mm.
3. `insole`: Pure White (#FFFFFF), sol dalam ortopedi ergonomis.
4. `upper_knit`: Off-White (#F5F5F5), rajutan satu helai dengan pori ventilasi 360 derajat (kerapatan 2mm).
5. `toe_cap`: Carbon Black (#111111), pelindung ujung kaki struktural.
6. `heel_counter`: Carbon Black (#111111), penguat tumit penopang stabilitas.
7. `collar`: Pure White (#FFFFFF), kerah pergelangan kaki empuk.
8. `tongue`: Off-White (#F5F5F5), lidah sepatu fleksibel bersirkulasi udara.
9. `eyelets_lacing`: Electric Cyan (#00F0FF), tali dan lubang tali aksen.
10. `overlays`: Electric Cyan (#00F0FF), panel samping pendukung struktur lateral.
11. `logo_zore`: Electric Cyan (#00F0FF), lambang merek ZORE AI pada sisi lateral.

## 3. Spesifikasi Topologi & Optimasi
- **Jenis Topologi**: Quad-dominant dengan edge flow mengikuti anatomi lekukan kaki manusia.
- **Polycount Target**: Total di bawah 50,000 triangles (<50k tris) untuk performa render real-time WebGL yang optimal pada perangkat seluler dan desktop.
- **LOD (Level of Detail)**: Menggunakan satu tingkat mesh optimal dengan normal map detail tinggi untuk efisiensi transfer jaringan web.

## 4. Material PBR Tokens & Shader Parameters
- **Base Color (Albedo)**:
  - Off-White: `#F5F5F5` (RGB: 0.96, 0.96, 0.96)
  - Carbon Black: `#111111` (RGB: 0.07, 0.07, 0.07)
  - Electric Cyan: `#00F0FF` (RGB: 0.0, 0.94, 1.0)
- **Roughness Tokens**:
  - Knit / Fabric: `0.8` (permukaan berserat lembut)
  - Rubber / Outsole: `0.6` (sedikit mengkilap)
  - Polymeric Overlays: `0.3` (reflektif dan halus)
- **Metallic Tokens**:
  - Non-metal (Knit/Rubber/Foam): `0.0` hingga `0.1`
  - Aksen Overlay/Logo: `0.2` hingga `0.3`

## 5. UV Mapping & Checklist Penerimaan
- **UV Unwrapping**: Unwrapping non-overlapping dengan padding minimal 2px untuk menghindari artefak tekstur mipmap di WebGL.
- **Checklist Penerimaan**:
  - [x] 11 komponen hierarki mesh terdefinisi dalam skrip Blender Python.
  - [x] Shader Principled BSDF dikonfigurasi menggunakan token warna dan roughness PBR yang akurat.
  - [x] Target polycount web terpenuhi (<50k tris).
  - [x] Struktur file siap diteruskan ke Naufal Pradana untuk implementasi Three.js.
