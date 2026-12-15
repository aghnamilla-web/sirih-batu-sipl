# ADR 002 — Nilai piksel pusat untuk `/inspect` dari raster grid asli di `data/processed`

- **Status:** Diterima
- **Tanggal:** 2026-12-15
- **Konteks:** PRD §2.4.2, §2.6 (aturan batas lapisan 2), Phase 2 langkah 12

## Konteks

Phase 2 meminta backend membaca nilai piksel pusat enam variabel X "dari grid sumber"
(EPSG:32749). Namun backend **hanya** boleh membaca `data/processed/` (PRD §2.6), dan COG
di `data/processed/cog/` sudah direproyeksi ke EPSG:3857 dengan resampling bilinear,
sehingga nilainya tidak sama persis dengan piksel grid model.

## Keputusan

`pipeline/04_generate_zonal_stats.py` menulis `data/processed/shap/inspect_values_32749.tif`
(grid acuan EPSG:32749, float32, NoData −9999):

| Band | Isi |
| --: | :-- |
| 1–5 | NDVI, Elevasi, PD, Slope (derajat, hasil konversi pipeline), RD — skala asli input model |
| 6 | Kode LandCover ESRI (geo-aligned; awan = 10 dipertahankan agar alasan NoData dapat disebut) |
| 7 | `CNN_Kelas` 1–4 |
| 8 | `TamanEks` (1 = taman eksisting) |

Berkas ini tercatat di `manifest.json` (`shap.inspect_values`, hash SHA-256).
Backend memuatnya ke memori saat startup bersama lookup SHAP dan `quality_flags`.

## Konsekuensi

- `/inspect` membaca semua nilai dengan indeks `(row, col)` yang sama: tanpa reproyeksi.
- `nilai_titik` Slope dalam derajat, sama dengan input model (bukan nilai mentah `Slope.tif`).
- `flags.tepi_wilayah` dihitung backend dari band 1–6 (jendela 15 × 15 memuat sel NoData/awan),
  `flags.tepi_grid` dari indeks piksel (≤ 7 px dari tepi = reflect padding). Uji backend
  memastikan keduanya sama dengan bit 1 dan 2 `quality_flags_32749.tif`.
- Respons menambah dua field di luar kontrak PRD §2.4.4 (bersifat tambahan, tidak memutus klien):
  `flags.shap_perkiraan` (bit 4 quality flags, risiko R-03) dan `tutupan_lahan_titik` (kode dan
  label LandCover di piksel pusat), karena `nilai_titik` kanal LC bernilai `null`.
