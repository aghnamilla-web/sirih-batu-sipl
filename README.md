# SIRIH-BATU

**Sistem Informasi Ruang Intervensi Hijau Kota Batu**: WebGIS kesesuaian lokasi taman berbasis 2D-CNN
dan Explainable AI (SHAP), dipetakan per 30 m. Spesifikasi lengkap: [`docs/PRD_SIRIH-BATU.md`](docs/PRD_SIRIH-BATU.md).
Proyek penelitian akademis, bukan sistem resmi Pemerintah Kota Batu.

## Struktur

| Folder | Isi |
| :-- | :-- |
| `data/raw/` | Data sumber, **read-only** (salinan `Data WebGIS/`) |
| `data/processed/` | Keluaran pipeline (jangan diedit manual) |
| `research/` | Notebook penelitian asli (arsip) |
| `pipeline/` | ETL Python 3.11, langkah `01` sampai `04` |
| `backend/` | API FastAPI, tanpa TensorFlow |
| `frontend/` | React + MapLibre: Beranda, Peta, Dashboard, Metodologi |
| `docs/` | PRD, ADR, laporan QA (`docs/qa/`) |

## Menjalankan WebGIS

Cara utama: jalankan backend dan frontend di dua terminal (setup di bawah), lalu buka
**http://localhost:5173**. API di http://localhost:8000 (dokumentasi: `/docs`).

### Setup

Butuh [uv](https://docs.astral.sh/uv/), GNU make dan Node.js 20 atau lebih baru.

```sh
make setup                              # Python 3.11 + dependensi pipeline
make setup-backend                      # venv backend
make bootstrap SOURCE="../Data WebGIS"  # isi data/raw, font, logo, foto
npm --prefix frontend ci
```

Lalu jalankan backend dan frontend di dua terminal:

```sh
make dev-backend    # http://localhost:8000
make dev-frontend   # http://localhost:5173  ← buka alamat ini
```

### Alternatif: Docker (belum diuji)

Butuh Docker Desktop, dan `data/processed/` sudah terisi (hasil `make pipeline`, atau salinan dari pemilik repo).

```sh
docker compose up --build
```

Hanya pada cara Docker ini frontend ada di http://localhost:8080 (build produksi), API tetap di :8000.
`data/processed/` dipasang read-only ke backend; frontend menyalin batas desa/kecamatan ke bundle saat build.
Bila frontend dibuka dari alamat lain, ubah `API_BASE_URL` dan `CORS_ORIGINS` di `.env` (lihat `.env.example`), lalu build ulang.

## Pipeline data

`make pipeline` menjalankan empat langkah berurutan; setiap langkah punya gerbang PASS/FAIL dan berhenti bila gagal.

| Langkah | Target | Isi |
| :-- | :-- | :-- |
| `01_validate_alignment.py` | `make validate` | Cek grid, CRS dan masker semua raster terhadap raster acuan (447 × 762, EPSG:32749, 30 m) |
| `02_convert_to_cog.py` | `make cog` | Raster ke COG EPSG:3857, batas administrasi ke GeoJSON EPSG:4326 |
| `03_extract_model_artifacts.py` | `make model` | Model card, scaler dan lookup SHAP per piksel. Langkah terberat (±1–2 jam di CPU) |
| `04_generate_zonal_stats.py` | `make stats` | Statistik kota, kecamatan, desa, histogram, nilai titik untuk `/inspect`, dan `manifest.json` |

Keluaran ditulis ke `data/processed/`; `data/raw/` tidak pernah ditulis. `manifest.json` berisi SHA-256 setiap berkas dan
`data_version`. Dua run dengan masukan yang sama menghasilkan hash identik; hanya `generated_at` di manifest yang berubah.

## Pengujian dan pengukuran

```sh
make test       # unit: pipeline, backend, frontend (+ cek HEX)
make e2e        # Playwright: alur persona, aksesibilitas, peta, di Chrome, Edge, Firefox, WebKit
make latency    # PRD §6.3: tile dan /inspect di server, lalu klik → panel dan first paint di build produksi
```

`make e2e` butuh `npx playwright install firefox webkit` sekali. Playwright menyalakan backend dan server dev sendiri
bila belum berjalan. `make latency` butuh backend di :8000 dan build produksi di :8080
(`npm --prefix frontend run build`, lalu `npm --prefix frontend run preview -- --port 8080`).
Hasil terakhir ada di [`docs/qa/phase9-report.md`](docs/qa/phase9-report.md).

## API

Prefix `/api/v1`. Kontrak lengkap: PRD §2.4.4 dan OpenAPI di `/docs`. Semua endpoint hanya GET.

| Endpoint | Isi |
| :-- | :-- |
| `GET /health` | status, `data_version`, `model_version` (503 `DATA_NOT_READY` bila pipeline belum jalan) |
| `GET /layers` | katalog layer dari `manifest.json` + legenda + URL tile |
| `GET /tiles/{layer_id}/{z}/{x}/{y}.png` | PNG 256 px berpalet; `?theme=dark` untuk basemap gelap, `?highlight=` untuk sorot kelas |
| `GET /inspect?lat=&lon=` | indeks, kelas, 10 kontribusi SHAP, nilai titik dan jendela, desa/kecamatan, flags |
| `GET /stats?level=kota\|kecamatan\|desa&id=` | statistik zonal + histogram |
| `GET /model` | `model_card.json` |
| `GET /download/{layer_id}.tif` | raster COG yang ada di katalog |

Pengaturan lewat `.env` (lihat `.env.example`): `DATA_DIR`, `CORS_ORIGINS`, `INSPECT_RATE_LIMIT`, `TILE_CACHE_SIZE`.

## Keterbatasan yang diketahui

- **Raster X bukan salinan persis input pelatihan.** Slope tidak dalam derajat dan tepi wilayah di-masking ulang
  (rincian di `research/README.md`). Karena gerbang prediksi gagal, peta indeks memakai fallback PRD R-03: band 1 = `CNN_Indeks` asli.
  SHAP di tepi wilayah ditandai sebagai perkiraan. Bila raster pelatihan asli tersedia, jalankan ulang dengan
  `PREDICTION_GATE_POLICY="strict"`.
- **Tutupan lahan geo-aligned**, bukan index-aligned seperti PRD A1, karena itulah yang dipakai saat pelatihan.
- **Model card tidak memuat** buffer sampling 15 px, faktor ReduceLROnPlateau, maupun titik kurva ROC, jadi Metodologi hanya menampilkan AUC.
- **Rentang zoom 8–18** (PRD: 10–18), atas keputusan pemilik. Titik tengah peta dijaga di dalam bbox Kota Batu + 10 km.
- **Label peta memakai Noto Sans** dari OpenFreeMap, karena font brand tidak punya glyph PBF.
- **Belum diuji:** `docker compose up` (Docker tidak terpasang di mesin pengembangan), Firefox (build Playwright gagal
  diluncurkan di Windows build 26300), dan Safari (diwakili WebKit Playwright, yang bukan Safari).
- **Langkah 03** tidak dijalankan ulang saat uji reproduktibilitas; hasilnya bergantung pada seed TensorFlow/SHAP.
- Basemap dan font peta dimuat dari OpenFreeMap, jadi peta butuh internet.

## Status fase

| Fase | Status |
| :-- | :-- |
| 0. Monorepo dan aset brand | selesai |
| 1. Pipeline data | selesai |
| 2. Backend API | selesai |
| 3. Fondasi frontend | selesai |
| 4. Beranda | selesai |
| 5. Peta utama | selesai |
| 6. Inspektor SHAP | selesai |
| 7. Dashboard | selesai |
| 8. Metodologi | selesai |
| 9. QA dan deploy | selesai, kecuali Docker, Firefox dan Safari belum diuji ([laporan](docs/qa/phase9-report.md)) |
