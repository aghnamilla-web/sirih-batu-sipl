"""Step 04 — zonal statistics and manifest."""
import re

import pytest

import config
from lib import io as pio


@pytest.fixture(scope="module")
def stats(processed):
    return {n: pio.read_json(processed / "stats" / f"{n}.json") for n in ("kota", "kecamatan", "desa", "histogram")}


def test_class_area_sum_equals_valid_area(stats):
    k = stats["kota"]
    total = sum(v["luas_ha"] for v in k["kelas"].values())
    assert abs(total - config.EXPECTED_TOTAL_AREA_HA) <= config.AREA_TOLERANCE_HA
    assert k["piksel_valid"] == config.EXPECTED_VALID_PIXELS
    assert abs(k["luas_valid_ha"] - total) <= config.AREA_TOLERANCE_HA


def test_class_values_equal_notebook(stats):
    for c, ref in config.REFERENCE_CLASS_AREA.items():
        got = stats["kota"]["kelas"][str(c)]
        assert got["piksel"] == ref["pixels"]
        assert abs(got["luas_ha"] - ref["ha"]) <= 0.01
        assert abs(got["persen"] - ref["pct"]) <= 0.01


def test_kpi_values(stats):
    from lib import grid

    k = stats["kota"]
    assert k["taman_eksisting"]["piksel"] == 1052  # notebook cell 5 (inside the study area)
    assert k["taman_eksisting"]["luas_ha"] == 94.68
    kelas, _ = grid.read_on_reference(config.RAW / "model_output" / "CNN_Kelas_Kesesuaian_Taman.tif")
    taman, _ = grid.read_on_reference(config.RAW / "y" / "TamanEks.tif")
    assert k["kandidat"]["piksel"] == int(((kelas == 4) & (taman != 1)).sum())
    assert [x["id"] for x in k["kpi"]] == ["wilayah-valid", "taman-eksisting", "sangat-sesuai", "kandidat"]


def test_admin_units_partition_the_city(stats):
    k = stats["kota"]
    assert len(stats["kecamatan"]["items"]) == 3
    assert len(stats["desa"]["items"]) == 24
    assert k["piksel_tanpa_desa"] == 0 and k["piksel_tanpa_kecamatan"] == 0
    assert sum(x["piksel_valid"] for x in stats["kecamatan"]["items"]) == k["piksel_valid"]
    assert sum(x["piksel_valid"] for x in stats["desa"]["items"]) == k["piksel_valid"]
    for c in "1234":
        assert sum(x["kelas"][c]["piksel"] for x in stats["desa"]["items"]) == k["kelas"][c]["piksel"]


def test_desa_ranking_and_dominant_factor(stats):
    items = stats["desa"]["items"]
    cand = [x["kandidat"]["luas_ha"] for x in items]
    assert cand == sorted(cand, reverse=True)
    assert [x["peringkat_kandidat"] for x in items] == list(range(1, 25))
    for x in items:
        assert x["faktor_dominan"]["fitur"] in config.FEATURE_NAMES
        assert set(x["variabel_x_mean"]) == set(config.FEATURE_NAMES[:5])
        assert set(x["shap_mean_abs"]) == set(config.FEATURE_NAMES)
    assert set(stats["desa"]["fitur"]) == set(config.FEATURE_NAMES)


def test_shap_direction(stats):
    """PRD 4.5 point 7: a direction of influence for every feature, from the grid SHAP."""
    a = stats["kota"]["shap_arah"]
    assert set(a["fitur"]) == set(config.FEATURE_NAMES)
    for code, v in a["fitur"].items():
        assert v["arah"] in {"menaikkan", "menurunkan", "campuran", "tidak berpengaruh"}
        if v["rho"] is None:
            assert v["arah"] == "tidak berpengaruh"
        else:
            assert -1 <= v["rho"] <= 1
    # LC_Bare_Ground is absent from the parks, so its SHAP is ~0 everywhere (PRD 5.3)
    assert a["fitur"]["LC_Bare_Ground"]["arah"] == "tidak berpengaruh"


def test_histogram(stats):
    h = stats["histogram"]
    assert len(h["bins"]) == 21 and h["bins"][0] == 0 and h["bins"][-1] == 1
    assert sum(h["kota"]) == config.EXPECTED_VALID_PIXELS
    assert len(h["desa"]) == 24 and len(h["kecamatan"]) == 3


def test_stats_files_are_small(processed):
    for p in (processed / "stats").glob("*.json"):
        assert p.stat().st_size < 50 * 1024, p.name


def test_manifest_hashes_and_catalog(processed):
    m = pio.read_json(processed / "manifest.json")
    assert re.fullmatch(r"\d{4}\.\d{2}\.\d{2}-[0-9a-f]{7}", m["data_version"])
    required = ["reports/alignment_report.json", "model/model_card.json", "model/scaler.json",
                "shap/shap_lookup_32749.tif", "shap/shap_config.json",
                "stats/kota.json", "stats/kecamatan.json", "stats/desa.json", "stats/histogram.json",
                "vector/admin_kecamatan.geojson", "vector/admin_desa.geojson", "vector/kota_boundary.geojson"]
    required += [f"cog/{s['id']}.tif" for s in config.RASTER_LAYERS]
    for r in required:
        assert r in m["files"], r
    for rel, meta in m["files"].items():
        assert pio.sha256_file(processed / rel) == meta["sha256"], rel
    assert [layer["id"] for layer in m["layers"]] == [s["id"] for s in config.LAYER_SPECS]
    assert m["shap"]["complete"] is True
    assert "shap/inspect_values_32749.tif" in m["files"]
    assert (processed / "manifest.json").stat().st_size < 20 * 1024


def test_nf06_no_run_timestamp_outside_manifest(processed):
    """NF-06: two runs give identical manifest hashes apart from the timestamp, so no hashed JSON carries one."""
    m = pio.read_json(processed / "manifest.json")
    assert "generated_at" in m
    for rel in m["files"]:
        if rel.endswith(".json"):
            assert "generated_at" not in pio.read_json(processed / rel), rel


def test_inspect_values_raster(processed, feature_data):
    """Source-grid centre values for /inspect (Phase 2): equal the model-input rasters."""
    import numpy as np
    import rasterio

    from lib import grid

    with rasterio.open(processed / "shap" / "inspect_values_32749.tif") as ds:
        assert ds.crs == grid.REFERENCE_CRS and ds.transform == grid.REFERENCE_TRANSFORM
        assert ds.count == 8 and ds.nodata == config.NODATA_FLOAT
        v = ds.read()
    nd = config.NODATA_FLOAT
    for j, f in enumerate(config.FEATURE_NAMES[: config.N_CONTINUOUS]):
        raw = feature_data.raw[f]
        ok = ~np.isnan(raw)
        assert np.array_equal(v[j][ok], raw[ok].astype(np.float32)), f
        assert (v[j][~ok] == nd).all(), f
    lc = feature_data.landcover_codes
    assert np.array_equal(v[5][lc > 0], lc[lc > 0].astype(np.float32))
    kelas, _ = grid.read_on_reference(config.RAW / "model_output" / "CNN_Kelas_Kesesuaian_Taman.tif")
    assert np.array_equal(v[6][kelas > 0], kelas[kelas > 0].astype(np.float32))
    assert int((v[7] == 1).sum()) == 1057
