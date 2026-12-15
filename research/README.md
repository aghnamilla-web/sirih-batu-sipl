# research/ — arsip akademis

Folder ini menyimpan notebook asli penelitian. **Tidak ada kode runtime yang mengimpor folder ini.**
Satu-satunya pembaca adalah `pipeline/lib/notebook_metrics.py`, yang mem-*parse* output sel
untuk `model_card.json`.

| Berkas | Isi |
| :-- | :-- |
| `CNN_Taman.ipynb` | Pelatihan 2D-CNN kesesuaian lokasi taman (presence-only), 10 kanal, jendela 15 × 15. Sel "Uji Akhir Independen pada Test Set (15%)" = "Sel 11". |
| `SHAP_Taman.ipynb` | Analisis SHAP (`shap.GradientExplainer`) untuk 157 sampel uji. |

## Peringatan — Sel 5 `SHAP_Taman.ipynb` memakai konfigurasi lama

Sel kode ke-5 `SHAP_Taman.ipynb` (pembuat peta SHAP lokal `SHAP_Local_Map_AllBands.tif`)
masih memakai **set fitur proyek Urban Heat Island (UHI) lama**: NDBI, Albedo,
Kepadatan_Bangunan, Jarak_Air, dan 7 kelas tutupan lahan (11 kanal).
Model aktual memakai **10 kanal** dengan urutan `shap_metadata.json`:

`NDVI, Elevasi, PD, Slope, RD, LC_Tree, LC_Crops, LC_Built_Area, LC_Bare_Ground, LC_Rangeland`

Jangan pakai sel tersebut. Lookup SHAP per piksel dibangun ulang oleh
`pipeline/03_extract_model_artifacts.py` (lihat PRD §0 temuan A2).

## Catatan rekonstruksi input (ditemukan saat Phase 1, 2026-12-15)

Raster X di `data/raw/x/` **bukan salinan persis** input saat pelatihan di Colab:

1. `Slope.tif` tidak dalam derajat. Nilainya linear terhadap gradien DEM
   (`tan(lereng) ≈ 0,5236 × nilai`). Pipeline mengonversi ke derajat
   (`deg = atan(k × nilai)`, `k` diestimasi dari `Elevasi.tif`); galat ≤ 0,012°.
2. `NDVI.tif`, `Elevasi.tif` dan `Slope.tif` di-*masking* ulang (NaN 37,58 %;
   saat pelatihan 36,67–37,35 %). Nilai di luar wilayah studi hilang, sehingga
   jendela 15 × 15 di tepi wilayah tidak dapat direkonstruksi persis.
3. `LandCover_447x762.tif` dipakai saat pelatihan dalam bentuk **geo-aligned**
   (resample *nearest* ke grid acuan = geser +1 baris, +1 kolom), bukan
   index-aligned. Bukti: patch latih `X_explain` cocok 100 % dan masker studi
   identik 212.447 piksel.

Detail angka ada di `data/processed/reports/alignment_report.json` dan
`data/processed/model/model_card.json` (`data_notes`).
