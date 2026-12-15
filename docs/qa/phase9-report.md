# Laporan QA Fase 9

Diukur 15–16 Desember 2026 di Windows 11 (build 26300), data `2026.12.15-f7f8294`, model `cnn-taman-2026-12-14`.
Semua angka di bawah berasal dari berkas bukti di folder ini; tidak ada yang diketik tangan.

## Ringkasan

| Pemeriksaan | Hasil | Bukti |
| :-- | :-- | :-- |
| Uji unit pipeline | 55 lulus | `make test-pipeline` |
| Uji unit backend | 47 lulus, 1 dilewati | `make test-backend` |
| Uji unit frontend (Vitest) | 102 lulus | `npm --prefix frontend run test` |
| E2E Chrome | 24/24 lulus | `e2e-results.json` |
| E2E Edge | 24/24 lulus | `e2e-results.json` |
| E2E WebKit (pengganti Safari) | 24/24 lulus | `e2e-results.json` |
| E2E Firefox | **belum diuji**: Firefox build Playwright gagal diluncurkan di mesin ini (galat side-by-side `mozglue`, juga setelah dipasang ulang) | `e2e-results.json` |
| Latensi server (§6.3) | semua lulus | `latency-server.json` |
| Latensi peramban (§6.3) | semua lulus | `latency-browser.json` |
| Lighthouse desktop, 4 halaman | Performance 91–99, Accessibility 100 | `lighthouse/summary.json` |
| Palet kelas, simulasi buta warna | lulus | bagian NF-04 |
| Reproduktibilitas manifest | lulus (01, 02, 04 dua kali) | bagian NF-06 |
| Image Docker / `docker compose up` | **belum diuji**: Docker tidak terpasang di mesin ini | bagian Docker |

Uji E2E: 4 alur persona PRD §1.5 (`flows.spec.ts`), axe WCAG 2.1 AA dan navigasi keyboard di 4 halaman (`a11y.spec.ts`),
LP-02, MI-06 dan pesan tanpa WebGL (`brand.spec.ts`), serta 9 kriteria peta (`map-ui.spec.ts`).

## Latensi (PRD §6.3)

| Ukuran | n | p50 | p95 | Batas | Hasil |
| :-- | --: | --: | --: | --: | :-- |
| Tile cold (semua MISS) | 299 | 5,9 ms | 9,0 ms | p95 ≤ 300 ms | lulus |
| Tile cache LRU | 299 | 1,3 ms | 1,8 ms | p95 ≤ 10 ms | lulus |
| Tile ETag 304 | 299 | 1,3 ms | 1,7 ms | ≤ 50 ms | lulus |
| `/inspect` | 300 | 2,4 ms | 3,0 ms | p95 ≤ 250 ms | lulus |
| Klik → panel lengkap (build produksi) | 6 | 225 ms | maks 268 ms | ≤ 500 ms | lulus |
| Tile terakhir `/peta` pertama kali, 10 Mbps, cache kosong | 1 | | 1,67 s | ≤ 3 s | lulus |

Server dan peramban berjalan di mesin yang sama, jadi angka server tidak memuat latensi jaringan.

## Lighthouse (desktop, build produksi)

| Halaman | Performance | Accessibility | Best practices | SEO | LCP | CLS |
| :-- | --: | --: | --: | --: | --: | --: |
| `/` | 99 | 100 | 100 | 100 | 0,9 s | 0 |
| `/peta` | 91 | 100 | 100 | 100 | 1,8 s | 0 |
| `/dashboard` | 99 | 100 | 100 | 100 | 1,0 s | 0 |
| `/metodologi` | 99 | 100 | 100 | 100 | 0,9 s | 0 |

Diperbaiki di fase ini: CLS 0,35 dan 0,30 di Dashboard dan Metodologi (footer melompat saat skeleton pendek),
urutan heading di `/peta`, `robots.txt` yang belum ada, dan nama aksesibel "Lihat di peta" yang tidak memuat teks tampilnya.

## Tabel kriteria

Status: **lulus**, **sebagian** (sebagian syarat terbukti, sisanya belum diuji), **belum diuji**. Tidak ada yang gagal.

| ID | Prioritas | Status | Bukti |
| :-- | :-- | :-- | :-- |
| LP-01 | P0 | lulus | `landing.test.tsx` |
| LP-02 | P0 | lulus | `brand.spec.ts` (Chrome, Edge, WebKit): wordmark berupa outline path, tanpa `<text>`, jadi tidak bisa jatuh ke font fallback. Firefox belum diuji |
| LP-03 | P0 | lulus | `landing.test.tsx` |
| LP-04 | P0 | lulus | `landing.test.tsx` |
| LP-05 | P0 | lulus | `landing.test.tsx` |
| LP-06 | P0 | lulus | `landing.test.tsx` |
| LP-07 | P1 | lulus | `map-ui.spec.ts` |
| LP-08 | P1 | lulus | Lighthouse `/`: Performance 99, Accessibility 100 |
| LP-09 | P0 | lulus | `landing.test.tsx` |
| BM-01 | P0 | lulus | `map.test.tsx` |
| BM-02 | P0 | lulus | `map-ui.spec.ts` |
| BM-03 | P0 | lulus | `map.test.tsx` |
| BM-04 | P1 | lulus | `map.test.tsx` |
| BM-05 | P0 | lulus | `map-ui.spec.ts` |
| LY-01 | P0 | lulus | `map.test.tsx` |
| LY-02 | P0 | lulus | `map-ui.spec.ts` |
| LY-03 | P0 | lulus | `map.test.tsx` |
| LY-04 | P0 | lulus | `map.test.tsx` |
| LY-05 | P1 | lulus | `map.test.tsx` |
| LY-06 | P1 | lulus | `map.test.tsx`, `flows.spec.ts` |
| LG-01 | P0 | lulus | `map.test.tsx` |
| LG-02 | P0 | lulus | `map.test.tsx` |
| LG-03 | P0 | lulus | `map.test.tsx` |
| LG-04 | P0 | lulus | `map.test.tsx` |
| LG-05 | P1 | lulus | `map.test.tsx`, `test_tiles.py` |
| SR-01 | P1 | lulus | `map.test.tsx` |
| IN-01 | P0 | lulus | `inspector.test.tsx` |
| IN-02 | P0 | lulus | `inspector.test.tsx`, `test_latency.py`, `perf.spec.ts` (maks 268 ms) |
| IN-03 | P0 | lulus | `inspector.test.tsx`, `test_inspect.py` |
| IN-04 | P0 | lulus | `inspector.test.tsx`, `test_inspect.py` |
| IN-05 | P0 | lulus | `inspector.test.tsx`, `test_inspect.py` |
| IN-06 | P0 | lulus | `inspector.test.tsx` |
| IN-07 | P0 | lulus | `inspector.test.tsx` |
| IN-08 | P0 | lulus | `inspector.test.tsx`, `test_inspect.py` |
| IN-09 | P0 | lulus | `inspector.test.tsx`, `test_inspect.py` |
| IN-10 | P0 | lulus | `inspector.test.tsx` |
| IN-11 | P1 | lulus | `inspector.test.tsx`, `flows.spec.ts` |
| IN-12 | P1 | lulus | `inspector.test.tsx`, `flows.spec.ts` |
| IN-13 | P1 | lulus | `inspector.test.tsx`, `flows.spec.ts` |
| IN-14 | P0 | lulus | `inspector.test.tsx` |
| MI-01 | P0 | lulus | `map-ui.spec.ts` |
| MI-02 | P0 | lulus | `map-ui.spec.ts`. Bug diperbaiki di fase ini: throttle membuang posisi terakhir kursor |
| MI-03 | P1 | lulus | `map.test.tsx` |
| MI-04 | P0 | lulus | `map-ui.spec.ts` |
| MI-05 | P0 | lulus | `map-ui.spec.ts` |
| MI-06 | P0 | lulus | `brand.spec.ts` |
| MI-07 | P0 | lulus, diubah | `map.test.tsx`. Keputusan pemilik: zoom 8–18 (PRD: 10–18). `maxBounds` diganti penjepit titik tengah di bbox + 10 km, karena `maxBounds` menghentikan zoom-out di sekitar z 10,6 |
| MI-08 | P1 | lulus | `map-ui.spec.ts` |
| DB-01 | P0 | lulus | `dashboard.test.tsx`, `test_stats.py` |
| DB-02 | P0 | lulus | `dashboard.test.tsx` |
| DB-03 | P0 | lulus | `dashboard.test.tsx` |
| DB-04 | P0 | lulus | `dashboard.test.tsx`, `flows.spec.ts` |
| DB-05 | P0 | lulus | `dashboard.test.tsx` |
| DB-06 | P1 | lulus | `dashboard.test.tsx` |
| DB-07 | P1 | lulus | `dashboard.test.tsx` |
| DB-08 | P1 | lulus | `dashboard.test.tsx`, `flows.spec.ts` |
| DB-09 | P0 | lulus | `dashboard.test.tsx` |
| MD-01 | P0 | lulus | `model-info.test.tsx` |
| MD-02 | P0 | lulus | `model-info.test.tsx` |
| MD-03 | P0 | lulus | `model-info.test.tsx` |
| MD-04 | P0 | lulus | `model-info.test.tsx` |
| MD-05 | P1 | lulus | `model-info.test.tsx` |
| MD-06 | P1 | lulus | `model-info.test.tsx` |
| NF-01 | | lulus | JS awal 114,7 KB gzip (batas 350 KB); MapLibre 212 KB di chunk terpisah, dimuat hanya di `/peta` (`check:bundle`) |
| NF-02 | | lulus | cache-hit p95 1,8 ms; miss p95 9,0 ms (`latency-server.json`) |
| NF-03 | | lulus | axe WCAG 2.1 A/AA: 0 pelanggaran di 4 halaman × 3 peramban; Tab mencapai semua kontrol dengan cincin fokus; Lighthouse Accessibility 100 |
| NF-04 | | lulus | pasangan kelas terburuk ΔE 16,8 (deutan), ambang 8; lihat catatan di bawah |
| NF-05 | | sebagian | Chrome, Edge, WebKit lulus; pesan tanpa WebGL lulus. Firefox dan Safari belum diuji |
| NF-06 | | lulus | `test_zonal_stats.py`; dua run 01, 02, 04: 24 berkas identik, manifest identik kecuali `generated_at`. Langkah 03 (SHAP) tidak dijalankan ulang |
| NF-07 | | lulus | `test_service.py` |
| NF-08 | | lulus | `test_service.py` |

### Kriteria penerimaan Fase 9

| Syarat | Status |
| :-- | :-- |
| Semua kriteria P0 lulus | lulus. Pengecualian: bagian Firefox dari LP-02 belum diuji |
| NF-01 sampai NF-08 lulus | 7 lulus, NF-05 sebagian (Firefox, Safari) |
| Demo berjalan dengan satu perintah | belum diuji: `docker compose up` belum pernah dijalankan |

## NF-04: palet kelas

`#FEF3C7 #F59E0B #D9480F #67001F` diperiksa dengan `validate_palette.js` dari skill dataviz (OKLab, simulasi Machado).

| Pemeriksaan | Hasil |
| :-- | :-- |
| Pemisahan CVD, semua pasangan | lulus, terburuk `#D9480F`/`#F59E0B` ΔE 16,8 (deutan); tritan 17,8 |
| Pemisahan penglihatan normal | lulus, terburuk ΔE 19,7 |
| Kontras ujung terang terhadap putih | 1,11 : 1. Peta menggambarnya di atas basemap, dan swatch legenda diberi garis hairline serta label teks |
| Satu rona (aturan ramp ordinal) | tidak berlaku: palet empat rona ditetapkan PRD §3.2 |

## NF-06: reproduktibilitas

Sebelumnya setiap berkas stats, `model_card.json` dan dua laporan menyimpan `generated_at`, sehingga hash berkas dan
`data_version` berubah tiap run. Sekarang waktu run hanya ada di `manifest.json`. Dua run berturut-turut langkah 01, 02 dan 04
menghasilkan `data_version` sama (`2026.12.15-f7f8294`) dan 24 hash berkas identik. Langkah 03 (SHAP penuh, ±1–2 jam)
tidak dijalankan ulang. `generated_at` di `model_card.json` yang ada dihapus dengan penulis JSON pipeline sendiri,
sama dengan keluaran 03 versi baru.

## Docker

| Bagian | Status |
| :-- | :-- |
| `backend/Dockerfile` | ada; gagal build bila TensorFlow terpasang |
| Dependensi backend tanpa TensorFlow | lulus: `uv pip compile backend/pyproject.toml` untuk Linux/Python 3.11 menghasilkan 65 paket, tanpa TensorFlow, Keras atau Torch |
| `frontend/Dockerfile`, `frontend/nginx.conf`, `.dockerignore` | dibuat di fase ini; context build = root repo agar GeoJSON ikut masuk bundle |
| `docker compose build` / `up` | belum diuji |

## Masalah yang ditemukan dan diperbaiki

1. MI-02: koordinat kursor bisa tertinggal di posisi lama, karena throttle 50 ms membuang event terakhir. Sekarang posisi terakhir selalu ditulis.
2. CLS Dashboard 0,35 dan Metodologi 0,30, karena footer tampil di bawah skeleton lalu melompat. Sekarang `main` minimal setinggi satu layar.
3. NF-06: timestamp di berkas olahan membuat hash berubah tiap run.
4. `/peta`: `h3` grup lapisan tanpa `h2` di atasnya. Ditambahkan judul "Lapisan peta" khusus pembaca layar.
5. `/metodologi`: label aksesibel "Lihat Elevasi di peta" tidak dimulai dengan teks tampil "Lihat di peta" (WCAG 2.5.3).
6. `robots.txt` belum ada; fallback SPA mengembalikan HTML.
7. Rentang zoom diubah ke 8–18 atas permintaan pemilik. Dengan `maxBounds` lama, zoom terjauh yang nyata hanya sekitar 10,6
   (seluruh layar harus muat di dalam bbox + 10 km). Kini titik tengah peta yang dijaga di dalam bbox + 10 km, dan raster
   disajikan mulai z 8.
