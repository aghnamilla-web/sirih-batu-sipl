# ADR 001 — SHAP per piksel dihitung offline (lookup raster)

- **Status:** Diterima
- **Tanggal:** 2026-12-15
- **Konteks:** PRD §2.4.1

## Konteks

Panel inspeksi peta menampilkan kontribusi SHAP 10 fitur untuk piksel yang diklik.
Menghitung SHAP saat klik membutuhkan TensorFlow (±500 MB) dan `GradientExplainer`
di backend, dengan latensi 1–4 detik per klik.

## Keputusan

`pipeline/03_extract_model_artifacts.py` menghitung SHAP untuk seluruh 212.447 piksel
valid satu kali, lalu menulis `data/processed/shap/shap_lookup_32749.tif` (21 band,
grid asli EPSG:32749). Backend hanya membaca piksel dengan rasterio.

## Konsekuensi

- Backend tidak memuat TensorFlow (aturan G-4). Latensi `/inspect` ≈ 5–20 ms.
- Nilai deterministik: klik yang sama selalu memberi angka yang sama.
- Perubahan model menuntut menjalankan ulang `make pipeline` (±1–2 jam di CPU).
- Lookup tidak direproyeksi agar nilai identik dengan model.

## Catatan tambahan (2026-12-15)

Raster X yang tersedia bukan salinan persis input pelatihan (lihat `research/README.md`).
Sesuai risiko R-03, band 1 lookup memakai `CNN_Indeks_Kesesuaian_Taman.tif` asli,
dan SHAP pada piksel yang jendelanya menyentuh sel terimputasi ditandai "perkiraan"
(`shap/quality_flags_32749.tif`).
