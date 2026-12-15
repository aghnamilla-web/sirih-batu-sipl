"""04 — Zonal statistics (city, 3 kecamatan, 24 desa) and the data manifest.

Outputs:
  data/processed/stats/{kota,kecamatan,desa,histogram}.json
  data/processed/manifest.json   (SHA-256 of every processed file, data_version, layer catalog)
Gate (exit 1): sum of the class areas of the city != 19,120.23 ha (+- 0.01 ha).
"""
from __future__ import annotations

import hashlib
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
import rasterio  # noqa: E402
import shapely  # noqa: E402
from rasterio import features as rfeatures  # noqa: E402

import config  # noqa: E402
from lib import features, grid  # noqa: E402
from lib import io as pio  # noqa: E402

BINS = np.linspace(0.0, 1.0, 21)
FEATS = {f["code"]: f for f in config.FEATURES}

# Direction of influence (PRD 4.5 point 7): how a feature's 450 m window mean moves its SHAP value.
ARAH_RHO = 0.2          # |Spearman rho| below this is reported as "campuran" (no clear direction)
ARAH_SAMPLE = 60_000    # valid pixels sampled for the rank correlation (seeded, deterministic)
ARAH_MIN_SHAP = 1e-3    # mean |SHAP| below this: "tidak berpengaruh" (LC_Bare_Ground is ~4e-6)


def shap_direction(stack: np.ndarray, shap: np.ndarray, valid: np.ndarray) -> dict:
    """Spearman rho between each channel's 15 x 15 window mean and that channel's SHAP, over valid pixels.

    SHAP in the lookup is the sum over the window, so the window mean (reflect padding, as in the model input)
    is the value it answers to. rho > 0: more of the feature raises the index; rho < 0: it lowers it.
    """
    from scipy.ndimage import uniform_filter
    from scipy.stats import spearmanr

    rows, cols = np.nonzero(valid)
    rng = np.random.default_rng(config.SEED)
    pick = rng.choice(rows.size, size=min(ARAH_SAMPLE, rows.size), replace=False)
    rows, cols = rows[pick], cols[pick]
    out = {}
    for i, code in enumerate(config.FEATURE_NAMES):
        wmean = uniform_filter(stack[..., i].astype(np.float64), size=config.WINDOW, mode="reflect")
        x, s = wmean[rows, cols], shap[rows, cols, i].astype(np.float64)
        ok = ~np.isnan(x) & ~np.isnan(s)
        # a rank correlation of numerical noise means nothing: below ARAH_MIN_SHAP the feature has no influence
        if float(np.mean(np.abs(s[ok]))) < ARAH_MIN_SHAP or np.ptp(x[ok]) == 0:
            out[code] = {"rho": None, "arah": "tidak berpengaruh"}
            continue
        rho = float(spearmanr(x[ok], s[ok]).statistic)
        arah = "menaikkan" if rho >= ARAH_RHO else "menurunkan" if rho <= -ARAH_RHO else "campuran"
        out[code] = {"rho": round(rho, 3), "arah": arah}
    return {"metode": f"Spearman rho antara rerata jendela {config.WINDOW}x{config.WINDOW} dan nilai SHAP kanal yang sama, "
                      f"{rows.size} piksel valid (seed {config.SEED}); |rho| < {ARAH_RHO} = campuran",
            "fitur": out}


def load_admin(path: Path, name_field: str):
    import geopandas as gpd

    gdf = gpd.read_file(path)
    if gdf.crs is None:
        gdf = gdf.set_crs(config.GRID_CRS)
    gdf = gdf.to_crs(config.GRID_CRS)
    geoms = shapely.force_2d(gdf.geometry.values)
    rows = []
    for (_, r), g in zip(gdf.iterrows(), geoms):
        rows.append({"id": pio.slugify(r[name_field]), "nama": r[name_field], "kecamatan": r.get("WADMKC"),
                     "luas_poligon_ha": float(r["LUAS"]), "luas_geometri_ha": float(g.area / 10_000.0),
                     "geom": g if g.is_valid else shapely.make_valid(g)})
    return rows


def rasterize(rows: list[dict]) -> np.ndarray:
    """Zone index per pixel (0 = none). Pixel centres decide membership (all_touched=False)."""
    shapes = [(r["geom"], i + 1) for i, r in enumerate(rows)]
    return rfeatures.rasterize(shapes, out_shape=grid.SHAPE, transform=grid.REFERENCE_TRANSFORM,
                               fill=0, all_touched=False, dtype="int16")


def r2(v: float) -> float:
    return round(float(v), 2)


def zone_stats(m: np.ndarray, d: dict) -> dict:
    """Statistics for the zone mask ``m`` (already limited to valid model pixels)."""
    n = int(m.sum())
    area = n * config.PIXEL_AREA_HA
    out = {"piksel_valid": n, "luas_valid_ha": r2(area)}
    kelas = d["kelas"][m]
    out["kelas"] = {}
    for k, label in config.CLASS_LABELS.items():
        c = int((kelas == k).sum())
        out["kelas"][str(k)] = {"label": label, "piksel": c, "luas_ha": r2(c * config.PIXEL_AREA_HA),
                                "persen": r2(c / n * 100) if n else 0.0}
    taman = d["taman"][m]
    c = int(taman.sum())
    out["taman_eksisting"] = {"piksel": c, "luas_ha": r2(c * config.PIXEL_AREA_HA),
                              "persen": r2(c / n * 100) if n else 0.0}
    cand = (kelas == 4) & ~taman
    c = int(cand.sum())
    out["kandidat"] = {"definisi": "Kelas 4 (Sangat Sesuai) dan bukan taman eksisting", "piksel": c,
                       "luas_ha": r2(c * config.PIXEL_AREA_HA), "persen": r2(c / n * 100) if n else 0.0}
    idx = d["indeks"][m]
    out["indeks"] = ({"mean": round(float(idx.mean()), 4), "median": round(float(np.median(idx)), 4),
                      "std": round(float(idx.std()), 4), "min": round(float(idx.min()), 4),
                      "max": round(float(idx.max()), 4)} if n else None)
    out["histogram"] = np.histogram(idx, bins=BINS)[0].astype(int).tolist()
    shap_abs = np.abs(d["shap"][m])  # (n, 10), NaN where not explained
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        mean_abs = np.nanmean(shap_abs, axis=0) if n else np.full(10, np.nan)
    tot = float(np.nansum(mean_abs))
    out["shap_mean_abs"] = {f: round(float(v), 5) for f, v in zip(config.FEATURE_NAMES, mean_abs)}
    out["shap_persen"] = {f: r2(v / tot * 100) if tot else 0.0 for f, v in zip(config.FEATURE_NAMES, mean_abs)}
    if n and np.isfinite(mean_abs).any():
        j = int(np.nanargmax(mean_abs))
        out["faktor_dominan"] = {"fitur": config.FEATURE_NAMES[j], "label": FEATS[config.FEATURE_NAMES[j]]["label"],
                                 "mean_abs_shap": round(float(mean_abs[j]), 5)}
    else:
        out["faktor_dominan"] = None
    out["variabel_x_mean"] = {}
    for f in config.FEATURE_NAMES[: config.N_CONTINUOUS]:
        v = d["raw"][f][m]
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", RuntimeWarning)
            out["variabel_x_mean"][f] = round(float(np.nanmean(v)), 4) if n else None
    lc = d["lc"][m]
    out["tutupan_lahan_persen"] = {name: r2((lc == code).sum() / n * 100) if n else 0.0
                                   for code, name in config.LC_CLASSES.items()}
    return out


FITUR_DICT = {f["code"]: {"label": f["label"], "satuan": f["unit"], "tipe": f["type"]} for f in config.FEATURES}


def kpi(s: dict) -> list[dict]:
    return [
        {"id": "wilayah-valid", "label": "Wilayah valid", "nilai": s["luas_valid_ha"], "satuan": "ha",
         "sub": s["piksel_valid"], "sub_satuan": "piksel"},
        {"id": "taman-eksisting", "label": "Taman eksisting", "nilai": s["taman_eksisting"]["luas_ha"],
         "satuan": "ha", "sub": s["taman_eksisting"]["persen"], "sub_satuan": "%"},
        {"id": "sangat-sesuai", "label": "Sangat Sesuai", "nilai": s["kelas"]["4"]["luas_ha"], "satuan": "ha",
         "sub": s["kelas"]["4"]["persen"], "sub_satuan": "%"},
        {"id": "kandidat", "label": "Kandidat taman baru", "nilai": s["kandidat"]["luas_ha"], "satuan": "ha",
         "sub": s["kandidat"]["persen"], "sub_satuan": "%"},
    ]


def layer_catalog(layer_stats: dict, vector_stats: dict) -> list[dict]:
    cat = []
    for z, spec in enumerate(config.LAYER_SPECS):
        e = {k: spec[k] for k in ("id", "title", "kind", "opacity", "visible")}
        e["z_order"] = len(config.LAYER_SPECS) - z
        if spec["kind"] == "raster":
            st = layer_stats[spec["id"]]
            e.update(data_type=spec["data_type"], unit=spec["unit"], dtype=spec["dtype"], nodata=spec["nodata"],
                     file=st["file"], bounds_4326=st["bounds_4326"], stats=st["source_grid_stats"],
                     render=spec["render"], tile_url=f"/api/v1/tiles/{spec['id']}/{{z}}/{{x}}/{{y}}.png",
                     minzoom=10, maxzoom=14, source=spec["source"])
            if spec.get("feature"):
                e["feature"] = spec["feature"]
            if st.get("value_transform"):
                e["value_transform"] = st["value_transform"]["transform"]
        else:
            vname = Path(spec["output"]).stem
            e.update(file=spec["output"], geometry=spec["geometry"], label_field=spec["label_field"],
                     features=vector_stats[vname]["features"], bounds_4326=vector_stats[vname]["bounds_4326"])
        cat.append(e)
    return cat


INSPECT_BANDS = [*config.FEATURE_NAMES[: config.N_CONTINUOUS], "landcover_code", "kelas", "taman_eksisting"]


def write_inspect_values(fd, kelas: np.ndarray, taman_raw: np.ndarray) -> Path:
    """Centre-pixel values on the original EPSG:32749 grid for GET /inspect (Phase 2).

    The backend reads only data/processed/ (PRD 2.6). The web COGs are reprojected to EPSG:3857,
    so they cannot give exact source-grid values. Bands (float32, NoData -9999):
      1-5  NDVI, Elevasi, PD, Slope (degrees), RD - original scale, as the model input
      6    ESRI LandCover code (geo-aligned; 10 = cloud kept, so /inspect can name the NoData reason)
      7    CNN_Kelas 1-4
      8    TamanEks (1 = existing park, 0 = not)
    """
    nd = np.float32(config.NODATA_FLOAT)
    bands = []
    for f in config.FEATURE_NAMES[: config.N_CONTINUOUS]:
        a = fd.raw[f].astype(np.float32).copy()
        a[np.isnan(a)] = nd
        bands.append(a)
    lc = fd.landcover_codes.astype(np.float32)
    lc[fd.landcover_codes == 0] = nd
    bands.append(lc)
    k = kelas.astype(np.float32)
    k[kelas == 0] = nd
    bands.append(k)
    bands.append(np.where(taman_raw == 1, 1.0, 0.0).astype(np.float32))
    path = config.SHAP_DIR / "inspect_values_32749.tif"
    pio.write_cog(path, np.stack(bands), grid.REFERENCE_TRANSFORM, grid.REFERENCE_CRS, config.NODATA_FLOAT,
                  predictor=3, overview_resampling="nearest", band_descriptions=INSPECT_BANDS, interleave="pixel")
    return path


def main() -> int:
    errors: list[str] = []
    print("[04] load rasters")
    lookup_path = config.SHAP_DIR / "shap_lookup_32749.tif"
    with rasterio.open(lookup_path) as ds:
        lk = ds.read().astype(np.float32)
    lk[lk == config.NODATA_FLOAT] = np.nan
    kelas, _ = grid.read_on_reference(config.RAW / "model_output" / "CNN_Kelas_Kesesuaian_Taman.tif")
    taman_raw, _ = grid.read_on_reference(config.RAW / "y" / "TamanEks.tif")
    fd = features.load_features()
    valid = (kelas > 0) & ~np.isnan(lk[0])
    if int(valid.sum()) != int((kelas > 0).sum()):
        errors.append("CNN_Kelas valid mask differs from lookup band 1 valid mask")
    d = {
        "kelas": kelas, "taman": taman_raw == 1, "indeks": lk[0],
        "shap": np.moveaxis(lk[1:11], 0, -1), "raw": fd.raw, "lc": fd.landcover,
    }

    print("[04] rasterize admin polygons (pixel centres)")
    kec_rows = load_admin(config.ADMIN_KECAMATAN, "WADMKC")
    desa_rows = load_admin(config.ADMIN_DESA, "NAMOBJ")
    kec_idx, desa_idx = rasterize(kec_rows), rasterize(desa_rows)

    kota = zone_stats(valid, d)
    total_ha = sum(v["luas_ha"] for v in kota["kelas"].values())
    area_ok = abs(total_ha - config.EXPECTED_TOTAL_AREA_HA) <= config.AREA_TOLERANCE_HA
    print(f"  sum class area = {total_ha:,.2f} ha (expected {config.EXPECTED_TOTAL_AREA_HA:,.2f}) "
          f"-> {'PASS' if area_ok else 'FAIL'}")
    if not area_ok:
        errors.append(f"class area sum {total_ha} ha != {config.EXPECTED_TOTAL_AREA_HA} ha")
    ref_ok = all(kota["kelas"][str(k)]["piksel"] == v["pixels"] for k, v in config.REFERENCE_CLASS_AREA.items())
    print(f"  class pixel counts equal the notebook values: {ref_ok}")
    if not ref_ok:
        errors.append("class pixel counts differ from the notebook reference")

    kota.update({
        "id": "kota-batu", "nama": "Kota Batu", "kpi": kpi(kota),
        "piksel_tanpa_kecamatan": int((valid & (kec_idx == 0)).sum()),
        "piksel_tanpa_desa": int((valid & (desa_idx == 0)).sum()),
        "catatan": "Indeks menunjukkan keserupaan lingkungan dengan taman eksisting, "
                   "bukan ketersediaan atau kepemilikan lahan.",
        "sumber": "Sumber: Output 2D-CNN, diolah",
    })
    del kota["histogram"]
    print("[04] SHAP direction per feature (window mean vs SHAP)")
    kota["shap_arah"] = shap_direction(features.build_stack(fd), d["shap"], valid)
    for code, v in kota["shap_arah"]["fitur"].items():
        print(f"  {code:15s} rho={v['rho']}  {v['arah']}")

    kec_out = []
    for i, r in enumerate(kec_rows):
        s = zone_stats(valid & (kec_idx == i + 1), d)
        del s["histogram"]
        kec_out.append({"id": r["id"], "nama": r["nama"], "luas_poligon_ha": r2(r["luas_poligon_ha"]),
                        "luas_geometri_ha": r2(r["luas_geometri_ha"]), **s})
    desa_out = []
    for i, r in enumerate(desa_rows):
        s = zone_stats(valid & (desa_idx == i + 1), d)
        del s["histogram"]
        desa_out.append({"id": r["id"], "nama": r["nama"], "kecamatan": r["kecamatan"],
                         "kecamatan_id": pio.slugify(r["kecamatan"]), "luas_poligon_ha": r2(r["luas_poligon_ha"]),
                         "luas_geometri_ha": r2(r["luas_geometri_ha"]), **s})
    desa_out.sort(key=lambda x: -x["kandidat"]["luas_ha"])
    for rank, x in enumerate(desa_out, start=1):
        x["peringkat_kandidat"] = rank

    hist = {
        "bins": [round(float(b), 2) for b in BINS],
        "ambang_kelas": list(config.CLASS_THRESHOLDS),
        "kota": np.histogram(d["indeks"][valid], bins=BINS)[0].astype(int).tolist(),
        "kecamatan": {r["id"]: np.histogram(d["indeks"][valid & (kec_idx == i + 1)], bins=BINS)[0].astype(int).tolist()
                      for i, r in enumerate(kec_rows)},
        "desa": {r["id"]: np.histogram(d["indeks"][valid & (desa_idx == i + 1)], bins=BINS)[0].astype(int).tolist()
                 for i, r in enumerate(desa_rows)},
    }
    if sum(hist["kota"]) != kota["piksel_valid"]:
        errors.append("histogram counts do not sum to the valid pixel count")

    gen = datetime.now(timezone.utc).isoformat(timespec="seconds")
    # the run time goes in manifest.json only, so two runs give byte-identical stats files (NF-06)
    common = {"satuan_luas": "ha", "luas_piksel_ha": config.PIXEL_AREA_HA,
              "fitur": FITUR_DICT}
    # Compact JSON: these files are served to the browser (PRD 5.4: < 50 KB each).
    pio.write_json(config.STATS_DIR / "kota.json", {**common, **kota}, compact=True)
    pio.write_json(config.STATS_DIR / "kecamatan.json", {**common, "items": kec_out}, compact=True)
    pio.write_json(config.STATS_DIR / "desa.json", {**common, "urutan_default": "kandidat.luas_ha menurun",
                                                    "items": desa_out}, compact=True)
    pio.write_json(config.STATS_DIR / "histogram.json", {**common, **hist}, compact=True)
    print(f"  kecamatan={len(kec_out)} desa={len(desa_out)} "
          f"(valid px outside any desa: {kota['piksel_tanpa_desa']})")

    print("[04] inspect values (source grid, for /inspect)")
    iv_path = write_inspect_values(fd, kelas, taman_raw)
    print(f"  {iv_path.relative_to(config.PROCESSED).as_posix()} {iv_path.stat().st_size / 1024:.1f} KB")

    # manifest ---------------------------------------------------------------------------------
    print("[04] manifest")
    files = {}
    for p in sorted(config.PROCESSED.rglob("*")):
        rel = p.relative_to(config.PROCESSED).as_posix()
        if p.is_file() and rel != "manifest.json" and not rel.startswith("_work"):
            files[rel] = {"sha256": pio.sha256_file(p), "bytes": p.stat().st_size}
    digest = hashlib.sha256("".join(f"{k}:{v['sha256']}" for k, v in files.items()).encode()).hexdigest()
    data_version = f"{datetime.now(timezone.utc):%Y.%m.%d}-{digest[:7]}"
    ls = pio.read_json(config.REPORTS_DIR / "layer_stats.json")
    card = pio.read_json(config.MODEL_DIR / "model_card.json")
    shap_cfg = pio.read_json(config.SHAP_DIR / "shap_config.json")
    manifest = {
        "data_version": data_version,
        "model_version": card["model_version"],
        "generated_at": gen,
        "grid": shap_cfg["grid"] | {"crs": config.GRID_CRS},
        "layers": layer_catalog(ls["rasters"], ls["vectors"]),
        "shap": {"file": "shap/shap_lookup_32749.tif", "config": "shap/shap_config.json",
                 "complete": shap_cfg["complete"], "status": shap_cfg["shap_status"],
                 "quality_flags": shap_cfg["quality_flags"]["file"],
                 "inspect_values": {"file": "shap/inspect_values_32749.tif", "bands": INSPECT_BANDS,
                                    "nodata": config.NODATA_FLOAT}},
        "files": files,
    }
    pio.write_json(config.PROCESSED / "manifest.json", manifest)
    if not shap_cfg["complete"]:
        errors.append("SHAP lookup is incomplete (03 ran with --limit)")

    for p in sorted(config.STATS_DIR.glob("*.json")) + [config.PROCESSED / "manifest.json"]:
        print(f"  {p.relative_to(config.PROCESSED).as_posix():25s} {p.stat().st_size / 1024:7.1f} KB")
    print(f"  data_version = {data_version}")
    for e in errors:
        print(f"  ERROR {e}")
    print(f"[04] gate: {'FAIL' if errors else 'PASS'}")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
