# Spesifikasi Desain Teknis: Aero-Mesh Urban Runner

## 1. Tujuan & Target Pengguna
- **Tujuan**: Menciptakan sepatu lari urban ultra-ringan dengan sirkulasi udara 360 derajat.
- **Target Pengguna**: Generasi Z dan milenial urban yang aktif, mengutamakan fungsionalitas dan estetika minimalis.

## 2. Dimensi Baseline & Proporsi (Asumsi: Ukuran EU 42)
| Komponen | Dimensi (mm) | Toleransi (mm) | Asumsi |
| :--- | :--- | :--- | :--- |
| Panjang Sol | 295 | ±1.0 | Standar lari urban |
| Lebar Forefoot | 105 | ±0.5 | Ergonomis |
| Stack Height (Heel) | 30 | ±1.0 | Responsif |
| Drop | 8 | ±0.5 | Netral |

## 3. Mesh Hierarchy
1. `outsole` (Carbon Black)
2. `midsole` (Off-White)
3. `insole` (Pure White)
4. `upper_knit` (Off-White)
5. `toe_cap` (Carbon Black)
6. `heel_counter` (Carbon Black)
7. `collar` (Pure White)
8. `tongue` (Off-White)
9. `eyelets_lacing` (Electric Cyan)
10. `overlays` (Electric Cyan)
11. `logo_zore` (Electric Cyan)

## 4. Panduan Teknis
- **Topology**: Quad-dominant, edge flow mengikuti anatomi kaki.
- **Ventilasi**: Pola mesh parametrik pada `upper_knit` dengan kerapatan 2mm.
- **Polycount**: Target < 50k tris untuk performa web Three.js.
- **Material PBR Tokens**:
  - `Base Color`: Off-White (#F5F5F5), Carbon Black (#111111), Electric Cyan (#00F0FF).
  - `Roughness`: 0.8 (Knit), 0.3 (Overlay).
  - `Metallic`: 0.0 (Knit), 0.2 (Overlay).

## 5. Checklist Penerimaan
- [ ] Hirarki mesh sesuai.
- [ ] UV mapping tidak tumpang tindih.
- [ ] Material PBR terpasang pada slot yang benar.
- [ ] Polycount sesuai batasan web.

## 6. Handoff
- **Next**: Maya Kusuma (3D Artist) untuk pembuatan skrip generator Blender.
- **Risiko**: Ketahanan upper knit terhadap gesekan kasar.