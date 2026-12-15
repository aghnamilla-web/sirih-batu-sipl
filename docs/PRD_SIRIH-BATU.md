# PRD — SIRIH-BATU
## Sistem Informasi Ruang Intervensi Hijau Kota Batu
### WebGIS Kesesuaian Lokasi Taman Berbasis 2D-CNN dan Explainable AI (SHAP)

| Atribut | Nilai |
| :-- | :-- |
| Versi dokumen | 1.0 (Draft untuk implementasi) |
| Tanggal | 15 Desember 2026 |
| Status | Siap ditinjau |
| Konteks | Mata kuliah Sistem Informasi Perencanaan (SIP) Lanjut |
| Sumber data | `Data WebGIS/` (raster X/Y, output CNN, `paket_siap_shap`, GeoJSON administrasi, brand kit) |
| Bahasa antarmuka | Bahasa Indonesia |

> **Cara membaca dokumen ini.** Bagian 1–6 menjelaskan *apa* yang dibangun dan *mengapa*. Bagian 7 menjelaskan *bagaimana* membangunnya, fase demi fase. Bagian 7 memakai gaya ASD-STE100 sehingga setiap fase dapat langsung dipakai sebagai prompt untuk agen pemrograman.

---

## Daftar Isi

0. [Temuan Audit Data (Wajib Dibaca Sebelum Implementasi)](#0-temuan-audit-data-wajib-dibaca-sebelum-implementasi)
1. [Ringkasan Eksekutif & Tujuan Produk](#1-ringkasan-eksekutif--tujuan-produk)
2. [Arsitektur Teknis & Pipeline Pre-processing Data](#2-arsitektur-teknis--pipeline-pre-processing-data)
3. [Panduan Desain & Identitas Visual](#3-panduan-desain--identitas-visual)
4. [Spesifikasi Fungsional Detail & User Flow](#4-spesifikasi-fungsional-detail--user-flow)
5. [Spesifikasi Data & Kartografi Layer](#5-spesifikasi-data--kartografi-layer)
6. [Batasan Teknis, Risiko, & Edge Cases](#6-batasan-teknis-risiko--edge-cases)
7. [Fase Eksekusi (ASD-STE100)](#7-fase-eksekusi-asd-ste100)
8. [Lampiran](#8-lampiran)

---

## 0. Temuan Audit Data (Wajib Dibaca Sebelum Implementasi)

Audit langsung terhadap isi `Data WebGIS/` menghasilkan fakta berikut. Fakta ini menjadi dasar semua angka di PRD.

### 0.1 Fakta grid raster (hasil baca header GeoTIFF)

| Properti | Nilai |
| :-- | :-- |
| Dimensi | **447 kolom × 762 baris** (340.614 piksel) |
| Resolusi | **30 m × 30 m** (0,09 ha per piksel) |
| CRS asli | **EPSG:32749** (WGS 84 / UTM Zona 49S) |
| Origin (pojok kiri atas) | X = 662.520, Y = 9.144.960 |
| Extent (UTM) | X 662.520 – 675.930; Y 9.122.100 – 9.144.960 |
| Extent (≈ WGS84) | Bujur ≈ 112,47 – 112,60 BT; Lintang ≈ 7,73 – 7,94 LS *(dihitung ulang oleh pipeline)* |
| Piksel valid (wilayah studi) | **212.447 piksel = 62,37 %** grid ≈ **19.120,23 ha** |
| Kompresi file sumber | Tanpa kompresi (bukan COG, tanpa tiling) |

### 0.2 Temuan kritis

| # | Temuan | Dampak | Penanganan di PRD |
| :-- | :-- | :-- | :-- |
| **A1** | `LandCover_447x762.tif` memiliki origin **(662.545,1 ; 9.144.933,223)**, bergeser **±25,1 m (X)** dan **±26,8 m (Y)** dari grid acuan. Raster lain beroriginkan (662.520 ; 9.144.960). | Notebook CNN hanya memeriksa kesamaan *shape*, bukan *transform*. Model dilatih dengan asumsi indeks piksel sejajar. | `01_validate_alignment.py` mendeteksi dan mencatat pergeseran. Kebijakan default: **index-aligned** (pakai transform acuan, konsisten dengan pelatihan). Lihat §6.2 R-01. |
| **A2** | Sel 5 `SHAP_Taman.ipynb` (pembuat peta SHAP lokal untuk WebGIS) masih memakai konfigurasi **proyek UHI lama**: NDBI, Albedo, Kepadatan_Bangunan, Jarak_Air, 7 kelas LC (11 kanal). Model aktual memakai **10 kanal**. Berkas outputnya (`SHAP_Local_Map_AllBands.tif`) juga tidak ada di `Data WebGIS/`. | Lookup SHAP per piksel **belum tersedia** dan kode lama tidak dapat dipakai ulang tanpa koreksi. | `03_extract_model_artifacts.py` **membangun ulang** lookup SHAP lokal dengan 10 fitur yang benar (lihat §2.4). |
| **A3** | `BRAND IDENTITIY GUIDELINE.md` ditulis untuk konteks **Urban Heat Island** (label "Urgensi Termal", "Probabilitas UHI", contoh NDBI/Albedo). | Mikrokopi dan semantik warna harus diadaptasi ke konteks **kesesuaian lokasi taman**. | Tabel adaptasi semantik di §3.6. Token warna, font, dan logo tetap dipakai apa adanya. |
| **A4** | GeoJSON administrasi berada di **EPSG:32749** dengan koordinat 3D (Z = 0). | MapLibre dan RFC 7946 mewajibkan EPSG:4326 2D. | `02_convert_to_cog.py` me-reproyeksi ke EPSG:4326, membuang Z, dan menyederhanakan geometri. |
| **A5** | Teks pada logo SVG memakai `font-family: Bricolage Grotesque`. SVG yang dimuat lewat `<img>` **tidak dapat** memakai web font halaman. | Wordmark akan tampil dengan font fallback sistem. | Konversi teks logo ke *outline path* (Fase 0) atau render SVG secara inline sebagai komponen React. |
| **A6** | Nama fitur model memakai singkatan (`PD`, `RD`, `LC_*`). Satuan `Slope` (derajat atau persen) dan `PD` (jiwa/ha atau jiwa/km²) **tidak terdokumentasi**. | Label legenda dan panel SHAP berisiko salah satuan. | Kamus fitur di §5.3, ditandai **"perlu konfirmasi"** sampai pemilik data memvalidasi. |
| **A7** | `feature_scaler.pkl` adalah objek scikit-learn hasil `joblib.dump`. Versi scikit-learn saat pelatihan tidak tercatat. | Unpickle di versi berbeda dapat memunculkan peringatan atau error. | Pipeline mengekstrak `mean_` dan `scale_` ke JSON. Runtime backend tidak bergantung pada pickle. |

---

## 1. Ringkasan Eksekutif & Tujuan Produk

### 1.1 Ringkasan

**SIRIH-BATU** adalah WebGIS untuk menyajikan, mengaudit, dan menginterpretasikan hasil pemodelan **kesesuaian lokasi taman** di Kota Batu, Jawa Timur. Model memakai **2D Convolutional Neural Network** dengan jendela konteks **15 × 15 piksel (450 m × 450 m)** di atas 10 kanal fitur spasial. Model belajar dari pola lingkungan di sekitar taman eksisting (*presence-only*). Pola itu kemudian diproyeksikan ke seluruh kota. Lahan non-taman dengan karakteristik lingkungan paling serupa memperoleh indeks kesesuaian tertinggi sebagai kandidat lokasi taman baru.

Setiap piksel dapat diaudit melalui **SHAP (GradientExplainer)**. Pengguna mengklik peta, lalu sistem menampilkan kontribusi tiap variabel terhadap indeks kesesuaian di titik itu, berdampingan dengan nilai fisik aslinya.

### 1.2 Konteks akademis dan perencanaan tata ruang

```mermaid
flowchart LR
    A["Kebutuhan RTH publik<br/>Kota Batu"] --> B["Keterbatasan lahan<br/>dan topografi berat"]
    B --> C["Penentuan lokasi taman<br/>sering berbasis aset/usulan"]
    C --> D{"Butuh dasar<br/>berbasis bukti"}
    D --> E["Model 2D-CNN<br/>belajar dari taman eksisting"]
    E --> F["Indeks Kesesuaian 0–1<br/>+ 4 Kelas"]
    F --> G["SHAP lokal<br/>per piksel"]
    G --> H["SIRIH-BATU<br/>WebGIS transparan"]
    H --> I["Prioritas lokasi<br/>taman baru"]
```

- **Wilayah studi:** Kota Batu — 3 kecamatan (Batu, Bumiaji, Junrejo), 24 desa/kelurahan.
- **Taman eksisting (label Y):** 1.052 piksel ≈ **94,68 ha** atau **0,50 %** wilayah studi. Ketimpangan kelas ini ditangani dengan *background sampling* rasio 1 : 3, *class weight*, dan augmentasi geometri 8×.
- **Nilai tambah ilmiah:** Model divalidasi lintas wilayah (*Spatial Block CV* 4 × 2) untuk mencegah kebocoran spasial. Model juga dibandingkan dengan *baseline* Random Forest piksel tunggal.

### 1.3 Pernyataan masalah

1. Hasil *deep learning* spasial sering disajikan sebagai peta statis dan "kotak hitam". Penguji dan perencana tidak dapat memverifikasi alasan suatu lokasi dinilai sesuai.
2. Raster multi-variabel sulit dibandingkan secara interaktif di perangkat lunak desktop oleh pengguna non-GIS.
3. Belum ada antarmuka yang menghubungkan **angka model** (indeks, SHAP) dengan **konteks fisik** (lereng, jarak jalan, tutupan lahan) dan **unit administrasi** (desa/kecamatan).

### 1.4 Tujuan produk dan metrik keberhasilan

| ID | Tujuan | Metrik keberhasilan (terukur) |
| :-- | :-- | :-- |
| G1 | Menyajikan hasil pemodelan secara akurat | 100 % nilai piksel yang ditampilkan sama dengan GeoTIFF sumber (toleransi float ≤ 1e-6) pada 50 titik uji acak |
| G2 | Membuat prediksi dapat diaudit | Pengguna dapat mengaudit 3 titik berbeda dalam < 2 menit (skenario penguji) |
| G3 | Mendukung keputusan perencanaan | Dashboard menampilkan peringkat desa berdasarkan luas kandidat "Sangat Sesuai non-taman" |
| G4 | Transparansi metodologi | Seluruh metrik Sel 11 tampil otomatis dari pipeline, tanpa ketik manual |
| G5 | Responsif | p95 respons `/api/v1/inspect` < 250 ms; peta interaktif < 3 detik pada koneksi 10 Mbps |

### 1.5 Target pengguna (diadaptasi dari persona brand guideline)

| Persona | Peran | Kebutuhan utama di SIRIH-BATU | Indikator sukses |
| :-- | :-- | :-- | :-- |
| **Dosen penguji / peneliti GeoAI** | Mengaudit validitas model | Klik piksel kontras; periksa `base_value`, arah SHAP, nilai fisik; lihat Spatial CV | Audit 3 titik < 2 menit tanpa anomali teori |
| **Mahasiswa / analis PWK** | Menyusun studi kasus | Overlay batas desa; bandingkan beberapa titik; salin angka | Matriks 4 studi kasus desa < 30 menit |
| **Perencana Bappeda / DLH** | Menentukan prioritas lokasi | Dashboard peringkat desa; ekspor titik prioritas | 5 zona prioritas teridentifikasi dalam 1 rapat |
| **Konsultan / pengembang kawasan** | Mengevaluasi tapak | Klik persil; baca faktor pendorong; tentukan rekomendasi | 2 rekomendasi desain < 10 menit |

### 1.6 Ruang lingkup

| Masuk lingkup (v1.0) | Di luar lingkup (v1.0) |
| :-- | :-- |
| Landing page, Peta Utama, Dashboard Statistik, Informasi Model | Pelatihan ulang model dari web |
| 11 layer (2 vektor + 9 raster), 3 basemap OpenFreeMap | Unggah data oleh pengguna |
| Inspeksi piksel + grafik SHAP lokal (precomputed) | Narasi berbasis LLM (diganti narasi berbasis templat deterministik) |
| Ekspor CSV titik inspeksi dan PNG grafik | Autentikasi pengguna / multi-tenant |
| Responsif desktop (≥ 1280 px) dan tablet (≥ 768 px) | Aplikasi mobile native; mode luring penuh |

---

## 2. Arsitektur Teknis & Pipeline Pre-processing Data

### 2.1 Rekomendasi stack

| Lapisan | Teknologi | Alasan |
| :-- | :-- | :-- |
| Frontend | **React 18 + TypeScript + Vite** | Tipe ketat untuk skema API; build cepat |
| Peta | **MapLibre GL JS v4+** | Open-source; kompatibel dengan style OpenFreeMap |
| Styling | **Tailwind CSS** + `styles/design-tokens.css` | Token brand terpusat sebagai CSS variables |
| State | **Zustand** (`stores/useMapStore.ts`) | Ringan; cocok untuk state peta lintas fitur |
| Data fetching | **TanStack Query** | Cache, *abort*, dan *retry* untuk `/inspect` dan `/stats` |
| Grafik | **Recharts** (dashboard) + **SVG kustom dengan d3-scale** (SHAP waterfall) | Kontrol penuh warna dan tipografi brand |
| Geometri klien | **@turf/boolean-point-in-polygon**, **@turf/bbox** | Validasi klik di luar batas sebelum memanggil API |
| Routing | **React Router v6** | `/`, `/peta`, `/dashboard`, `/metodologi` |
| Backend | **FastAPI + Rasterio + rio-tiler + pyproj + Shapely + Pydantic v2** | Sampling piksel, tile dinamis, validasi skema |
| Pipeline | **Python 3.11**, rasterio, rio-cogeo, geopandas, numpy, nbformat, tensorflow, shap, joblib | ETL offline; TensorFlow **hanya** di pipeline |
| Deploy | Docker Compose (frontend Nginx + backend Uvicorn) | Satu perintah untuk demo/sidang |

> **Keputusan arsitektur kunci:** Runtime backend **tidak memuat TensorFlow**. Semua nilai SHAP per piksel dihitung offline oleh pipeline dan disimpan sebagai lookup raster. Hasilnya: latensi rendah, image Docker kecil, dan hasil yang deterministik.

### 2.2 Diagram arsitektur sistem

```mermaid
flowchart TB
    subgraph RAW["data/raw (read-only)"]
        R1["X: 6 GeoTIFF<br/>EPSG:32749"]
        R2["Y: TamanEks.tif"]
        R3["Output CNN:<br/>Indeks + Kelas"]
        R4["paket_siap_shap/<br/>model, scaler, npz, metadata"]
        R5["GeoJSON Kecamatan & Desa"]
        R6["research/*.ipynb"]
    end

    subgraph PIPE["pipeline/ (Python ETL, offline)"]
        P1["01_validate_alignment.py"]
        P2["02_convert_to_cog.py"]
        P3["03_extract_model_artifacts.py"]
        P4["04_generate_zonal_stats.py"]
        P1 --> P2 --> P3 --> P4
    end

    subgraph PROC["data/processed (web-ready)"]
        C1["cog/*.tif<br/>COG EPSG:3857"]
        C2["vector/*.geojson<br/>EPSG:4326 teroptimasi"]
        C3["shap/shap_lookup_32749.tif<br/>+ shap_config.json"]
        C4["model/model_card.json"]
        C5["stats/*.json"]
        C6["manifest.json"]
    end

    subgraph BE["backend/ (FastAPI)"]
        B1["/api/v1/tiles"]
        B2["/api/v1/inspect"]
        B3["/api/v1/stats"]
        B4["/api/v1/model"]
        B5["/api/v1/layers"]
    end

    subgraph FE["frontend/ (React + MapLibre)"]
        F1["features/landing"]
        F2["features/map-explorer"]
        F3["features/shap-inspector"]
        F4["features/dashboard"]
        F5["features/model-info"]
    end

    OFM["OpenFreeMap<br/>bright / positron / dark"]

    RAW --> PIPE --> PROC --> BE --> FE
    OFM --> F2
    C2 -.->|statis| F2
```

### 2.3 Pipeline pre-processing data

```mermaid
flowchart TD
    S((Mulai)) --> V1["01_validate_alignment.py"]
    V1 --> V1a{"Semua raster<br/>447×762, 30 m,<br/>EPSG:32749?"}
    V1a -- Tidak --> X1["Gagal: tulis<br/>alignment_report.json<br/>exit 1"]
    V1a -- Ya --> V1b{"Origin sama<br/>dengan acuan?"}
    V1b -- "Tidak (LandCover)" --> V1c["Terapkan kebijakan<br/>index-aligned<br/>+ catat offset"]
    V1b -- Ya --> V2
    V1c --> V2["02_convert_to_cog.py"]
    V2 --> V2a["Set NoData eksplisit"]
    V2a --> V2b["Reproyeksi ke EPSG:3857<br/>nearest (kategori)<br/>bilinear (kontinu, hanya tampilan)"]
    V2b --> V2c["Tulis COG<br/>DEFLATE, blok 256,<br/>overview 2,4,8"]
    V2c --> V2d["GeoJSON → EPSG:4326,<br/>buang Z, simplify 2 m,<br/>presisi 6 desimal"]
    V2d --> V3["03_extract_model_artifacts.py"]
    V3 --> V3a["Parse CNN_Taman.ipynb:<br/>metrik Sel 11, CV, RF,<br/>luas kelas"]
    V3a --> V3b["Muat model .keras<br/>+ ekstrak scaler ke JSON"]
    V3b --> V3c["Bangun ulang X_stack<br/>10 kanal (urutan metadata)"]
    V3c --> V3d["Prediksi ulang seluruh grid<br/>bandingkan dengan<br/>CNN_Indeks (|Δ| ≤ 1e-4)"]
    V3d --> V3e["GradientExplainer<br/>per piksel valid"]
    V3e --> V3f["Tulis shap_lookup_32749.tif<br/>21 band + shap_config.json<br/>+ model_card.json"]
    V3f --> V4["04_generate_zonal_stats.py"]
    V4 --> V4a["Rasterisasi desa/kecamatan<br/>ke grid 32749"]
    V4a --> V4b["Luas per kelas, mean indeks,<br/>taman eksisting, kandidat,<br/>dominant SHAP per desa"]
    V4b --> V4c["Tulis stats/*.json<br/>+ manifest.json"]
    V4c --> E((Selesai))
```

#### 2.3.1 Spesifikasi tiap script

| Script | Input | Proses inti | Output | Gerbang mutu (gagal = exit ≠ 0) |
| :-- | :-- | :-- | :-- | :-- |
| `01_validate_alignment.py` | Semua `.tif` di `data/raw/` | Baca `shape`, `transform`, `crs`, `dtype`, `nodata`, statistik min/max/NaN %. Bandingkan dengan grid acuan `Elevasi.tif`. | `data/processed/reports/alignment_report.json` | Shape ≠ 447×762, CRS ≠ 32749, atau resolusi ≠ 30 m. Offset origin **< 1 piksel** = peringatan; **≥ 1 piksel** = gagal. |
| `02_convert_to_cog.py` | Raster tervalidasi + GeoJSON | Reproyeksi ke EPSG:3857 dengan resampling sesuai tipe; tulis COG; konversi GeoJSON. | `data/processed/cog/{layer_id}.tif`, `data/processed/vector/{admin_kecamatan,admin_desa,kota_boundary}.geojson` | `rio cogeo validate` lolos. GeoJSON < 300 KB per berkas. |
| `03_extract_model_artifacts.py` | `research/CNN_Taman.ipynb`, `paket_siap_shap/*`, raster X | Parse output sel bertitel *"Uji Akhir Independen pada Test Set (15%)"*; hitung SHAP per piksel. | `data/processed/model/model_card.json`, `data/processed/model/scaler.json`, `data/processed/shap/shap_lookup_32749.tif`, `data/processed/shap/shap_config.json` | Prediksi ulang vs `CNN_Indeks_Kesesuaian_Taman.tif`: max \|Δ\| ≤ 1e-4. Aditivitas: median \|Σ SHAP + base − prediksi\| ≤ 0,05. |
| `04_generate_zonal_stats.py` | Raster kelas/indeks/Y/X, lookup SHAP, GeoJSON 32749 | Rasterisasi poligon (pusat piksel); agregasi zonal. | `data/processed/stats/{kota,kecamatan,desa,histogram}.json`, `data/processed/manifest.json` | Σ luas kelas per kota = 19.120,23 ha (± 0,01). |

#### 2.3.2 Ekstraksi otomatis metrik "Sel 11"

"Sel 11" adalah **sel kode ke-11** di `CNN_Taman.ipynb` (indeks sel absolut 21). Sel ini berada di bawah judul markdown *"Uji Akhir Independen pada Test Set (15%)"*. Pipeline **mencari sel berdasarkan judul**, bukan berdasarkan nomor, agar tetap tahan terhadap penyisipan sel.

```python
# pipeline/lib/notebook_metrics.py (sketsa)
import re, nbformat

ANCHOR = "Uji Akhir Independen pada Test Set"

def extract_test_metrics(nb_path: str) -> dict:
    nb = nbformat.read(nb_path, as_version=4)
    idx = next(i for i, c in enumerate(nb.cells)
               if c.cell_type == "markdown" and ANCHOR in "".join(c.source))
    code = next(c for c in nb.cells[idx + 1:] if c.cell_type == "code")
    text = "".join(o.get("text", "") for o in code.outputs if o.output_type == "stream")
    m = {
        "auc_cnn": float(re.search(r"Test AUC 2D-CNN.*?:\s*([\d.]+)", text).group(1)),
        "auc_rf":  float(re.search(r"Test AUC Random Forest\s*:\s*([\d.]+)", text).group(1)),
    }
    for label in ("Background", "Taman"):
        p, r, f1, s = re.search(rf"{label}\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)", text).groups()
        m[label.lower()] = {"precision": float(p), "recall": float(r), "f1": float(f1), "support": int(s)}
    m["accuracy"] = float(re.search(r"accuracy\s+([\d.]+)\s+\d+", text).group(1))
    for avg in ("macro avg", "weighted avg"):
        p, r, f1, s = re.search(rf"{avg}\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)", text).groups()
        m[avg.replace(" ", "_")] = {"precision": float(p), "recall": float(r), "f1": float(f1)}
    return m
```

**Nilai yang harus dihasilkan pipeline (nilai acuan hasil audit):**

| Metrik (Test Set 15 %, n = 157) | 2D-CNN | Random Forest (baseline) |
| :-- | --: | --: |
| **ROC-AUC** | **0,9213** | 0,9174 |
| Accuracy (ambang 0,5) | **0,8280** | — |
| Precision — Taman | 0,6071 | — |
| Recall — Taman | **0,8718** | — |
| F1 — Taman | 0,7158 | — |
| Precision / Recall / F1 — Background | 0,9505 / 0,8136 / 0,8767 | — |
| Macro avg F1 | 0,7963 | — |
| Weighted avg F1 | 0,8367 | — |
| Support | Taman 39, Background 118 | — |

Confusion matrix turunan (dihitung pipeline dari precision/recall/support):

|  | Prediksi Background | Prediksi Taman |
| :-- | --: | --: |
| **Aktual Background (118)** | 96 (TN) | 22 (FP) |
| **Aktual Taman (39)** | 5 (FN) | 34 (TP) |

Metrik pelengkap yang juga diekstrak:

| Metrik | Nilai | Sumber sel |
| :-- | :-- | :-- |
| Spatial Block CV AUC (7 blok valid dari 8) | **0,8279 ± 0,0812** | "Spatial Block Cross-Validation" |
| AUC per blok | B0 0,8081 · B2 0,7949 · B3 0,9900 · B4 0,7882 · B5 0,8064 · B6 0,8910 · B7 0,7165 | idem |
| Jumlah sampel | Taman 261 · Background 783 · Train (augmentasi) 5.840 · Val 157 · Test 157 | "Pemotongan Patch…" |
| Parameter model | 104.481 (trainable 104.033) | "Arsitektur Model 2D-CNN" |
| Class weight | {0: 0,667; 1: 1,995} | "Siklus Pelatihan" |

### 2.4 Mekanisme penyajian `paket_siap_shap` saat klik peta

#### 2.4.1 Strategi: *precomputed lookup raster*

| Opsi | Deskripsi | Latensi | Kompleksitas runtime | Keputusan |
| :-- | :-- | :-- | :-- | :-- |
| **A. Lookup raster precomputed** | Pipeline menghitung SHAP untuk 212.447 piksel valid dan menyimpannya sebagai GeoTIFF 21 band | ~5–20 ms | Rendah (rasterio saja) | ✅ **Dipilih** |
| B. SHAP on-demand | Backend memuat TF + GradientExplainer lalu menghitung per klik | 1–4 s | Tinggi (TF ±500 MB, GPU opsional) | ❌ Hanya mode riset |

#### 2.4.2 Struktur `shap_lookup_32749.tif`

> Lookup **tetap di EPSG:32749 grid asli**, tidak direproyeksi. Reproyeksi akan me-*resample* nilai SHAP sehingga nilai tidak lagi identik dengan model. Backend mentransformasi koordinat klik (EPSG:4326) ke 32749, lalu membaca piksel secara langsung.

| Band | Isi | Tipe | NoData |
| :-- | :-- | :-- | :-- |
| 1 | Indeks kesesuaian (prediksi ulang model) | float32 | -9999 |
| 2–11 | Nilai SHAP per fitur (Σ atas jendela 15 × 15), urutan = `feature_names` | float32 | -9999 |
| 12–21 | Nilai fisik rata-rata jendela 15 × 15 (skala asli; kanal LC = proporsi 0–1) | float32 | -9999 |

Nilai **piksel pusat** (bukan rata-rata jendela) dibaca langsung dari COG variabel X di grid 32749 asli. Panel menampilkan keduanya: *"Lereng: 4,2 (titik) · 6,8 (rerata 450 m)"*.

`shap_config.json`:

```json
{
  "crs": "EPSG:32749",
  "grid": { "width": 447, "height": 762, "res": 30, "origin": [662520, 9144960] },
  "base_value": 0.0,
  "base_value_note": "mean(model.predict(X_background)) — diisi pipeline",
  "window_size": 15,
  "feature_names": ["NDVI","Elevasi","PD","Slope","RD","LC_Tree","LC_Crops","LC_Built_Area","LC_Bare_Ground","LC_Rangeland"],
  "n_continuous": 5,
  "band_map": { "prediction": 1, "shap_start": 2, "window_value_start": 12 },
  "explainer": "shap.GradientExplainer",
  "n_background": 100,
  "stride": 1,
  "additivity_median_abs_error": 0.0
}
```

#### 2.4.3 Diagram sekuens klik peta

```mermaid
sequenceDiagram
    autonumber
    actor U as Pengguna
    participant M as MapLibre (map-explorer)
    participant S as useMapStore
    participant I as shap-inspector
    participant A as FastAPI /api/v1/inspect
    participant L as shap_lookup_32749.tif
    participant X as COG variabel X (32749)

    U->>M: Klik peta (lng, lat)
    M->>M: turf.booleanPointInPolygon(kota_boundary)
    alt Di luar Kota Batu
        M-->>U: Toast "Titik di luar wilayah kajian Kota Batu"
    else Di dalam
        M->>S: setInspectPoint({lng, lat})
        S->>I: buka panel kanan (state: loading)
        I->>A: GET /inspect?lat&lon (AbortController membatalkan request sebelumnya)
        A->>A: pyproj 4326 → 32749; hitung row/col
        A->>L: baca 21 band di (row, col)
        A->>X: baca nilai pusat 6 variabel + kelas + taman eksisting
        alt Piksel NoData
            A-->>I: 200 {status: "NODATA", reason}
            I-->>U: Kartu kosong + penjelasan
        else Valid
            A-->>I: 200 InspectResponse
            I->>I: urutkan |SHAP|, render waterfall + narasi templat
            I-->>U: Panel SHAP lengkap
        end
    end
```

#### 2.4.4 Kontrak API

| Endpoint | Metode | Parameter | Respons | Cache |
| :-- | :-- | :-- | :-- | :-- |
| `/api/v1/health` | GET | — | `{status, data_version, model_version}` | no-store |
| `/api/v1/layers` | GET | — | Katalog layer dari `manifest.json` (id, judul, tipe, statistik, URL tile) | 1 jam |
| `/api/v1/tiles/{layer_id}/{z}/{x}/{y}.png` | GET | `layer_id` ∈ katalog | PNG 256 px RGBA terwarnai sesuai colormap | `public, max-age=86400, immutable` + ETag versi data |
| `/api/v1/inspect` | GET | `lat` (−90..90), `lon` (−180..180) | `InspectResponse` | `max-age=3600` (kunci = row/col) |
| `/api/v1/stats` | GET | `level` ∈ {`kota`,`kecamatan`,`desa`}, `id` (opsional) | Statistik zonal | 1 jam |
| `/api/v1/model` | GET | — | `model_card.json` | 1 jam |

**Skema `InspectResponse` (Pydantic / TypeScript):**

```ts
// frontend/src/features/shap-inspector/types.ts
export interface InspectResponse {
  status: "OK" | "NODATA" | "OUTSIDE_STUDY_AREA";
  reason?: string;                         // contoh: "Piksel tertutup awan pada data tutupan lahan"
  koordinat: { lat: number; lon: number; utm_x: number; utm_y: number; row: number; col: number };
  admin: { desa: string | null; kecamatan: string | null };
  model?: {
    indeks: number;                        // 0–1, dari band 1
    kelas: 1 | 2 | 3 | 4;
    kelas_label: "Tidak Sesuai" | "Kurang Sesuai" | "Cukup Sesuai" | "Sangat Sesuai";
    taman_eksisting: boolean;              // piksel = 1 pada TamanEks.tif
  };
  shap?: {
    base_value: number;
    prediksi: number;
    sum_shap: number;                      // Σ kontribusi
    additivity_gap: number;                // |base + sum − prediksi|
    kontribusi: Array<{
      fitur: string;                       // "Slope"
      label: string;                       // "Kemiringan Lereng"
      shap: number;                        // +0.214
      nilai_titik: number | null;          // nilai piksel pusat (skala asli)
      nilai_jendela: number;               // rerata 15×15 (LC = proporsi 0–1)
      satuan: string;                      // "°", "m", "mdpl", "%"
      arah: "menaikkan" | "menurunkan";
    }>;                                    // terurut |shap| menurun
  };
  flags: {
    tepi_wilayah: boolean;                 // jendela 15×15 memuat piksel NoData yang diimputasi mean
    tepi_grid: boolean;                    // jendela memakai reflect padding (≤ 7 px dari tepi grid)
  };
  data_version: string;
}
```

**Kode error:**

| HTTP | `code` | Kondisi |
| :-- | :-- | :-- |
| 422 | `INVALID_COORDINATE` | `lat`/`lon` tidak numerik atau di luar rentang |
| 200 | `OUTSIDE_STUDY_AREA` (status) | Di luar extent grid atau di luar poligon Kota Batu |
| 200 | `NODATA` (status) | Di dalam poligon tetapi piksel bernilai NoData |
| 503 | `DATA_NOT_READY` | `manifest.json` atau lookup tidak ditemukan saat startup |

### 2.5 Strategi penyajian raster

```mermaid
flowchart LR
    COG["COG EPSG:3857<br/>data/processed/cog"] --> RT["rio-tiler<br/>(FastAPI)"]
    CM["Colormap dari<br/>layers manifest"] --> RT
    RT --> PNG["PNG 256 px<br/>RGBA"]
    PNG --> CACHE["LRU cache in-memory<br/>+ HTTP Cache-Control"]
    CACHE --> ML["MapLibre raster source<br/>minzoom 10, maxzoom 14<br/>(overzoom s.d. 18)"]
    COG -.->|"opsional: make tiles-static"| STATIC["XYZ PNG statis<br/>untuk hosting tanpa backend"]
```

- **Zoom asli:** 30 m/piksel ≈ zoom 12–13 di lintang −7,8°. Source `maxzoom: 14`. MapLibre melakukan *overzoom* sampai zoom 18.
- **Resampling di klien:** `raster-resampling: "nearest"` untuk semua layer. Batas piksel 30 m tetap terlihat jujur, tidak dihaluskan.
- **Volume data:** ±1 MB per layer COG. Seluruh tile z10–z14 untuk 9 layer < 40 MB.

### 2.6 Struktur folder monorepo

```text
sirih-batu/
├── README.md
├── Makefile                          # make pipeline | make dev | make build | make tiles-static
├── docker-compose.yml
├── .env.example                      # API_BASE_URL, DATA_DIR, CORS_ORIGINS
├── docs/
│   ├── PRD_SIRIH-BATU.md             # dokumen ini
│   └── adr/                          # Architecture Decision Records (001-precomputed-shap.md, dst.)
│
├── data/
│   ├── raw/                          # READ-ONLY. Salinan persis dari "Data WebGIS/"
│   │   ├── x/                        # Elevasi.tif, Slope.tif, LandCover_447x762.tif, NDVI.tif, PD.tif, "Jarak ke Jaringan Jalan.tif"
│   │   ├── y/                        # TamanEks.tif
│   │   ├── model_output/             # CNN_Indeks_Kesesuaian_Taman.tif, CNN_Kelas_Kesesuaian_Taman.tif (+ .aux.xml)
│   │   ├── paket_siap_shap/          # cnn_taman_model.keras, feature_scaler.pkl, shap_input_tensors.npz, shap_metadata.json
│   │   └── admin/                    # "Administrasi Kecamatan.geojson", "Administrasi Desa.geojson" (+ .qmd)
│   └── processed/                    # DIHASILKAN PIPELINE. Jangan edit manual
│       ├── manifest.json             # versi data, hash berkas, katalog layer
│       ├── reports/alignment_report.json
│       ├── cog/                      # {layer_id}.tif — COG EPSG:3857
│       ├── vector/                   # admin_kecamatan.geojson, admin_desa.geojson, kota_boundary.geojson (EPSG:4326)
│       ├── shap/                     # shap_lookup_32749.tif, shap_config.json
│       ├── model/                    # model_card.json, scaler.json
│       └── stats/                    # kota.json, kecamatan.json, desa.json, histogram.json
│
├── research/                         # Arsip akademis — TIDAK diimpor runtime
│   ├── CNN_Taman.ipynb
│   ├── SHAP_Taman.ipynb
│   └── README.md                     # catatan: Sel 5 SHAP_Taman memakai konfigurasi UHI lama (lihat PRD §0 A2)
│
├── pipeline/
│   ├── pyproject.toml                # rasterio, rio-cogeo, geopandas, nbformat, tensorflow, shap, joblib, scikit-learn
│   ├── config.py                     # path, grid acuan, LAYER_SPECS (sumber tunggal nama/satuan/resampling)
│   ├── lib/
│   │   ├── grid.py                   # assert_reference_grid(), REFERENCE_TRANSFORM
│   │   ├── notebook_metrics.py       # extract_test_metrics(), extract_cv(), extract_class_area()
│   │   └── io.py                     # write_cog(), write_json() dengan hash SHA-256
│   ├── 01_validate_alignment.py
│   ├── 02_convert_to_cog.py
│   ├── 03_extract_model_artifacts.py
│   ├── 04_generate_zonal_stats.py
│   └── tests/                        # pytest: test_grid.py, test_metrics_parse.py, test_shap_additivity.py
│
├── backend/
│   ├── pyproject.toml                # fastapi, uvicorn, rasterio, rio-tiler, pyproj, shapely, pydantic (TANPA tensorflow)
│   ├── Dockerfile
│   ├── app/
│   │   ├── main.py                   # create_app(), CORS, lifespan (buka dataset sekali)
│   │   ├── core/config.py            # Settings (pydantic-settings)
│   │   ├── core/datasets.py          # DatasetRegistry: handle rasterio terbuka + lock
│   │   ├── api/v1/
│   │   │   ├── inspect.py            # GET /api/v1/inspect
│   │   │   ├── stats.py              # GET /api/v1/stats
│   │   │   ├── tiles.py              # GET /api/v1/tiles/{layer_id}/{z}/{x}/{y}.png
│   │   │   ├── layers.py             # GET /api/v1/layers
│   │   │   └── model.py              # GET /api/v1/model
│   │   ├── schemas/                  # inspect.py, stats.py, layers.py (Pydantic v2)
│   │   └── services/
│   │       ├── sampler.py            # 4326→32749, row/col, baca band
│   │       ├── admin_lookup.py       # point-in-polygon desa/kecamatan (Shapely STRtree)
│   │       └── colormaps.py          # colormap dari manifest
│   └── tests/                        # test_inspect.py (50 titik referensi), test_tiles.py, test_stats.py
│
└── frontend/
    ├── package.json
    ├── vite.config.ts
    ├── tailwind.config.ts            # memetakan CSS variables design-tokens ke utilitas Tailwind
    ├── index.html                    # favicon = icon-light.svg; preload font
    ├── public/
    │   ├── fonts/                    # woff2 hasil ekstraksi Font/*.zip (subset latin)
    │   ├── data/vector/              # salinan GeoJSON processed (disajikan statis)
    │   └── images/                   # park-1..4.webp (dioptimasi dari Stock Images)
    └── src/
        ├── main.tsx
        ├── App.tsx                   # router: / , /peta , /dashboard , /metodologi
        ├── assets/brand/             # logo-primary-dark.svg, logo-primary-light.svg, icon-*.svg, wordmark-*.svg (teks → outline)
        ├── styles/
        │   ├── design-tokens.css     # SATU-SATUNYA sumber warna, font, radius, shadow
        │   ├── fonts.css             # @font-face self-hosted
        │   └── globals.css
        ├── config/
        │   ├── layers.ts             # urutan z-index, id, judul, legenda, opasitas default
        │   ├── basemaps.ts           # 3 style OpenFreeMap
        │   └── map.ts                # bounds Kota Batu, zoom min/max, center
        ├── stores/
        │   └── useMapStore.ts        # basemap, layer state, inspectPoint, panel state
        ├── lib/
        │   ├── api.ts                # klien fetch bertipe + base URL
        │   ├── format.ts             # Intl.NumberFormat("id-ID"), formatCoord, formatShap
        │   └── narrative.ts          # narasi templat deterministik dari kontribusi SHAP
        ├── components/               # Navbar, Footer, Card, Badge, Slider, Toggle, Skeleton, Toast, EmptyState
        └── features/
            ├── landing/              # LandingPage, Hero, AboutPlatform, AccuracyCards, CtaExplore
            ├── map-explorer/         # MapPage, MapCanvas, LayerSidebar, LayerItem, OpacitySlider, Legend,
            │                         # BasemapSwitcher, MapInfoBar (skala, koordinat, zoom), HomeButton
            ├── shap-inspector/       # InspectorPanel, ShapWaterfall, ValueTable, NarrativeBlock, ComparePins
            ├── dashboard/            # DashboardPage, KpiRow, ClassByKecamatanChart, DesaRankingTable,
            │                         # IndexHistogram, GlobalShapChart
            └── model-info/           # ModelInfoPage, Methodology, PipelineDiagram, AccuracySection,
                                      # VariableTable, CnnArchitecture, Limitations
```

**Aturan batas lapisan (dipaksa lewat review/CI):**

1. `frontend/` **tidak pernah** membaca `data/raw/`.
2. `backend/` **hanya** membaca `data/processed/`.
3. `research/` **tidak diimpor** oleh kode mana pun. Folder ini hanya dibaca oleh `pipeline/lib/notebook_metrics.py`.
4. Semua angka model di UI berasal dari `model_card.json`. Angka tidak boleh di-*hardcode*.

---

## 3. Panduan Desain & Identitas Visual

### 3.1 Prinsip

1. **Peta adalah pahlawan.** UI chrome memakai *botanical slate* yang netral agar tidak bersaing dengan warna kartografi.
2. **Angka selalu monospace** dan sejajar (`tabular-nums`).
3. **Grafik SHAP selalu di kartu putih**, tidak pernah transparan di atas peta.
4. **Biru jenuh dicadangkan untuk SHAP negatif** (`#4575b4`). Tidak ada elemen UI atau kartografi lain yang memakai biru jenuh.

### 3.2 Token warna → `styles/design-tokens.css`

```css
/* frontend/src/styles/design-tokens.css
   Sumber: BRAND IDENTITIY GUIDELINE.md §3 + warna aktual berkas Logo/*.svg */
:root {
  /* ---------- UI Chrome ---------- */
  --color-primary:          #14532D; /* Batu Forest Green — header, CTA, tab aktif, focus ring */
  --color-primary-accent:   #4ADE80; /* Leaf Accent (logo varian gelap) — hanya di atas latar gelap */
  --color-secondary:        #334155; /* Basalt Slate — tombol sekunder, ikon kontrol */
  --color-surface-canvas:   #F8FAFC; /* Alabaster Mist — latar halaman, sidebar */
  --color-surface-card:     #FFFFFF; /* Pure White — kartu SHAP, pop-up, modal */
  --color-border:           #E2E8F0; /* Stone Hairline */
  --color-text-primary:     #0F172A; /* Charcoal Ink */
  --color-text-secondary:   #475569; /* Muted Slate */
  --color-text-inverse:     #F8FAFC;

  /* ---------- Kartografi: 4 kelas kesesuaian ---------- */
  --class-1: #FEF3C7; /* Tidak Sesuai  — Pale Canopy Sand */
  --class-2: #F59E0B; /* Kurang Sesuai — Alpine Amber */
  --class-3: #D9480F; /* Cukup Sesuai  — Terracotta Heat */
  --class-4: #67001F; /* Sangat Sesuai — Deep Basalt Crimson */
  --class-1-text: #0F172A; --class-2-text: #0F172A;
  --class-3-text: #FFFFFF; --class-4-text: #FFFFFF;

  /* ---------- SHAP ---------- */
  --shap-positive: #D73027; /* menaikkan indeks kesesuaian */
  --shap-negative: #4575B4; /* menurunkan indeks kesesuaian */
  --shap-base:     #94A3B8; /* garis base value */

  /* ---------- Penanda klik ---------- */
  --marker-fill: #0F172A;
  --marker-ring: #FFFFFF;   /* ring 2 px */

  /* ---------- Status ---------- */
  --status-success: #15803D;
  --status-warning: #B45309;
  --status-danger:  #B91C1C;

  /* ---------- Tipografi ---------- */
  --font-logo:    "Bricolage Grotesque", system-ui, sans-serif;  /* hanya logo/hero display */
  --font-heading: "Plus Jakarta Sans", system-ui, sans-serif;    /* 600, 700 */
  --font-body:    "Inter", system-ui, sans-serif;                /* 400, 500, 600 */
  --font-mono:    "JetBrains Mono", ui-monospace, monospace;     /* 500 + tabular-nums */

  /* ---------- Bentuk & elevasi ---------- */
  --radius-sm: 2px;   /* gaung grid logo */
  --radius-md: 8px;
  --radius-lg: 12px;
  --shadow-panel: 0 4px 16px rgba(15, 23, 42, 0.08);
  --shadow-float: 0 2px 6px rgba(15, 23, 42, 0.15);

  /* ---------- Layout ---------- */
  --navbar-h: 56px;
  --sidebar-left-w: 320px;
  --sidebar-right-w: 400px;
}

[data-basemap="dark"] {
  --map-admin-line: #E2E8F0;
  --map-label-halo: #0F172A;
}
:root, [data-basemap="bright"], [data-basemap="positron"] {
  --map-admin-line: #0F172A;
  --map-label-halo: #FFFFFF;
}
```

**Pemetaan Tailwind (`tailwind.config.ts`):**

```ts
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: { DEFAULT: "var(--color-primary)", accent: "var(--color-primary-accent)" },
        secondary: "var(--color-secondary)",
        canvas: "var(--color-surface-canvas)",
        card: "var(--color-surface-card)",
        hairline: "var(--color-border)",
        ink: { DEFAULT: "var(--color-text-primary)", muted: "var(--color-text-secondary)" },
        kelas: { 1: "var(--class-1)", 2: "var(--class-2)", 3: "var(--class-3)", 4: "var(--class-4)" },
        shap: { pos: "var(--shap-positive)", neg: "var(--shap-negative)" },
      },
      fontFamily: {
        logo: "var(--font-logo)", heading: "var(--font-heading)",
        body: "var(--font-body)", mono: "var(--font-mono)",
      },
      borderRadius: { sm: "var(--radius-sm)", md: "var(--radius-md)", lg: "var(--radius-lg)" },
    },
  },
};
```

### 3.3 Tipografi

Font disajikan **self-hosted** dari `Data WebGIS/Font/*.zip`. File diekstrak, di-*subset* ke Latin + Latin Extended, lalu dikonversi ke `.woff2`. Tautan Google Fonts di guideline hanya dipakai sebagai *fallback* saat pengembangan.

| Komponen | Font | Bobot | Ukuran & properti |
| :-- | :-- | :-- | :-- |
| Logo, hero display landing | Bricolage Grotesque | 800 | 40–56 px, `letter-spacing: 0.02em` |
| Judul halaman | Plus Jakarta Sans | 700 | 28–32 px, `-0.01em` |
| Judul sidebar & panel SHAP | Plus Jakarta Sans | 700 | 16–18 px, `-0.01em` |
| Judul sub-bagian layer | Plus Jakarta Sans | 600 | 12 px, `uppercase`, `0.04em` |
| Navbar, nama layer | Inter | 500 | 13 px |
| Label legenda | Inter | 500 | 12 px (label), 11 px (keterangan) |
| Paragraf, narasi | Inter | 400 | 13–16 px, `line-height: 1.6` |
| Tombol | Inter | 600 | 14 px |
| Koordinat, skala, nilai, SHAP, rentang legenda | JetBrains Mono | 500 | 11–12 px, `font-variant-numeric: tabular-nums` |
| Angka KPI besar | JetBrains Mono | 500 | 28–36 px, `tabular-nums` |

**Format angka:** Narasi dan nilai memakai `Intl.NumberFormat("id-ID")` (desimal koma: `0,864`; ribuan titik: `19.120,23 ha`). Koordinat geografis memakai titik desimal (`-7.8712, 112.5268`) karena itu konvensi internasional untuk *copy-paste* ke GIS. Nilai SHAP selalu bertanda (`+0,214` / `−0,084`).

### 3.4 Aturan penggunaan logo

| Aset | Pakai di | Latar minimum |
| :-- | :-- | :-- |
| `logo-primary-dark.svg` (daun `#4ADE80`, grid `#E2E8F0`, teks `#F8FAFC`) | Hero landing, footer, navbar mode gelap | `#14532D` atau `#0F172A` |
| `logo-primary-light.svg` (daun `#14532D`, grid `#334155`, teks `#0F172A`) | Navbar halaman Peta/Dashboard/Metodologi | `#FFFFFF` atau `#F8FAFC` |
| `icon-light.svg` / `icon-dark.svg` | Favicon, tombol "Beranda" di peta, *watermark* ekspor PNG | Sesuai varian |
| `Wordmark-*.svg` | Judul cetak / ekspor laporan | Sesuai varian |

**Aturan:**

1. **Area bebas** di sekitar logo = tinggi satu sel grid logomark (± 25 % tinggi ikon) di keempat sisi.
2. **Lebar minimum:** logo primer 140 px; ikon 16 px (favicon) / 24 px (UI).
3. **Dilarang:** mengubah warna, merentang, memutar, memberi bayangan, atau menaruh logo langsung di atas foto tanpa overlay gelap ≥ 60 %.
4. **Teks logo wajib dikonversi ke path** sebelum dipakai sebagai `<img>` (temuan A5). Alternatif: impor sebagai komponen React (`vite-plugin-svgr`) setelah `fonts.css` dimuat.
5. **Rasio logo primer:** 264 × 64 (viewBox). Selalu skala proporsional.
6. **Lambang Kota Batu** (`Stock Images/batu sigil.jpeg`) **tidak** dipakai sebagai bagian identitas produk. Lambang hanya boleh muncul sebagai ilustrasi lokasi studi dengan keterangan, dan hanya jika izin penggunaan tersedia. Ini mencegah kesan bahwa produk adalah sistem resmi Pemkot.

### 3.5 Komponen UI kunci

```text
┌─ Navbar (56 px, putih, border-bottom hairline) ─────────────────────────────────────────┐
│ [logo-light 140px]   Beranda   Peta   Dashboard   Metodologi          ● API terhubung   │
└─────────────────────────────────────────────────────────────────────────────────────────┘
Tab aktif: teks #14532D + garis bawah 2 px #14532D. Status API: titik 8 px (#15803D / #B91C1C).

Kartu metrik:            Badge kelas:                 Tombol:
┌────────────────────┐   ┌──────────────┐             [■ Jelajahi Peta →]  primer: bg #14532D, teks #FFF
│ ROC-AUC (Test 15%) │   │ ■ Sangat     │                                  hover: #166534, focus ring 2px #4ADE80
│ 0,921              │   │   Sesuai     │             [  Metodologi   ]  sekunder: border #334155, teks #334155
│ RF baseline 0,917  │   └──────────────┘
└────────────────────┘   bg --class-4, teks --class-4-text
```

### 3.6 Adaptasi semantik dari guideline UHI ke konteks taman (temuan A3)

| Elemen di guideline (UHI) | Dipakai di SIRIH-BATU sebagai | Catatan |
| :-- | :-- | :-- |
| "Probabilitas UHI" | **Indeks Kesesuaian Lokasi Taman (0–1)** | — |
| Kelas 1–4 "Prioritas Intervensi" | **1 Tidak Sesuai · 2 Kurang Sesuai · 3 Cukup Sesuai · 4 Sangat Sesuai** | Ambang 0,25 / 0,50 / 0,75 (sama dengan notebook) |
| Palet Sand → Crimson (makin gelap = makin mendesak) | Makin gelap = **makin sesuai / makin prioritas** untuk taman baru | Palet tetap dipakai apa adanya; legenda wajib menulis "makin gelap = makin sesuai" |
| SHAP merah `#d73027` = pendorong panas | Merah = **menaikkan** indeks kesesuaian | Label tombol/legenda: "▲ menaikkan" / "▼ menurunkan" agar tidak dibaca sebagai "buruk" |
| SHAP biru `#4575b4` = faktor pendingin | Biru = **menurunkan** indeks kesesuaian | — |
| Opasitas default `CNN_Kelas_Prioritas_RTH` 72 % | Opasitas default `cnn-kelas` dan `cnn-indeks` **72 %** | — |
| Contoh mikrokopi NDBI/Albedo | Diganti contoh dengan 10 fitur model (lihat §4.3.4) | — |
| "Insight Naratif AI" | **Narasi otomatis berbasis templat** (deterministik, tanpa LLM) | LLM di luar lingkup v1.0 |

> ⚠️ **Keputusan terbuka D-01:** Palet Sand→Crimson secara intuitif bermakna "panas/bahaya". Untuk konteks taman, opsi alternatifnya adalah ramp hijau. PRD ini **mengikuti guideline** sebagai default. Perubahan palet cukup dilakukan di `design-tokens.css` dan `config/layers.ts`.

---

## 4. Spesifikasi Fungsional Detail & User Flow

### 4.1 Peta situs dan alur utama

```mermaid
flowchart LR
    L["/ Landing"] -->|"CTA Jelajahi WebGIS"| P["/peta Peta Utama"]
    L --> D["/dashboard"]
    L --> MI["/metodologi"]
    P <--> D
    P <--> MI
    D -->|"Klik baris desa"| P2["/peta?desa=Sisir<br/>zoom ke desa"]
    MI -->|"Lihat di peta"| P
    P -->|"Klik piksel"| SH["Panel SHAP kanan"]
    SH -->|"Pin & bandingkan"| CMP["Mode Bandingkan<br/>(maks 3 titik)"]
    SH -->|"Ekspor"| EX["CSV / PNG"]
```

```mermaid
stateDiagram-v2
    [*] --> Idle: Peta dimuat
    Idle --> Validating: Klik peta
    Validating --> OutOfArea: di luar poligon Kota Batu
    OutOfArea --> Idle: toast 3 detik
    Validating --> Loading: di dalam poligon
    Loading --> Loaded: status OK
    Loading --> NoData: status NODATA
    Loading --> Error: jaringan / 5xx
    Loading --> Loading: klik baru (abort request lama)
    Loaded --> Validating: klik titik lain
    NoData --> Validating: klik titik lain
    Error --> Loading: Coba lagi
    Loaded --> Idle: tutup panel / Esc
    NoData --> Idle: tutup panel / Esc
```

Prioritas: **P0** = wajib v1.0 · **P1** = sebaiknya · **P2** = opsional.

### 4.2 Landing Page (`/`)

#### 4.2.1 Wireframe

```text
┌──────────────────────────────────────────────────────────────────────────────────────┐
│ NAVBAR (transparan di atas hero → putih saat scroll > 40 px)                         │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ HERO  bg #14532D + foto taman (overlay #0F172A 70%)                                  │
│   [logo-primary-dark  ≥ 320px]                                                       │
│   Sistem Informasi Ruang Intervensi Hijau Kota Batu                                  │
│   "Temukan lokasi taman baru berbasis pola lingkungan taman eksisting —              │
│    dipetakan per 30 m dan dapat diaudit per piksel."                                 │
│   [■ Jelajahi WebGIS →]   [ Pelajari Metodologi ]                                    │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ TENTANG PLATFORM                                                                     │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐                                  │
│  │ 2D-CNN       │ │ SHAP per     │ │ Berbasis     │   Paragraf deskripsi (Inter 16)  │
│  │ konteks      │ │ piksel       │ │ unit desa    │   + filosofi nama SIRIH-BATU     │
│  │ 450 × 450 m  │ │ transparan   │ │ & kecamatan  │                                  │
│  └──────────────┘ └──────────────┘ └──────────────┘                                  │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ AKURASI MODEL  (Uji Akhir Independen, Test Set 15%, n = 157)                          │
│  ┌────────────┐ ┌────────────┐ ┌────────────┐ ┌──────────────────┐                   │
│  │ ROC-AUC    │ │ Accuracy   │ │ Recall     │ │ Spatial Block CV │                   │
│  │ 0,921      │ │ 82,8 %     │ │ Taman 87,2%│ │ AUC 0,828 ±0,081 │                   │
│  │ RF 0,917   │ │ ambang 0,5 │ │ F1 0,716   │ │ 7 blok wilayah   │                   │
│  └────────────┘ └────────────┘ └────────────┘ └──────────────────┘                   │
│  [Lihat detail metodologi →]                                                         │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ SEKILAS HASIL: 4 kartu luas kelas (ha, %) + mini-peta statis                         │
├──────────────────────────────────────────────────────────────────────────────────────┤
│ CTA BAWAH  bg #0F172A  [■ Jelajahi WebGIS →]                                         │
│ FOOTER: logo-dark, kredit data, atribusi OpenFreeMap/OSM, tahun, konteks akademik    │
└──────────────────────────────────────────────────────────────────────────────────────┘
```

#### 4.2.2 Konten "Tentang Platform" (draf mikrokopi)

> **SIRIH-BATU** memetakan kesesuaian lokasi taman di seluruh Kota Batu pada resolusi 30 m. Model 2D-CNN membaca konteks lingkungan seluas 450 × 450 m di sekitar setiap titik: lereng, elevasi, NDVI, kepadatan penduduk, jarak ke jalan, dan tutupan lahan. Model mempelajari pola tersebut dari 94,68 ha taman eksisting. Setiap angka di peta dapat dibuka: klik satu titik, lalu lihat variabel mana yang menaikkan atau menurunkan kesesuaiannya.
>
> **SIRIH** — *Sistem Informasi Ruang Intervensi Hijau* — merujuk pada tanaman sirih yang merambat adaptif di permukaan keras. **BATU** merujuk pada Kota Batu sekaligus permukaan terbangun yang perlu "diselimuti" ruang hijau.

#### 4.2.3 Kriteria penerimaan

| ID | Prioritas | Kriteria penerimaan |
| :-- | :-- | :-- |
| LP-01 | P0 | Hero menampilkan `logo-primary-dark` dengan lebar ≥ 320 px di desktop dan ≥ 200 px di tablet, di atas latar `#14532D` atau overlay gelap ≥ 60 %. |
| LP-02 | P0 | Wordmark logo tampil dengan bentuk huruf Bricolage Grotesque (bukan fallback). Diverifikasi dengan membandingkan tangkapan layar dengan SVG asli di Chrome dan Firefox. |
| LP-03 | P0 | Bagian "Akurasi Model" menampilkan ≥ 4 metrik yang **dibaca dari `/api/v1/model`**. Tidak ada angka metrik yang di-*hardcode* di kode frontend (diuji dengan grep `0.9213` di `src/` = 0 hasil). |
| LP-04 | P0 | Nilai yang tampil: AUC 0,921; Accuracy 82,8 %; Recall Taman 87,2 %; F1 Taman 0,716; Spatial CV 0,828 ± 0,081; RF baseline 0,917. |
| LP-05 | P0 | Tombol "Jelajahi WebGIS" berpindah ke `/peta` dalam < 1 detik (navigasi SPA). Peta interaktif < 3 detik pada koneksi 10 Mbps. |
| LP-06 | P0 | Jika `/api/v1/model` gagal, kartu metrik menampilkan skeleton lalu pesan "Metrik belum dapat dimuat — Coba lagi". Halaman lain tetap berfungsi. |
| LP-07 | P1 | Bagian "Sekilas Hasil" menampilkan luas 4 kelas (ha dan %) dari `/api/v1/stats?level=kota`. |
| LP-08 | P1 | Lighthouse: Performance ≥ 85, Accessibility ≥ 95 (desktop). |
| LP-09 | P0 | Footer memuat atribusi "© OpenFreeMap · © OpenMapTiles · Data © OpenStreetMap contributors" dan sumber data penelitian. |

### 4.3 Peta Utama (`/peta`)

#### 4.3.1 Wireframe

```text
┌───────────────────────────────────────────────────────────────────────────────────────────┐
│ NAVBAR                                                                                    │
├──────────────────────┬─────────────────────────────────────────────┬──────────────────────┤
│ SIDEBAR KIRI 320 px  │                                             │ PANEL KANAN 400 px   │
│ ┌──────────────────┐ │   [Bright|Positron|Dark]  basemap switcher  │ (muncul saat klik)   │
│ │ 🔍 Cari desa…    │ │                                    [+][-]   │ ┌──────────────────┐ │
│ └──────────────────┘ │                                    [⌂][⛶]  │ │ Inspeksi Piksel ✕│ │
│ BATAS ADMINISTRASI   │                                             │ │ Sisir, Batu      │ │
│  ☑ Kecamatan  ▮▮▮▮▯ │                                             │ │ -7.8712,112.5268 │ │
│  ☑ Desa/Kel.  ▮▮▮▮▯ │              K A N V A S   P E T A           │ ├──────────────────┤ │
│ HASIL PEMODELAN      │                                             │ │ Indeks  0,864    │ │
│  ☑ Kesesuaian  72%  │                  ● (penanda klik)           │ │ ■ Sangat Sesuai  │ │
│  ☐ Indeks Prob. 72% │                                             │ │ base 0,268       │ │
│ VARIABEL Y           │                                             │ ├──────────────────┤ │
│  ☐ Taman Eksisting   │                                             │ │ SHAP Waterfall   │ │
│ VARIABEL X           │                                             │ │ Slope  ████ +.21 │ │
│  ☐ Elevasi           │                                             │ │ RD     ███  +.14 │ │
│  ☐ Kemiringan Lereng │ ┌─────────────────┐                         │ │ LC_Tree ██  −.08 │ │
│  ☐ Tutupan Lahan     │ │ LEGENDA         │                         │ │ …                │ │
│  ☐ NDVI              │ │ Kesesuaian      │                         │ ├──────────────────┤ │
│  ☐ Kepadatan Pend.   │ │ ■ Sangat Sesuai │                         │ │ Narasi otomatis  │ │
│  ☐ Jarak ke Jalan    │ │ ■ Cukup Sesuai  │                         │ │ Tabel nilai fisik│ │
│                      │ │ ■ Kurang Sesuai │                         │ │ [Pin][CSV][PNG]  │ │
│ [Reset tampilan]     │ │ ■ Tidak Sesuai  │                         │ └──────────────────┘ │
│                      │ └─────────────────┘                         │                      │
├──────────────────────┴─────────────────────────────────────────────┴──────────────────────┤
│ INFO BAR: ├──┤ 500 m │ -7.87120, 112.52680 │ UTM 49S 668.412 E 9.129.877 N │ z 13.2 │ Positron │ ©OSM │
└───────────────────────────────────────────────────────────────────────────────────────────┘
```

#### 4.3.2 Basemap (OpenFreeMap)

| ID | Label UI | Style URL | Default |
| :-- | :-- | :-- | :-- |
| `positron` | Positron (terang) | `https://tiles.openfreemap.org/styles/positron` | ✅ (sesuai guideline: basemap monokrom terang) |
| `bright` | Bright (berwarna) | `https://tiles.openfreemap.org/styles/bright` | — |
| `dark` | Dark (gelap) | `https://tiles.openfreemap.org/styles/dark` | — |

| ID | Prioritas | Kriteria penerimaan |
| :-- | :-- | :-- |
| BM-01 | P0 | Switcher menampilkan 3 opsi dengan thumbnail 64 × 48 px. Opsi aktif ditandai border 2 px `#14532D`. |
| BM-02 | P0 | Pergantian basemap **mempertahankan** semua layer tematik, opasitas, visibilitas, urutan, dan penanda klik. Layer dipasang ulang pada event `style.load`. |
| BM-03 | P0 | Pada basemap `dark`, garis batas administrasi berganti ke `#E2E8F0`, dan atribut `data-basemap="dark"` terpasang di root. |
| BM-04 | P1 | Pilihan basemap tersimpan di `localStorage` dan dipulihkan saat kunjungan berikutnya. |
| BM-05 | P0 | Layer raster tematik disisipkan **di bawah layer simbol label pertama** basemap (`beforeId`) agar nama jalan/tempat tetap terbaca. |

#### 4.3.3 Sidebar layer & legenda

Urutan sidebar (atas → bawah) **sama dengan** urutan render (atas → bawah). Sumber tunggalnya adalah `config/layers.ts`.

```ts
// frontend/src/config/layers.ts (sketsa)
export type LayerKind = "vector-line" | "raster-categorical" | "raster-continuous";

export interface LayerConfig {
  id: string;
  group: "admin" | "model" | "y" | "x";
  title: string;
  kind: LayerKind;
  source: { type: "geojson"; url: string } | { type: "raster"; tiles: string };
  zIndex: number;            // makin besar = makin atas
  defaultVisible: boolean;
  defaultOpacity: number;    // 0–1
  inspectable: boolean;      // memicu panel SHAP
  legend: LegendSpec;
}

export const LAYER_GROUPS = [
  { id: "admin", title: "Batas Administrasi" },
  { id: "model", title: "Hasil Pemodelan" },
  { id: "y",     title: "Variabel Y" },
  { id: "x",     title: "Variabel X" },
] as const;

export const LAYERS: LayerConfig[] = [
  { id: "admin-kecamatan", group: "admin", zIndex: 110, defaultVisible: true,  defaultOpacity: 1.0, /* … */ },
  { id: "admin-desa",      group: "admin", zIndex: 100, defaultVisible: true,  defaultOpacity: 0.8, /* … */ },
  { id: "cnn-kelas",       group: "model", zIndex: 90,  defaultVisible: true,  defaultOpacity: 0.72, inspectable: true, /* … */ },
  { id: "cnn-indeks",      group: "model", zIndex: 80,  defaultVisible: false, defaultOpacity: 0.72, inspectable: true, /* … */ },
  { id: "y-taman",         group: "y",     zIndex: 70,  defaultVisible: false, defaultOpacity: 1.0,  /* … */ },
  { id: "x-elevasi",       group: "x",     zIndex: 60,  defaultVisible: false, defaultOpacity: 0.7,  /* … */ },
  { id: "x-slope",         group: "x",     zIndex: 55,  defaultVisible: false, defaultOpacity: 0.7,  /* … */ },
  { id: "x-landcover",     group: "x",     zIndex: 50,  defaultVisible: false, defaultOpacity: 0.7,  /* … */ },
  { id: "x-ndvi",          group: "x",     zIndex: 45,  defaultVisible: false, defaultOpacity: 0.7,  /* … */ },
  { id: "x-pd",            group: "x",     zIndex: 40,  defaultVisible: false, defaultOpacity: 0.7,  /* … */ },
  { id: "x-rd",            group: "x",     zIndex: 35,  defaultVisible: false, defaultOpacity: 0.7,  /* … */ },
];
```

| ID | Prioritas | Kriteria penerimaan |
| :-- | :-- | :-- |
| LY-01 | P0 | Sidebar menampilkan 4 grup dengan urutan: Batas Administrasi → Hasil Pemodelan → Variabel Y → Variabel X. Di dalam grup, urutan sama dengan tabel §5.1. |
| LY-02 | P0 | Setiap layer memiliki toggle visibilitas dan slider opasitas 0–100 % (langkah 5 %). Perubahan tampil di peta dalam < 100 ms (tanpa request ulang tile). |
| LY-03 | P0 | Urutan render di peta = `zIndex` di `config/layers.ts`. Mengaktifkan layer bawah tidak menutupi layer atas. Diuji dengan mengaktifkan `x-elevasi` saat `cnn-kelas` aktif. |
| LY-04 | P0 | Default saat pertama dibuka: `admin-kecamatan`, `admin-desa`, dan `cnn-kelas` aktif; layer lain nonaktif. |
| LY-05 | P1 | Grup dapat dilipat/dibuka. Tombol "Reset tampilan" memulihkan visibilitas, opasitas, basemap, dan extent default. |
| LY-06 | P1 | State layer disinkronkan ke URL (`?layers=cnn-kelas:72,admin-desa:80&bm=positron&z=12.5&c=112.53,-7.84`) sehingga tampilan dapat dibagikan. |
| LG-01 | P0 | Panel legenda hanya menampilkan layer yang **aktif**, berurutan sama dengan sidebar. Panel dapat dilipat. |
| LG-02 | P0 | Legenda kategorikal menampilkan swatch 12 × 12 px, label (Inter 500 12 px), dan rentang nilai (JetBrains Mono 11 px). |
| LG-03 | P0 | Legenda kontinu menampilkan gradien horizontal 160 × 8 px dengan nilai min–max dan satuan (JetBrains Mono). |
| LG-04 | P0 | Legenda `cnn-kelas` menuliskan keterangan: "Makin gelap = makin sesuai untuk taman baru". |
| LG-05 | P1 | Hover pada item legenda kategorikal menyorot kelas itu di peta (kelas lain diredupkan ke opasitas 20 %). |
| SR-01 | P1 | Kolom "Cari desa" menerima nama dari 24 desa/kelurahan (fuzzy, tanpa beda huruf besar/kecil) dan melakukan `fitBounds` ke poligon desa dengan padding 40 px. |

#### 4.3.4 Inspeksi piksel & panel SHAP (sidebar kanan)

**Aturan pemicu:**

- Jika **`cnn-kelas` atau `cnn-indeks` aktif**, klik membuka **mode SHAP penuh**.
- Jika keduanya nonaktif, klik membuka **mode nilai saja**: nilai semua layer aktif di titik itu, tanpa SHAP, dengan petunjuk "Aktifkan layer Hasil Pemodelan untuk melihat faktor penjelas SHAP".

**Anatomi panel (mode SHAP penuh):**

```text
┌───────────────────────────────────────────┐
│ Inspeksi Piksel                    [⧉][✕] │  Plus Jakarta Sans 700 18px
│ Desa Sisir · Kec. Batu                    │  Inter 500 13px
│ -7.87120, 112.52680  ·  r 412 c 198       │  JetBrains Mono 11px  [salin]
├───────────────────────────────────────────┤
│ INDEKS KESESUAIAN                         │
│ 0,864                 ■ Sangat Sesuai     │  Mono 32px + badge kelas
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━●━━━━━         │  posisi pada ramp 0–1
│ base value 0,268  ·  Σ SHAP +0,596        │  Mono 11px
│ ⚑ Piksel ini adalah taman eksisting       │  (jika TamanEks = 1)
├───────────────────────────────────────────┤
│ FAKTOR PENJELAS (SHAP)      ▲ naik ▼ turun│  kartu PUTIH, border #E2E8F0
│                    base 0,268             │
│ Kemiringan Lereng │      ██████  +0,214   │  merah #D73027
│   3,2° (rerata 5,1°)                      │
│ Jarak ke Jalan    │      ████    +0,141   │
│   45 m (rerata 120 m)                     │
│ Tutupan: Pohon    │  ███         −0,082   │  biru #4575B4
│   0 % jendela                             │
│ … (10 fitur, terurut |SHAP|)              │
│                    prediksi 0,864         │
├───────────────────────────────────────────┤
│ NARASI OTOMATIS                           │  Inter 400 13px lh 1.6
│ "Lereng landai (3,2°) dan kedekatan ke    │
│  jalan (45 m) paling menaikkan indeks.    │
│  Minimnya tutupan pohon di sekitar titik  │
│  sedikit menurunkannya."                  │
├───────────────────────────────────────────┤
│ ⓘ Konteks tepi: jendela 450 m memuat area │  (jika flags.tepi_wilayah)
│   di luar wilayah studi.                  │
├───────────────────────────────────────────┤
│ [📌 Pin untuk dibandingkan] [CSV] [PNG]   │
└───────────────────────────────────────────┘
```

**Aturan narasi templat (`lib/narrative.ts`):** Ambil 2 fitur positif terbesar dan 1 fitur negatif terbesar dengan |SHAP| ≥ 0,02. Pakai kata sifat dari kamus fitur, misalnya Slope rendah → "lereng landai", RD rendah → "dekat jalan", LC_Built_Area tinggi → "kawasan terbangun". Hasilnya 1–3 kalimat aktif. Contoh: *"Lereng landai (3,2°) menaikkan indeks +0,214."*

| ID | Prioritas | Kriteria penerimaan |
| :-- | :-- | :-- |
| IN-01 | P0 | Klik di dalam poligon Kota Batu memasang penanda (lingkaran 10 px `#0F172A`, ring putih 2 px) dan membuka panel kanan dalam < 100 ms dengan skeleton. |
| IN-02 | P0 | Data panel lengkap tampil ≤ 500 ms setelah klik (p95, jaringan lokal/kampus). Backend p95 ≤ 250 ms. |
| IN-03 | P0 | Indeks dan kelas di panel **sama persis** dengan nilai piksel `CNN_Indeks_Kesesuaian_Taman.tif` dan `CNN_Kelas_Kesesuaian_Taman.tif` di grid 32749 (uji otomatis 50 titik referensi; toleransi 1e-4). |
| IN-04 | P0 | Grafik waterfall menampilkan **10 fitur**, terurut \|SHAP\| menurun, dimulai dari `base_value` dan berakhir di `prediksi`. Batang positif `#D73027`, negatif `#4575B4`. Grafik dirender di kartu `#FFFFFF` dengan border `#E2E8F0`. |
| IN-05 | P0 | Setiap batang SHAP disertai nilai fisik: nilai titik dan rerata jendela 450 m untuk fitur kontinu; persentase luas jendela untuk kanal tutupan lahan. Satuan tampil. |
| IN-06 | P0 | Nilai SHAP bertanda dan memakai JetBrains Mono `tabular-nums`. Pindah klik antar-piksel tidak menggeser posisi horizontal digit. |
| IN-07 | P0 | Klik baru sebelum respons lama selesai **membatalkan** request lama (AbortController). Panel tidak pernah menampilkan data titik sebelumnya untuk penanda baru. |
| IN-08 | P0 | Jika `additivity_gap` > 0,05, panel menampilkan catatan kecil: "Σ SHAP + base berbeda {gap} dari prediksi (aproksimasi GradientExplainer)". |
| IN-09 | P0 | Jika `taman_eksisting = true`, panel menampilkan badge "Taman eksisting — bagian dari data latih". |
| IN-10 | P0 | Tombol ✕ dan tombol Esc menutup panel dan menghapus penanda. Fokus keyboard kembali ke kanvas peta. |
| IN-11 | P1 | "Pin untuk dibandingkan" menyimpan hingga 3 titik (penanda bernomor 1–3). Mode bandingkan menampilkan tabel kolom per titik: indeks, kelas, 10 SHAP, dan nilai fisik. |
| IN-12 | P1 | Ekspor CSV memuat semua titik yang di-pin (koordinat, desa, kecamatan, indeks, kelas, 10 SHAP, 10 nilai fisik), memakai UTF-8 BOM dan pemisah `;` (ramah Excel locale ID). |
| IN-13 | P1 | Ekspor PNG grafik waterfall (2×) dengan watermark `icon-light.svg` dan teks koordinat. |
| IN-14 | P0 | Panel kanan dapat digulir. Lebar 400 px di desktop. Di tablet, panel menjadi *bottom sheet* setinggi 60 % viewport. |

#### 4.3.5 Informasi skala dan kontrol peta

| ID | Prioritas | Kriteria penerimaan |
| :-- | :-- | :-- |
| MI-01 | P0 | Scale bar metrik (MapLibre `ScaleControl`, unit `metric`) di kiri bawah; berubah saat zoom. |
| MI-02 | P0 | Koordinat kursor (lat, lon; 5 desimal; JetBrains Mono 11 px) diperbarui saat `mousemove` dengan throttle ≤ 60 ms. |
| MI-03 | P1 | Koordinat UTM 49S (EPSG:32749) ditampilkan di samping koordinat geografis (dihitung di klien dengan `proj4`). |
| MI-04 | P0 | Tingkat zoom (1 desimal) dan nama basemap aktif tampil di info bar. |
| MI-05 | P0 | Kontrol navigasi (zoom +/−, kompas/reset bearing), tombol layar penuh, dan tombol "⌂ Kota Batu" (`fitBounds` ke batas kota, padding 40 px). |
| MI-06 | P0 | Atribusi basemap selalu tampil (`AttributionControl` compact). |
| MI-07 | P0 | `maxBounds` = bbox Kota Batu + buffer 10 km; `minZoom` 10; `maxZoom` 18. |
| MI-08 | P1 | Info bar menampilkan resolusi data "30 m/piksel" dan CRS data "EPSG:32749 → disajikan EPSG:3857". |

### 4.4 Dashboard Statistik (`/dashboard`)

```text
┌───────────────────────────────────────────────────────────────────────────────────┐
│ Dashboard Statistik          Filter: [Semua Kecamatan ▾]       [Unduh CSV]        │
├───────────────────────────────────────────────────────────────────────────────────┤
│ ┌───────────────┐ ┌───────────────┐ ┌───────────────┐ ┌───────────────────────┐   │
│ │ Wilayah valid │ │ Taman eksist. │ │ Sangat Sesuai │ │ Kandidat taman baru   │   │
│ │ 19.120 ha     │ │ 94,7 ha       │ │ 3.308 ha      │ │ (K4 non-taman) … ha   │   │
│ │ 212.447 piksel│ │ 0,50 %        │ │ 17,30 %       │ │ …%                    │   │
│ └───────────────┘ └───────────────┘ └───────────────┘ └───────────────────────┘   │
├─────────────────────────────────────────┬─────────────────────────────────────────┤
│ Komposisi kelas per kecamatan           │ Distribusi indeks kesesuaian            │
│ (stacked bar 100%, warna --class-1..4)  │ (histogram 20 bin, garis ambang         │
│  Batu    ███▓▓▒▒░░░░░                   │  0,25 / 0,50 / 0,75)                    │
│  Bumiaji ██▓▒░░░░░░░░                   │                                         │
│  Junrejo ████▓▓▒░░░░░                   │                                         │
├─────────────────────────────────────────┼─────────────────────────────────────────┤
│ Kepentingan global variabel (mean|SHAP|)│ Peringkat desa                          │
│  Slope          ███████████ 23,9%       │ # Desa  Kec.  K4 non-taman  Mean  Faktor│
│  RD             ██████████  21,4%       │ 1 …     …     … ha          0,…   Slope │
│  LC_Tree        ██████      13,4%       │ (24 baris, dapat diurutkan, klik→peta)  │
│  …                                      │                                         │
└─────────────────────────────────────────┴─────────────────────────────────────────┘
```

**Isi statistik (dihasilkan `04_generate_zonal_stats.py`):**

| Level | Metrik |
| :-- | :-- |
| Kota | Luas valid; luas & % per kelas; taman eksisting (ha, %); kandidat = Kelas 4 ∧ bukan taman eksisting; mean/median/std indeks; histogram 20 bin; global mean \|SHAP\| per fitur |
| Kecamatan (3) | Sama dengan kota + luas poligon (`LUAS`) vs luas valid raster |
| Desa (24) | Sama dengan kecamatan + **faktor dominan** (fitur dengan mean \|SHAP\| tertinggi di desa) + mean nilai 6 variabel X |

**Nilai acuan kota (dari notebook, untuk uji pipeline):**

| Kelas | Piksel | Luas (ha) | % |
| :-- | --: | --: | --: |
| 1 — Tidak Sesuai | 149.920 | 13.492,80 | 70,57 |
| 2 — Kurang Sesuai | 11.187 | 1.006,83 | 5,27 |
| 3 — Cukup Sesuai | 14.579 | 1.312,11 | 6,86 |
| 4 — Sangat Sesuai | 36.761 | 3.308,49 | 17,30 |
| **Total** | **212.447** | **19.120,23** | **100** |

**Kepentingan global SHAP (n = 157 sampel uji, nilai acuan):**

| Rank | Fitur | Mean \|SHAP\| | Kontribusi |
| --: | :-- | --: | --: |
| 1 | Slope (Kemiringan Lereng) | 0,1576 | 23,94 % |
| 2 | RD (Jarak ke Jaringan Jalan) | 0,1409 | 21,42 % |
| 3 | LC_Tree | 0,0885 | 13,44 % |
| 4 | Elevasi | 0,0792 | 12,04 % |
| 5 | LC_Crops | 0,0586 | 8,90 % |
| 6 | LC_Built_Area | 0,0499 | 7,58 % |
| 7 | PD (Kepadatan Penduduk) | 0,0389 | 5,91 % |
| 8 | NDVI | 0,0362 | 5,50 % |
| 9 | LC_Rangeland | 0,0083 | 1,26 % |
| 10 | LC_Bare_Ground | 0,0000 | 0,00 % |

| ID | Prioritas | Kriteria penerimaan |
| :-- | :-- | :-- |
| DB-01 | P0 | 4 kartu KPI tampil dengan nilai dari `/api/v1/stats?level=kota`. Σ luas kelas = luas valid (selisih ≤ 0,01 ha). |
| DB-02 | P0 | Grafik komposisi kelas per kecamatan memakai warna `--class-1..4` dan menampilkan tooltip (ha, %, jumlah piksel). |
| DB-03 | P0 | Tabel peringkat 24 desa dapat diurutkan per kolom. Default urutan: luas kandidat (K4 non-taman) menurun. |
| DB-04 | P0 | Klik baris desa membuka `/peta?desa={nama}` lalu melakukan zoom ke desa tersebut dengan `cnn-kelas` aktif. |
| DB-05 | P0 | Filter kecamatan memperbarui semua grafik dan tabel dalam < 200 ms (data sudah ada di klien). |
| DB-06 | P1 | Histogram indeks menampilkan garis ambang 0,25 / 0,50 / 0,75 dengan label kelas. |
| DB-07 | P1 | Grafik kepentingan global SHAP memakai satu warna netral (`#334155`), bukan merah/biru, karena nilai \|SHAP\| tidak berarah. |
| DB-08 | P1 | Tombol "Unduh CSV" mengekspor tabel desa (UTF-8 BOM, `;`). |
| DB-09 | P0 | Semua grafik memiliki judul, satuan, dan sumber ("Sumber: Output 2D-CNN, diolah"). Semua grafik memiliki alternatif tabel untuk pembaca layar. |

### 4.5 Informasi Model (`/metodologi`)

**Struktur halaman (navigasi sticky di kiri):**

1. **Ringkasan Metodologi** — paragraf berikut (verbatim dari pemilik produk):

   > "Model ini mengevaluasi kelayakan ruang melalui analisis konteks lingkungan di sekitar setiap titik lokasi untuk mengekstraksi karakteristik morfologi khas dari taman eksisting, alih-alih menilai setiap unit lahan secara terisolasi. Dengan mengintegrasikan berbagai variabel spasial, model mengidentifikasi pola konfigurasi keruangan yang membedakan kawasan taman dari area perkotaan lainnya, disertai penyeimbangan proporsi sampel mengingat luas taman yang relatif terbatas. Setelah kemampuan generalisasinya tervalidasi lintas wilayah, pola acuan empiris tersebut diproyeksikan ke seluruh area kajian sehingga lahan non-taman dengan keserupaan karakteristik lingkungan tertinggi memperoleh indeks kesesuaian maksimal sebagai lokasi prioritas pengembangan taman baru."

2. **Alur Metodologi** — diagram:

```mermaid
flowchart LR
    A["6 raster X<br/>+ TamanEks (Y)"] --> B["Stack 10 kanal<br/>5 kontinu + 5 biner LC"]
    B --> C["Patch 15×15<br/>stride 2"]
    C --> D["Sampling<br/>Taman 261 : BG 783<br/>buffer 15 px"]
    D --> E["Split stratified<br/>70/15/15"]
    E --> F["StandardScaler<br/>(fit train, kontinu saja)"]
    F --> G["Augmentasi 8×<br/>rotasi + flip"]
    G --> H["2D-CNN<br/>class weight<br/>early stopping"]
    H --> I["Uji Test 15%<br/>AUC 0,921"]
    H --> J["Spatial Block CV 4×2<br/>AUC 0,828 ± 0,081"]
    H --> K["Sliding window<br/>seluruh kota"]
    K --> L["Indeks 0–1<br/>→ 4 kelas"]
    H --> M["SHAP<br/>GradientExplainer"]
```

3. **Arsitektur 2D-CNN**

| Blok | Layer | Output | Parameter |
| :-- | :-- | :-- | --: |
| Input | — | 15 × 15 × 10 | 0 |
| Konv 1 | Conv2D 32 (3×3, ReLU) → BatchNorm → MaxPool 2×2 | 7 × 7 × 32 | 3.040 |
| Konv 2 | Conv2D 64 (3×3, ReLU) → BatchNorm → MaxPool 2×2 | 3 × 3 × 64 | 18.752 |
| Konv 3 | Conv2D 128 (3×3, ReLU) → BatchNorm → GlobalAvgPool | 128 | 74.368 |
| Head | Dense 64 (ReLU) → Dropout 0,3 → Dense 1 (sigmoid) | 1 | 8.321 |
| **Total** | | | **104.481** |

4. **Hiperparameter** — WINDOW 15, STRIDE 2, BG_RATIO 3, augmentasi 8×, TEST 15 %, VAL 15 %, CV blok 4 × 2, batch 16, epoch maks 80, Adam lr 1e-3, ReduceLROnPlateau (faktor 0,5), EarlyStopping patience 15, seed 42.
5. **Akurasi** — tabel §2.3.2, confusion matrix, kurva ROC (titik dari pipeline bila tersedia; jika tidak, tampilkan AUC saja), grafik batang AUC per blok spasial, perbandingan CNN vs RF.
6. **Interpretasi akurasi untuk *presence-only*** — Precision Taman 0,607 berarti sebagian piksel latar yang diprediksi "taman" sebenarnya **mirip taman tetapi belum menjadi taman**. Inilah yang dicari sebagai kandidat lokasi. Recall 0,872 menunjukkan model menangkap 87 % taman eksisting yang belum pernah dilihatnya.
7. **Variabel** — tabel §5.3 (nama, satuan, rentang, sumber, arah pengaruh hasil SHAP).
8. **SHAP** — penjelasan GradientExplainer, background 100 sampel, agregasi Σ atas jendela 15 × 15, base value, cara membaca waterfall.
9. **Keterbatasan** — ketimpangan kelas 0,5 %, kelas `LC_Bare_Ground` tidak ada di taman (SHAP = 0), imputasi mean NoData, pergeseran origin LandCover (A1), variasi AUC antar-blok (0,72–0,99).
10. **Unduh** — tautan GeoTIFF COG dan `model_card.json` (P1).

| ID | Prioritas | Kriteria penerimaan |
| :-- | :-- | :-- |
| MD-01 | P0 | Paragraf metodologi tampil verbatim. |
| MD-02 | P0 | Semua angka (AUC, akurasi, CV, sampel, parameter) dibaca dari `/api/v1/model`. |
| MD-03 | P0 | Tabel variabel menampilkan 6 variabel X + 1 variabel Y lengkap dengan satuan dan rentang dari `manifest.json`. |
| MD-04 | P0 | Diagram alur dirender sebagai SVG statis yang dapat diakses (memiliki `<title>` dan deskripsi teks). |
| MD-05 | P1 | Setiap variabel memiliki tombol "Lihat di peta" yang membuka `/peta` dengan layer tersebut aktif. |
| MD-06 | P1 | Daftar isi sticky menyorot bagian yang sedang dibaca (IntersectionObserver). |

### 4.6 Kebutuhan non-fungsional

| ID | Kategori | Kriteria |
| :-- | :-- | :-- |
| NF-01 | Performa | Bundle JS awal (gzip) ≤ 350 KB; MapLibre di-*lazy-load* hanya di `/peta`. |
| NF-02 | Performa | Tile raster cache-hit ≤ 50 ms; cache-miss p95 ≤ 300 ms. |
| NF-03 | Aksesibilitas | WCAG 2.1 AA: kontras teks ≥ 4,5 : 1; semua kontrol dapat diakses dengan keyboard; `aria-label` di semua tombol ikon. |
| NF-04 | Aksesibilitas | Palet kelas lolos simulasi deuteranopia/protanopia (sesuai klaim guideline). |
| NF-05 | Kompatibilitas | Chrome, Edge, Firefox, Safari (2 versi terakhir); WebGL wajib (tampilkan pesan jika tidak didukung). |
| NF-06 | Reproduktibilitas | `make pipeline` dari `data/raw` bersih menghasilkan `manifest.json` dengan hash identik pada dua kali run (kecuali timestamp). |
| NF-07 | Keamanan | CORS dibatasi ke origin frontend; endpoint hanya GET; validasi parameter dengan Pydantic; batas laju 30 req/detik/IP untuk `/inspect`. |
| NF-08 | Observabilitas | Backend mencatat log JSON (endpoint, latensi, status). `/health` mengembalikan versi data. |

---

## 5. Spesifikasi Data & Kartografi Layer

### 5.1 Tabel properti layer

| # | Layer ID | Judul UI | Sumber (`data/raw`) | Tipe | Tipe data | CRS asli → web | Rentang nilai | Resampling (reproyeksi) | Opasitas default | Visibel default |
| --: | :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- | --: | :-- |
| 1 | `admin-kecamatan` | Batas Kecamatan | `Administrasi Kecamatan.geojson` | Vektor (MultiPolygon, 3 fitur) | — | 32749 (3D) → 4326 (2D) | atribut `WADMKC`, `LUAS` | — | 100 % | ✅ |
| 2 | `admin-desa` | Batas Desa/Kelurahan | `Administrasi Desa.geojson` | Vektor (MultiPolygon, 24 fitur) | — | 32749 (3D) → 4326 (2D) | atribut `NAMOBJ`, `WADMKC`, `LUAS` | — | 80 % | ✅ |
| 3 | `cnn-kelas` | Kesesuaian Lokasi Taman | `CNN_Kelas_Kesesuaian_Taman.tif` | Raster kategorikal | uint8, NoData 0 | 32749 → 3857 | 1–4 | nearest | 72 % | ✅ |
| 4 | `cnn-indeks` | Indeks Probabilitas Kesesuaian | `CNN_Indeks_Kesesuaian_Taman.tif` | Raster kontinu | float32, NoData −9999 | 32749 → 3857 | 0,0000 – 0,9997 (mean 0,227) | bilinear (tampilan) | 72 % | ☐ |
| 5 | `y-taman` | Sebaran Taman Eksisting | `TamanEks.tif` | Raster biner | 1-bit → uint8, NoData 0 | 32749 → 3857 | 1 (1.052 piksel) | nearest | 100 % | ☐ |
| 6 | `x-elevasi` | Elevasi | `Elevasi.tif` | Raster kontinu | float32 | 32749 → 3857 | 576,6 – 3.304,4 mdpl | bilinear | 70 % | ☐ |
| 7 | `x-slope` | Kemiringan Lereng | `Slope.tif` | Raster kontinu | float32 | 32749 → 3857 | 0,05 – 53,01 (° — *perlu konfirmasi*) | bilinear | 70 % | ☐ |
| 8 | `x-landcover` | Tutupan Lahan | `LandCover_447x762.tif` | Raster kategorikal | 4-bit → uint8 | 32749 (origin bergeser, A1) → 3857 | kelas ESRI 1–11 | nearest | 70 % | ☐ |
| 9 | `x-ndvi` | NDVI | `NDVI.tif` | Raster kontinu | float32 | 32749 → 3857 | 0,006 – 0,547 | bilinear | 70 % | ☐ |
| 10 | `x-pd` | Kepadatan Penduduk | `PD.tif` | Raster kontinu | float32 | 32749 → 3857 | 0 – 287,86 (jiwa/ha — *perlu konfirmasi*) | bilinear | 70 % | ☐ |
| 11 | `x-rd` | Jarak ke Jaringan Jalan | `Jarak ke Jaringan Jalan.tif` | Raster kontinu | float32 | 32749 → 3857 | 0 – 5.568,2 m | bilinear | 70 % | ☐ |

> Rentang X diambil dari audit notebook (Sel "Memuat Data & Audit Geospasial"). Pipeline menghitung ulang rentang dan persentil 2–98 untuk *stretch* warna, lalu menyimpannya di `manifest.json`.

### 5.2 Palet warna legenda

#### 5.2.1 Vektor administrasi

| Layer | Garis (terang) | Garis (gelap) | Lebar | Pola | Isi | Label |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `admin-kecamatan` | `#0F172A` | `#E2E8F0` | 2,0 px (z ≥ 12: 2,5 px) | solid | tidak ada | `WADMKC` uppercase, Plus Jakarta Sans 600 12 px, halo 1,5 px, z 10–12 |
| `admin-desa` | `#334155` | `#CBD5E1` | 0,8 px | dash `[2, 2]` | tidak ada (hover: `#14532D` 8 %) | `NAMOBJ`, Inter 500 11 px, halo 1,2 px, z ≥ 12 |

#### 5.2.2 Hasil pemodelan

**`cnn-kelas` (kategorikal):**

| Nilai | Label | HEX | Rentang indeks |
| :-- | :-- | :-- | :-- |
| 1 | Tidak Sesuai | `#FEF3C7` | < 0,25 |
| 2 | Kurang Sesuai | `#F59E0B` | 0,25 – < 0,50 |
| 3 | Cukup Sesuai | `#D9480F` | 0,50 – < 0,75 |
| 4 | Sangat Sesuai | `#67001F` | ≥ 0,75 |
| 0 | NoData | transparan | — |

**`cnn-indeks` (kontinu, interpolasi linear):**

| Stop | 0,00 | 0,25 | 0,50 | 0,75 | 1,00 |
| :-- | :-- | :-- | :-- | :-- | :-- |
| HEX | `#FFFBEB` | `#FEF3C7` | `#F59E0B` | `#D9480F` | `#67001F` |

#### 5.2.3 Variabel Y

| Nilai | Label | HEX (basemap terang) | HEX (basemap gelap) |
| :-- | :-- | :-- | :-- |
| 1 | Taman Eksisting | `#15803D` (+ outline piksel `#14532D` pada z ≥ 14) | `#4ADE80` |

#### 5.2.4 Variabel X (semua menghindari biru jenuh — aturan §3.1.4)

| Layer | Tipe ramp | Stop warna (rendah → tinggi) | Stretch |
| :-- | :-- | :-- | :-- |
| `x-elevasi` | Sekuensial hipsometrik | `#F7F4E9` → `#D9C9A3` → `#A8875A` → `#6B4E2E` → `#3B2A1A` | linear, p2–p98 |
| `x-slope` | Sekuensial | `#FFF7BC` → `#FEC44F` → `#EC7014` → `#993404` → `#4A1A04` | kelas tetap 0–8–15–25–40–>40 (°) |
| `x-ndvi` | Sekuensial vegetasi | `#8C510A` → `#D8B365` → `#F6E8C3` → `#5AAE61` → `#14532D` | linear 0–0,55 |
| `x-pd` | Sekuensial ungu | `#F2F0F7` → `#CBC9E2` → `#9E9AC8` → `#6A51A3` → `#3F007D` | kuantil (5 kelas) — data sangat miring |
| `x-rd` | Sekuensial basalt | `#F8FAFC` → `#CBD5E1` → `#94A3B8` → `#475569` → `#0F172A` | kelas tetap 0–100–250–500–1.000–>1.000 m |

**`x-landcover` (kategorikal, ESRI 10-class; diadaptasi tanpa biru jenuh):**

| Kode | Kelas | Dipakai model | HEX |
| --: | :-- | :-- | :-- |
| 1 | Air | ✗ | `#8FB3BF` (teal redup) |
| 2 | Pohon | ✅ `LC_Tree` | `#397D49` |
| 4 | Vegetasi tergenang | ✗ | `#9A9CB8` |
| 5 | Pertanian | ✅ `LC_Crops` | `#E49635` |
| 7 | Area terbangun | ✅ `LC_Built_Area` | `#C4281B` |
| 8 | Lahan terbuka | ✅ `LC_Bare_Ground` | `#A59B8F` |
| 9 | Salju/es | ✗ | `#E5E7EB` |
| 10 | Awan | ✗ (dimasking sebagai NoData oleh model) | `#616161` pola arsir |
| 11 | Padang rumput/semak | ✅ `LC_Rangeland` | `#E3E2C3` |

### 5.3 Kamus fitur model (urutan kanal = `shap_metadata.json`)

| Idx | Kode | Label UI | Tipe | Satuan | Normalisasi | Sumber raster | Status |
| --: | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| 0 | `NDVI` | NDVI | Kontinu | indeks | StandardScaler | `NDVI.tif` | ✅ |
| 1 | `Elevasi` | Elevasi | Kontinu | mdpl | StandardScaler | `Elevasi.tif` | ✅ |
| 2 | `PD` | Kepadatan Penduduk | Kontinu | jiwa/ha | StandardScaler | `PD.tif` | ⚠️ satuan perlu konfirmasi |
| 3 | `Slope` | Kemiringan Lereng | Kontinu | ° | StandardScaler | `Slope.tif` | ⚠️ satuan perlu konfirmasi |
| 4 | `RD` | Jarak ke Jaringan Jalan | Kontinu | m | StandardScaler | `Jarak ke Jaringan Jalan.tif` | ✅ |
| 5 | `LC_Tree` | Tutupan: Pohon | Biner | % jendela | — | LandCover kode 2 | ✅ |
| 6 | `LC_Crops` | Tutupan: Pertanian | Biner | % jendela | — | LandCover kode 5 | ✅ |
| 7 | `LC_Built_Area` | Tutupan: Terbangun | Biner | % jendela | — | LandCover kode 7 | ✅ |
| 8 | `LC_Bare_Ground` | Tutupan: Lahan Terbuka | Biner | % jendela | — | LandCover kode 8 | ✅ (0 % di taman → SHAP ≈ 0) |
| 9 | `LC_Rangeland` | Tutupan: Semak/Rumput | Biner | % jendela | — | LandCover kode 11 | ✅ |

### 5.4 Spesifikasi teknis berkas processed

| Berkas | Format | CRS | Kompresi / opsi | Ukuran perkiraan |
| :-- | :-- | :-- | :-- | :-- |
| `cog/{layer_id}.tif` | COG | EPSG:3857 | DEFLATE, predictor 2 (float) / 1 (int), blok 256, overview 2/4/8 (`mode` untuk kategori, `average` untuk kontinu) | 0,2 – 1,2 MB |
| `shap/shap_lookup_32749.tif` | COG 21 band | EPSG:32749 (grid asli) | DEFLATE, predictor 3, interleave pixel | 10 – 20 MB |
| `vector/*.geojson` | GeoJSON RFC 7946 | EPSG:4326 | simplify toleransi 2 m (preserve topology), presisi 6 desimal | ≤ 300 KB / berkas |
| `model/model_card.json` | JSON | — | — | < 10 KB |
| `stats/*.json` | JSON | — | — | < 50 KB |
| `manifest.json` | JSON | — | memuat SHA-256 setiap berkas + `data_version` | < 20 KB |

---

## 6. Batasan Teknis, Risiko, & Edge Cases

### 6.1 Matriks edge case

| ID | Kasus | Deteksi | Perilaku sistem | Pesan UI |
| :-- | :-- | :-- | :-- | :-- |
| EC-01 | **Klik di luar batas administrasi Kota Batu** | Klien: `booleanPointInPolygon(kota_boundary)` = false. Server: cek ulang poligon + extent grid. | Tidak memanggil API. Tidak memasang penanda. Panel kanan tidak dibuka (atau tetap menampilkan titik sebelumnya). | Toast 3 detik: *"Titik berada di luar wilayah kajian Kota Batu. Klik di dalam batas kota."* |
| EC-02 | Klik di dalam extent grid tetapi di luar poligon (sudut grid) | Server: titik di extent tetapi tidak di poligon | Status `OUTSIDE_STUDY_AREA` | Sama dengan EC-01 |
| EC-03 | **Piksel NoData** di dalam poligon (37,6 % grid adalah NoData; termasuk awan LC kode 10 dan celah data X) | Band 1 lookup = −9999 | Status `NODATA` + `reason` (dari penyebab: LC awan / X kosong) | Kartu kosong: *"Tidak ada data model di titik ini. Penyebab: {reason}."* Penanda tetap tampil dengan ikon abu-abu. |
| EC-04 | Piksel dekat batas wilayah studi | `flags.tepi_wilayah` (jendela 15×15 memuat NaN yang diimputasi mean saat pelatihan) | Data tampil normal + catatan | ⓘ *"Konteks tepi: sebagian jendela 450 m berada di luar wilayah studi. Interpretasi SHAP kurang andal."* |
| EC-05 | Piksel ≤ 7 px dari tepi grid | `flags.tepi_grid` (reflect padding) | Sama dengan EC-04 | ⓘ *"Konteks tepi grid (reflect padding)."* |
| EC-06 | Klik tepat di batas dua piksel / dua desa | `rasterio.index` memakai floor; Shapely `covers` untuk desa | Hasil deterministik: piksel = floor; desa = poligon pertama yang `covers` | — |
| EC-07 | Klik beruntun cepat (> 3 klik/detik) | Request baru sebelum respons lama | Abort request lama; debounce 150 ms; hanya respons terakhir yang dirender | Skeleton tetap |
| EC-08 | Backend mati / timeout 5 detik | fetch reject / 5xx | Retry 1× (TanStack Query); lalu tampilkan error | *"Layanan inspeksi tidak merespons. [Coba lagi]"*; indikator API di navbar merah |
| EC-09 | Tile raster gagal dimuat | Event `error` source MapLibre | Layer tetap di sidebar dengan ikon ⚠; peta lain berfungsi | Tooltip: *"Tile layer gagal dimuat"* |
| EC-10 | Ganti basemap menghapus layer kustom | `setStyle` mereset layer | Simpan state di store; pasang ulang pada `style.load` (diff mode bila tersedia) | — |
| EC-11 | Piksel taman eksisting diklik | `taman_eksisting = true` | Tampilkan SHAP + badge | ⚑ *"Taman eksisting — bagian dari data latih; indeks tinggi sudah diharapkan."* |
| EC-12 | `additivity_gap` besar | > 0,05 | Tampilkan catatan aproksimasi | lihat IN-08 |
| EC-13 | Browser tanpa WebGL | `maplibregl.supported()` false | Ganti kanvas dengan pesan + tautan ke Dashboard | *"Peramban Anda tidak mendukung WebGL."* |
| EC-14 | Zoom melewati resolusi data (z > 14) | — | Overzoom nearest; info bar menampilkan "Resolusi data 30 m" | — |
| EC-15 | Parameter URL tidak valid (`?desa=xyz`) | Nama tidak ditemukan | Abaikan; buka extent default | Toast: *"Desa 'xyz' tidak ditemukan."* |

### 6.2 Register risiko

| ID | Risiko | Kemungkinan | Dampak | Mitigasi | Pemilik |
| :-- | :-- | :-- | :-- | :-- | :-- |
| R-01 | Pergeseran origin LandCover (A1) membuat overlay tutupan lahan bergeser ±1 piksel dari layer lain | Pasti | Sedang | Default **index-aligned** (transform acuan dipakai), konsisten dengan pelatihan. Catat di `alignment_report.json` dan halaman Keterbatasan. Opsi: resample nearest ke grid acuan lalu latih ulang (di luar lingkup). | Data |
| R-02 | Lookup SHAP per piksel butuh komputasi berat (212.447 patch × GradientExplainer) | Tinggi | Sedang | Jalankan `03` di Colab GPU; batch 256; checkpoint per baris; opsi `--stride 2` (≈ 53 rb titik) sebagai fallback dengan blok 2×2 terisi nilai sama (seperti notebook lama). | Data |
| R-03 | Prediksi ulang ≠ `CNN_Indeks` karena perbedaan versi TF/Keras atau scaler | Sedang | Tinggi | Gerbang mutu \|Δ\| ≤ 1e-4. Jika gagal: pakai band 1 = raster CNN_Indeks asli, catat ketidakcocokan, dan tandai SHAP sebagai "perkiraan". Pin versi TF di `pipeline/pyproject.toml`. | Data |
| R-04 | Unpickle `feature_scaler.pkl` gagal (A7) | Sedang | Sedang | Coba versi scikit-learn 1.3–1.6; ekstrak `mean_`/`scale_` ke `scaler.json` sekali; backend tidak memakai pickle. | Data |
| R-05 | Latensi render raster pada perangkat lemah | Sedang | Sedang | Tile PNG kecil (≤ 30 KB), cache HTTP immutable, `raster-fade-duration: 0`, batasi maks 3 layer raster aktif (peringatan lembut). | FE |
| R-06 | OpenFreeMap tidak tersedia saat sidang | Rendah | Tinggi | Fallback style minimal lokal (background + batas admin) + pesan; opsi `make offline-basemap` (PMTiles ekstrak Kota Batu) P2. | FE |
| R-07 | Palet Sand→Crimson disalahartikan sebagai "bahaya" (D-01) | Sedang | Rendah | Legenda eksplisit "makin gelap = makin sesuai"; keputusan palet terbuka dan mudah diganti via token. | Desain |
| R-08 | Satuan Slope/PD salah (A6) | Sedang | Sedang | Tandai "perlu konfirmasi" di kamus fitur; blok rilis sampai pemilik data mengonfirmasi. | PO |
| R-09 | Pengguna menafsirkan indeks sebagai "lahan tersedia" | Tinggi | Tinggi | Mikrokopi: "Indeks menunjukkan **keserupaan lingkungan** dengan taman eksisting, bukan ketersediaan/kepemilikan lahan." Tampilkan di panel SHAP dan Dashboard. | PO |
| R-10 | Kesan sistem resmi Pemkot | Rendah | Sedang | Tidak memakai lambang kota di identitas; footer menyatakan konteks akademik. | PO |

### 6.3 Anggaran latensi rendering raster

```mermaid
flowchart LR
    A["Pan/zoom"] -->|"≤ 16 ms/frame"| B["MapLibre minta tile"]
    B -->|"cache browser hit<br/>≈ 0 ms"| F["Render"]
    B -->|"miss"| C["FastAPI /tiles"]
    C -->|"LRU hit ≤ 10 ms"| F
    C -->|"rio-tiler baca COG<br/>≤ 150 ms"| D["Colormap + PNG encode<br/>≤ 50 ms"]
    D --> F
```

| Tahap | Target p95 |
| :-- | --: |
| Tile cache hit (browser/HTTP) | ≈ 0 ms |
| Tile LRU server hit | ≤ 10 ms |
| Tile cold render (baca COG + encode) | ≤ 300 ms |
| `/inspect` server | ≤ 250 ms |
| Klik → panel lengkap (end-to-end, LAN) | ≤ 500 ms |
| First meaningful map paint `/peta` | ≤ 3 s (10 Mbps) |

### 6.4 Batasan teknis

1. Resolusi analitik tetap **30 m**. Sistem tidak boleh menampilkan presisi lebih tinggi dari data (koordinat klik dipetakan ke piksel 30 m).
2. SHAP **GradientExplainer** adalah aproksimasi (*expected gradients*). Aditivitas tidak eksak.
3. Nilai SHAP adalah **Σ kontribusi 15 × 15 piksel** per kanal. Nilai ini menjelaskan pengaruh **konteks 450 m**, bukan hanya piksel pusat. Panel wajib menjelaskan hal ini.
4. Model *presence-only*: "background" bukan "pasti bukan taman". Metrik precision harus dibaca dengan konteks ini.
5. Backend tunggal tanpa autentikasi. Cocok untuk demo/akademik, bukan untuk produksi publik berskala besar.

---

## 7. Fase Eksekusi (ASD-STE100)

> **Catatan gaya.** Bagian ini ditulis dalam **ASD-STE100 Simplified Technical English** karena standar tersebut didefinisikan untuk bahasa Inggris. Aturan yang dipakai: satu instruksi per kalimat, kalimat prosedural ≤ 20 kata, kalimat deskriptif ≤ 25 kata, kalimat aktif dan imperatif, satu istilah untuk satu konsep, tanpa idiom. Setiap fase dapat disalin langsung sebagai prompt untuk agen pemrograman. **Istilah UI Bahasa Indonesia** (label, pesan) ditulis dalam tanda kutip dan harus disalin persis.

### 7.0 Peta fase

```mermaid
gantt
    title SIRIH-BATU — Rencana Fase
    dateFormat  YYYY-MM-DD
    axisFormat  %d %b
    section Fondasi
    F0 Monorepo & aset brand       :f0, 2026-12-16, 2d
    section Data
    F1 Pipeline ETL 01–04          :f1, after f0, 5d
    section Backend
    F2 FastAPI v1                  :f2, after f1, 3d
    section Frontend
    F3 Fondasi FE & token          :f3, after f0, 3d
    F4 Landing Page                :f4, after f3, 2d
    F5 Peta Utama                  :f5, after f2, 4d
    F6 SHAP Inspector              :f6, after f5, 3d
    F7 Dashboard                   :f7, after f6, 3d
    F8 Informasi Model             :f8, after f4, 2d
    section Rilis
    F9 QA, performa, deploy        :f9, after f7, 3d
```

```mermaid
flowchart LR
    F0 --> F1 --> F2 --> F5 --> F6 --> F7 --> F9
    F0 --> F3 --> F4 --> F8 --> F9
    F3 --> F5
```

### 7.1 Global rules (apply to all phases)

```text
RULE G-1.  Use the monorepo structure in PRD section 2.6. Do not add top-level folders.
RULE G-2.  Do not write to data/raw/. Treat it as read-only.
RULE G-3.  Write generated files only to data/processed/.
RULE G-4.  Do not import TensorFlow in backend/.
RULE G-5.  Read all model metrics from data/processed/model/model_card.json. Do not hard-code metrics.
RULE G-6.  Read all colors from frontend/src/styles/design-tokens.css. Do not hard-code HEX values in components.
RULE G-7.  Read layer order, opacity and legend from frontend/src/config/layers.ts only.
RULE G-8.  Write all user-facing text in Bahasa Indonesia. Copy the quoted UI strings exactly.
RULE G-9.  Use the feature order in shap_metadata.json for all model channels.
RULE G-10. Add a test for each acceptance criterion that has an ID (for example IN-03).
RULE G-11. Stop and report if a quality gate fails. Do not skip the gate.
```

---

### Phase 0 — Monorepo and brand assets

**Goal:** Create the repository skeleton. Prepare the brand assets for web use.

**Input:** `Data WebGIS/` folder. PRD sections 2.6, 3.2, 3.3, 3.4.

**Procedure:**

1. Create the folder tree in PRD section 2.6.
2. Copy the source files from `Data WebGIS/` to `data/raw/`. Use the sub-folder map in section 2.6.
3. Copy `CNN_Taman.ipynb` and `SHAP_Taman.ipynb` to `research/`.
4. Write `research/README.md`. State that cell 5 of `SHAP_Taman.ipynb` uses the old UHI feature set.
5. Unzip the four font archives from `Data WebGIS/Font/`.
6. Convert the required weights to `.woff2`. Subset each file to Latin and Latin Extended.
7. Put the `.woff2` files in `frontend/public/fonts/`.
8. Write `frontend/src/styles/fonts.css` with one `@font-face` rule for each file. Set `font-display: swap`.
9. Copy the six SVG files from `Data WebGIS/Logo/` to `frontend/src/assets/brand/`.
10. Convert all `<text>` elements in the logo SVG files to outline paths. Use Bricolage Grotesque ExtraBold 800.
11. Compare each converted logo with the original in a browser. Make sure that the shapes are equal.
12. Convert the four park photos to `.webp` at 1600 px width. Put them in `frontend/public/images/`.
13. Do not copy `batu sigil.jpeg` to the frontend.
14. Write the root `Makefile` with the targets `pipeline`, `dev`, `build`, `test`, `tiles-static`.
15. Write `docker-compose.yml` with two services: `backend` and `frontend`.

**Output:** Repository skeleton, `data/raw/` filled, web fonts, outline logos.

**Acceptance check:**

- `data/raw/` contains 9 GeoTIFF files, 4 `paket_siap_shap` files and 2 GeoJSON files.
- The logo SVG files contain no `<text>` element.
- `make --dry-run pipeline` runs without error.

**Prompt:**

```text
Do Phase 0 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Create the monorepo in section 2.6. Fill data/raw/ from "Data WebGIS/".
Self-host the four fonts as woff2. Convert logo text to outline paths.
Report the file list and the acceptance check results.
```

---

### Phase 1 — Data pipeline (ETL 01–04)

**Goal:** Make all data web-ready. Rebuild the per-pixel SHAP lookup. Extract the cell 11 metrics automatically.

**Input:** `data/raw/`. PRD sections 0, 2.3, 2.4.2, 5.1, 5.3, 5.4.

**Procedure — `01_validate_alignment.py`:**

1. Open `data/raw/x/Elevasi.tif`. Use it as the reference grid.
2. Open each other GeoTIFF in `data/raw/`.
3. Compare the width, height, CRS, pixel size and origin with the reference grid.
4. Record the difference for each file in `data/processed/reports/alignment_report.json`.
5. Fail with exit code 1 if the width is not 447, the height is not 762, or the CRS is not EPSG:32749.
6. Fail with exit code 1 if an origin offset is one pixel (30 m) or more.
7. Write a warning if an origin offset is less than one pixel.
8. Apply the "index-aligned" policy to `LandCover_447x762.tif`. Use the reference transform for this file.
9. Record the policy and the offset values (25.1 m, 26.8 m) in the report.

**Procedure — `02_convert_to_cog.py`:**

1. Read the layer specification from `pipeline/config.py`. Use the 11 layers in PRD table 5.1.
2. Set an explicit NoData value for each raster. Use 0 for categorical data and −9999 for float data.
3. Reproject each raster from EPSG:32749 to EPSG:3857.
4. Use "nearest" resampling for categorical rasters. Use "bilinear" resampling for continuous rasters.
5. Write each raster as a COG. Use DEFLATE compression, 256 px blocks and overviews 2, 4 and 8.
6. Validate each COG with `rio cogeo validate`.
7. Calculate the minimum, maximum and the 2nd and 98th percentiles of each continuous raster. Use the source grid for this calculation.
8. Reproject the two GeoJSON files to EPSG:4326.
9. Remove the Z coordinate from all geometries.
10. Simplify the geometries with a 2 m tolerance. Keep the topology.
11. Round the coordinates to 6 decimals.
12. Dissolve the district polygons into one city boundary. Write it as `kota_boundary.geojson`.

**Procedure — `03_extract_model_artifacts.py`:**

1. Find the markdown cell with the text "Uji Akhir Independen pada Test Set" in `research/CNN_Taman.ipynb`.
2. Read the stream output of the next code cell.
3. Parse the AUC values, the classification report and the accuracy. Use the parser in PRD section 2.3.2.
4. Calculate the confusion matrix from precision, recall and support.
5. Parse the Spatial Block CV values, the sample counts, the parameter count and the class areas from their cells.
6. Compare the parsed values with the reference values in PRD section 2.3.2. Fail if a value is different.
7. Load `cnn_taman_model.keras` and `feature_scaler.pkl`.
8. Write `scaler.json` with the `mean_` and `scale_` arrays.
9. Build the 10-channel stack in the order of `shap_metadata.json`. Use the same steps as notebook cells 3 and 7.
10. Fill NaN values with the channel mean. Normalize the five continuous channels with the scaler.
11. Pad the stack with "reflect" mode. Use a pad of 7 pixels.
12. Predict all valid pixels with the model. Use a batch size of 256.
13. Compare the predictions with `CNN_Indeks_Kesesuaian_Taman.tif`. Fail if the maximum absolute difference is more than 1e-4.
14. Create a `shap.GradientExplainer` with `X_background` from `shap_input_tensors.npz`.
15. Calculate the base value as the mean prediction on `X_background`.
16. Calculate the SHAP values for each valid pixel. Sum each channel over the 15 × 15 window.
17. Calculate the window mean of each channel in the original scale.
18. Write `shap_lookup_32749.tif` with 21 bands. Use the band map in PRD section 2.4.2.
19. Write `shap_config.json`. Include the base value and the median additivity error.
20. Calculate the global mean absolute SHAP value for each feature.
21. Write `model_card.json` with all metrics, the hyperparameters, the architecture table and the global SHAP ranking.

**Procedure — `04_generate_zonal_stats.py`:**

1. Rasterize the district and village polygons to the reference grid. Use pixel centers.
2. Calculate the statistics in PRD section 4.4 for the city, each district and each village.
3. Calculate the candidate area as class 4 pixels that are not existing park pixels.
4. Find the dominant SHAP feature for each village.
5. Make sure that the sum of the class areas is 19,120.23 ha (±0.01 ha).
6. Write `kota.json`, `kecamatan.json`, `desa.json` and `histogram.json`.
7. Write `manifest.json` with the SHA-256 hash of each processed file and a `data_version` value.

**Output:** All files in PRD section 5.4.

**Acceptance check:**

- `make pipeline` runs from a clean `data/processed/` without error.
- `alignment_report.json` shows the LandCover offset.
- `model_card.json` contains AUC 0.9213, accuracy 0.8280 and CV AUC 0.8279 ± 0.0812.
- The prediction gate and the additivity gate pass.
- `pytest pipeline/tests` passes.

**Prompt:**

```text
Do Phase 1 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Write pipeline/01..04 and pipeline/lib/. Use Python 3.11.
Do not use cell 5 of SHAP_Taman.ipynb. It uses the wrong features.
Rebuild the SHAP lookup with the 10 features in shap_metadata.json.
Run all quality gates. Report each gate result and each output file size.
```

---

### Phase 2 — Backend API (FastAPI)

**Goal:** Serve tiles, pixel inspection, statistics and model data.

**Input:** `data/processed/`. PRD sections 2.4.4, 2.5, 6.1, 4.6.

**Procedure:**

1. Create the FastAPI app in `backend/app/main.py`. Add the prefix `/api/v1`.
2. Open all COG files and the SHAP lookup once at startup. Keep the handles in `DatasetRegistry`.
3. Return HTTP 503 with code `DATA_NOT_READY` if `manifest.json` is missing.
4. Write `GET /health`. Return the status and `data_version`.
5. Write `GET /layers`. Return the layer catalog from `manifest.json`.
6. Write `GET /tiles/{layer_id}/{z}/{x}/{y}.png`. Use rio-tiler and the colormap from the manifest.
7. Return a transparent PNG for tiles outside the data extent.
8. Add an LRU cache of 2,048 tiles. Add the header `Cache-Control: public, max-age=86400, immutable`.
9. Write `GET /inspect`. Validate `lat` and `lon` with Pydantic.
10. Transform the coordinate from EPSG:4326 to EPSG:32749 with pyproj. Set `always_xy=True`.
11. Return status `OUTSIDE_STUDY_AREA` if the point is outside the grid or outside the city polygon.
12. Read the 21 lookup bands at the pixel. Read the centre values of the six X layers from the source grid.
13. Return status `NODATA` with a reason if band 1 is −9999.
14. Find the village and the district with a Shapely STRtree.
15. Sort the contributions by absolute SHAP value. Add the label, the unit and the direction.
16. Set `flags.tepi_wilayah` if the 15 × 15 window contains a NoData pixel.
17. Set `flags.tepi_grid` if the pixel is 7 pixels or less from the grid edge.
18. Write `GET /stats` and `GET /model`. Read the JSON files from `data/processed/`.
19. Restrict CORS to the frontend origin in `.env`.
20. Add a rate limit of 30 requests per second per IP to `/inspect`.
21. Write tests. Use 50 random valid pixels. Compare the API values with the source GeoTIFF values.

**Output:** Running API on port 8000. OpenAPI docs at `/docs`.

**Acceptance check:**

- `pytest backend/tests` passes.
- Test IN-03 passes for 50 points (tolerance 1e-4).
- p95 latency of `/inspect` is 250 ms or less for 500 requests on the local machine.
- The backend image contains no TensorFlow package.

**Prompt:**

```text
Do Phase 2 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Build the FastAPI backend in backend/. Use the API contract in section 2.4.4.
Use the error codes and edge cases in section 6.1.
Report the test results and the measured p95 latency.
```

---

### Phase 3 — Frontend foundation

**Goal:** Create the React application shell, the design tokens and the shared components.

**Input:** PRD sections 2.1, 2.6, 3.

**Procedure:**

1. Create a Vite project with React 18 and TypeScript in `frontend/`.
2. Install Tailwind CSS, React Router, Zustand, TanStack Query, MapLibre GL JS, Recharts, d3-scale and Turf.
3. Copy the token block in PRD section 3.2 to `src/styles/design-tokens.css`.
4. Map the tokens in `tailwind.config.ts`. Use the sketch in PRD section 3.2.
5. Import `fonts.css`, `design-tokens.css` and `globals.css` in `main.tsx`.
6. Set the body font to Inter. Set the heading font to Plus Jakarta Sans.
7. Add the class `.num` with JetBrains Mono and `font-variant-numeric: tabular-nums`.
8. Create the routes `/`, `/peta`, `/dashboard` and `/metodologi`.
9. Lazy-load the `/peta` route. Make sure that MapLibre is not in the initial bundle.
10. Create the navbar. Use `logo-primary-light.svg`. Show the API status dot.
11. Create the shared components: Card, Badge, Slider, Toggle, Skeleton, Toast, EmptyState.
12. Write `lib/api.ts` with typed functions for each endpoint.
13. Write `lib/format.ts`. Use `Intl.NumberFormat("id-ID")` for values. Use a dot decimal for coordinates.
14. Set `icon-light.svg` as the favicon.

**Output:** Application shell with four empty pages.

**Acceptance check:**

- The initial JS bundle is 350 KB (gzip) or less.
- `grep -r "#[0-9A-Fa-f]\{6\}" src/features src/components` returns no result.
- All four routes open without console errors.

**Prompt:**

```text
Do Phase 3 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Build the frontend shell, the design tokens and the shared components.
Do not hard-code colors in components. Report the bundle size.
```

---

### Phase 4 — Landing page

**Goal:** Build the landing page with the platform description, the model accuracy and the call to action.

**Input:** PRD sections 3.4, 4.2.

**Procedure:**

1. Build the hero section. Use `logo-primary-dark.svg` on the `--color-primary` background.
2. Add a park photo behind the hero. Add a `#0F172A` overlay with 70% opacity.
3. Add the primary button "Jelajahi WebGIS". Link it to `/peta`.
4. Add the secondary button "Pelajari Metodologi". Link it to `/metodologi`.
5. Build the "Tentang Platform" section. Use the text in PRD section 4.2.2.
6. Build the "Akurasi Model" section. Fetch the data from `/api/v1/model`.
7. Show the six metrics in criterion LP-04.
8. Show a skeleton during loading. Show the retry message in criterion LP-06 on error.
9. Build the "Sekilas Hasil" section. Fetch the data from `/api/v1/stats?level=kota`.
10. Build the footer. Include the attribution text in criterion LP-09.

**Acceptance check:** Criteria LP-01 to LP-09 pass.

**Prompt:**

```text
Do Phase 4 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Build features/landing. Meet criteria LP-01 to LP-09.
Report the Lighthouse scores.
```

---

### Phase 5 — Main map

**Goal:** Build the map page with the basemaps, the layer sidebar, the legend and the map information bar.

**Input:** PRD sections 4.3.1–4.3.3, 4.3.5, 5.1, 5.2.

**Procedure:**

1. Write `config/basemaps.ts` with the three OpenFreeMap styles. Set "positron" as the default.
2. Write `config/map.ts` with the Kota Batu bounds, `minZoom` 10 and `maxZoom` 18.
3. Write `config/layers.ts` with the 11 layers in PRD table 5.1. Use the z-index values in section 4.3.3.
4. Write `stores/useMapStore.ts`. Store the basemap, the layer state, the inspect point and the panel state.
5. Create the map in `MapCanvas`. Fit the map to the city boundary at load.
6. Add each layer below the first symbol layer of the basemap.
7. Sort the thematic layers by z-index.
8. Set `raster-resampling` to "nearest" for all raster layers.
9. Re-add all thematic layers on the `style.load` event after a basemap change.
10. Change the admin line color when the basemap is "dark".
11. Build `LayerSidebar` with four groups in the order of PRD section 4.3.3.
12. Add a toggle and an opacity slider (step 5%) to each layer.
13. Build `Legend`. Show only the visible layers. Use the palettes in PRD section 5.2.
14. Build `MapInfoBar`. Show the scale bar, the cursor coordinates, the UTM coordinates, the zoom level and the basemap name.
15. Add the navigation control, the fullscreen control and the home button.
16. Add the village search. Fit the map to the selected village.
17. Synchronize the layer state with the URL query.

**Acceptance check:** Criteria BM-01 to BM-05, LY-01 to LY-06, LG-01 to LG-05, SR-01 and MI-01 to MI-08 pass.

**Prompt:**

```text
Do Phase 5 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Build features/map-explorer, config/layers.ts and stores/useMapStore.ts.
Meet the BM, LY, LG, SR and MI criteria. Report each criterion result.
```

---

### Phase 6 — SHAP inspector

**Goal:** Show the pixel values and the local SHAP chart in the right panel after a map click.

**Input:** PRD sections 2.4.3, 2.4.4, 4.3.4, 6.1.

**Procedure:**

1. Listen to the map `click` event.
2. Test the point against `kota_boundary.geojson` with Turf.
3. Show the toast in EC-01 if the point is outside the boundary. Stop.
4. Put the marker at the point. Use the marker tokens.
5. Open the right panel with a skeleton.
6. Call `/api/v1/inspect`. Cancel the previous request with an AbortController.
7. Show the "NODATA" card if the status is `NODATA`.
8. Show the index, the class badge, the base value and the SHAP sum if the status is `OK`.
9. Draw the waterfall chart with SVG and d3-scale. Start at the base value. End at the prediction.
10. Use `--shap-positive` for positive bars. Use `--shap-negative` for negative bars.
11. Show the point value and the window value below each feature label.
12. Write `lib/narrative.ts`. Use the template rules in PRD section 4.3.4.
13. Show the edge notes if `tepi_wilayah` or `tepi_grid` is true.
14. Show the additivity note if the gap is more than 0.05.
15. Show the existing park badge if `taman_eksisting` is true.
16. Use "value only" mode if no model layer is visible.
17. Close the panel and remove the marker on the Esc key.
18. Add "Pin untuk dibandingkan" for a maximum of three points.
19. Add the CSV export. Use UTF-8 BOM and the separator ";".
20. Add the PNG export of the chart with the icon watermark.
21. Show the panel as a bottom sheet if the viewport width is less than 1024 px.

**Acceptance check:** Criteria IN-01 to IN-14 and edge cases EC-01 to EC-15 pass.

**Prompt:**

```text
Do Phase 6 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Build features/shap-inspector. Meet criteria IN-01 to IN-14.
Handle edge cases EC-01 to EC-15. Report each result.
```

---

### Phase 7 — Statistics dashboard

**Goal:** Show the zonal statistics for the city, the districts and the villages.

**Input:** PRD section 4.4. `/api/v1/stats`.

**Procedure:**

1. Fetch the city, district and village statistics.
2. Build four KPI cards. Use the metrics in PRD section 4.4.
3. Build the stacked bar chart of the class composition for each district.
4. Build the histogram of the index with 20 bins. Add the threshold lines.
5. Build the global SHAP importance chart. Use one neutral color.
6. Build the village ranking table. Sort it by candidate area.
7. Open `/peta?desa={name}` when the user clicks a table row.
8. Add the district filter. Update all charts and the table on the client.
9. Add the CSV export of the village table.
10. Add a data table alternative for each chart for screen readers.

**Acceptance check:** Criteria DB-01 to DB-09 pass.

**Prompt:**

```text
Do Phase 7 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Build features/dashboard. Meet criteria DB-01 to DB-09. Report each result.
```

---

### Phase 8 — Model information

**Goal:** Explain the method, the accuracy and the variables.

**Input:** PRD section 4.5. `/api/v1/model`. `manifest.json`.

**Procedure:**

1. Build the page with the ten sections in PRD section 4.5.
2. Show the methodology paragraph exactly as written in PRD section 4.5.
3. Draw the method flow diagram as a static SVG. Add a `<title>` and a text description.
4. Show the architecture table, the hyperparameters, the metrics and the confusion matrix.
5. Draw the bar chart of AUC for each spatial block.
6. Show the variable table with the units and the ranges from `manifest.json`.
7. Add the "Lihat di peta" button for each variable.
8. Add the sticky table of contents. Highlight the active section.
9. Write the limitations section. Include the items in PRD section 4.5 point 9.

**Acceptance check:** Criteria MD-01 to MD-06 pass.

**Prompt:**

```text
Do Phase 8 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Build features/model-info. Meet criteria MD-01 to MD-06. Report each result.
```

---

### Phase 9 — Quality assurance, performance and deployment

**Goal:** Verify all criteria. Deploy the system with Docker Compose.

**Procedure:**

1. Run all unit tests in `pipeline/`, `backend/` and `frontend/`.
2. Write end-to-end tests with Playwright for the four user flows in PRD section 1.5.
3. Measure the latency budget in PRD section 6.3. Record the results.
4. Run Lighthouse on all four pages. Record the scores.
5. Test the class palette with a colour-blindness simulator.
6. Test keyboard navigation on all pages.
7. Test the pages on Chrome, Edge, Firefox and Safari.
8. Build the Docker images. Make sure that the backend image has no TensorFlow package.
9. Start the system with `docker compose up`.
10. Write `README.md` with the setup steps, the pipeline steps and the known limitations.

**Acceptance check:** All P0 criteria pass. NF-01 to NF-08 pass. The demo runs from one command.

**Prompt:**

```text
Do Phase 9 of PRD_SIRIH-BATU.md section 7. Obey rules G-1 to G-11.
Run all tests and measurements. Deploy with docker compose.
Report a table of all criterion IDs with pass or fail.
```

---

## 8. Lampiran

### 8.1 Sketsa `stores/useMapStore.ts`

```ts
import { create } from "zustand";
import { LAYERS } from "@/config/layers";

type BasemapId = "positron" | "bright" | "dark";
interface LayerState { visible: boolean; opacity: number }
interface PinnedPoint { id: 1 | 2 | 3; lng: number; lat: number }

interface MapState {
  basemap: BasemapId;
  layers: Record<string, LayerState>;
  inspectPoint: { lng: number; lat: number } | null;
  rightPanel: "closed" | "loading" | "open";
  pinned: PinnedPoint[];
  setBasemap: (id: BasemapId) => void;
  toggleLayer: (id: string) => void;
  setOpacity: (id: string, opacity: number) => void;
  setInspectPoint: (p: { lng: number; lat: number } | null) => void;
  pin: () => void;
  unpin: (id: PinnedPoint["id"]) => void;
  reset: () => void;
}

const initialLayers = Object.fromEntries(
  LAYERS.map((l) => [l.id, { visible: l.defaultVisible, opacity: l.defaultOpacity }])
);

export const useMapStore = create<MapState>((set, get) => ({
  basemap: "positron",
  layers: initialLayers,
  inspectPoint: null,
  rightPanel: "closed",
  pinned: [],
  setBasemap: (basemap) => set({ basemap }),
  toggleLayer: (id) => set((s) => ({ layers: { ...s.layers, [id]: { ...s.layers[id], visible: !s.layers[id].visible } } })),
  setOpacity: (id, opacity) => set((s) => ({ layers: { ...s.layers, [id]: { ...s.layers[id], opacity } } })),
  setInspectPoint: (p) => set({ inspectPoint: p, rightPanel: p ? "loading" : "closed" }),
  pin: () => {
    const { inspectPoint, pinned } = get();
    if (!inspectPoint || pinned.length >= 3) return;
    const id = ([1, 2, 3] as const).find((n) => !pinned.some((p) => p.id === n))!;
    set({ pinned: [...pinned, { id, ...inspectPoint }] });
  },
  unpin: (id) => set((s) => ({ pinned: s.pinned.filter((p) => p.id !== id) })),
  reset: () => set({ basemap: "positron", layers: initialLayers, inspectPoint: null, rightPanel: "closed", pinned: [] }),
}));
```

### 8.2 Contoh respons `/api/v1/inspect`

```json
{
  "status": "OK",
  "koordinat": { "lat": -7.8712, "lon": 112.5268, "utm_x": 668412.3, "utm_y": 9129877.1, "row": 502, "col": 196 },
  "admin": { "desa": "Sisir", "kecamatan": "Batu" },
  "model": { "indeks": 0.8641, "kelas": 4, "kelas_label": "Sangat Sesuai", "taman_eksisting": false },
  "shap": {
    "base_value": 0.2680,
    "prediksi": 0.8641,
    "sum_shap": 0.5893,
    "additivity_gap": 0.0068,
    "kontribusi": [
      { "fitur": "Slope", "label": "Kemiringan Lereng", "shap": 0.2140, "nilai_titik": 3.2, "nilai_jendela": 5.1, "satuan": "°", "arah": "menaikkan" },
      { "fitur": "RD", "label": "Jarak ke Jaringan Jalan", "shap": 0.1410, "nilai_titik": 45.0, "nilai_jendela": 120.4, "satuan": "m", "arah": "menaikkan" },
      { "fitur": "LC_Tree", "label": "Tutupan: Pohon", "shap": -0.0820, "nilai_titik": null, "nilai_jendela": 0.0, "satuan": "% jendela", "arah": "menurunkan" }
    ]
  },
  "flags": { "tepi_wilayah": false, "tepi_grid": false },
  "data_version": "2026.12.16-a1b2c3d"
}
```

*(Angka di atas adalah ilustrasi skema, bukan hasil model.)*

### 8.3 Daftar keputusan terbuka

| ID | Pertanyaan | Default di PRD | Pemutus |
| :-- | :-- | :-- | :-- |
| D-01 | Pertahankan palet Sand→Crimson untuk kesesuaian taman, atau ganti ke ramp hijau? | Pertahankan (ikuti guideline) | Pemilik produk |
| D-02 | Kebijakan LandCover: index-aligned atau resample ke grid acuan? | Index-aligned (konsisten dengan pelatihan) | Pemilik data |
| D-03 | Satuan `Slope` (° / %) dan `PD` (jiwa/ha / jiwa/km²)? | ° dan jiwa/ha (ditandai "perlu konfirmasi") | Pemilik data |
| D-04 | SHAP lookup stride 1 (eksak per piksel) atau stride 2 (lebih cepat)? | Stride 1 | Pemilik data (tergantung akses GPU) |
| D-05 | Hosting: lokal/kampus (Docker) atau cloud publik? | Docker lokal untuk sidang | Pemilik produk |

### 8.4 Glosarium

| Istilah | Arti |
| :-- | :-- |
| 2D-CNN | Jaringan saraf konvolusi 2 dimensi yang membaca patch raster multi-kanal |
| Patch / jendela | Potongan 15 × 15 piksel (450 × 450 m) di sekitar piksel pusat |
| Presence-only | Data label hanya berisi lokasi "ada" (taman). Lokasi lain adalah latar, bukan "pasti tidak" |
| SHAP | SHapley Additive exPlanations — kontribusi tiap fitur terhadap prediksi |
| Base value | Rata-rata prediksi model pada data latar acuan; titik awal waterfall |
| COG | Cloud Optimized GeoTIFF — GeoTIFF bertile dengan overview untuk akses parsial via HTTP |
| Spatial Block CV | Validasi silang dengan membagi peta menjadi blok wilayah agar data uji terpisah secara geografis |
| Index-aligned | Raster diperlakukan sejajar berdasarkan indeks baris/kolom, bukan koordinat |

---

*Dokumen ini dibuat dari audit langsung terhadap `Data WebGIS/` pada 15 Desember 2026. Semua angka model bersumber dari output tersimpan di `CNN_Taman.ipynb` dan `SHAP_Taman.ipynb`.*
