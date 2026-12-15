"""GET /api/v1/inspect - IN-03, IN-04, IN-05, IN-08, IN-09 (backend part), EC-01..EC-06, EC-11."""
from __future__ import annotations

import math

import numpy as np
import pytest

from app.services.sampler import GridSpec, Sampler
from conftest import pixel_center_lonlat, read_raw

N_POINTS = 50
TOL = 1e-4


@pytest.fixture(scope="session")
def ref_points(registry, raw_indeks):
    """50 random valid pixels (seed 42) whose centre lies inside the Kota Batu polygon."""
    _, valid = raw_indeks
    rows, cols = np.nonzero(valid)
    rng = np.random.default_rng(42)
    pts = []
    for i in rng.permutation(len(rows)):
        r, c = int(rows[i]), int(cols[i])
        lon, lat = pixel_center_lonlat(registry, r, c)
        if registry.admin.in_city(lat, lon):
            pts.append((r, c, lat, lon))
        if len(pts) == N_POINTS:
            break
    assert len(pts) == N_POINTS
    return pts


@pytest.fixture(scope="session")
def responses(client, ref_points):
    out = []
    for r, c, lat, lon in ref_points:
        res = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon})
        assert res.status_code == 200, res.text
        out.append(res.json())
    return out


def test_in03_index_and_class_equal_source_geotiff(ref_points, responses, raw_indeks, raw_kelas):
    """IN-03: indeks and kelas equal CNN_Indeks / CNN_Kelas at 50 reference points (tolerance 1e-4)."""
    indeks, _ = raw_indeks
    worst = 0.0
    for (r, c, _, _), body in zip(ref_points, responses):
        assert body["status"] == "OK"
        assert (body["koordinat"]["row"], body["koordinat"]["col"]) == (r, c)
        d = abs(body["model"]["indeks"] - indeks[r, c])
        worst = max(worst, d)
        assert d <= TOL, f"pixel ({r},{c}): |d| = {d}"
        assert body["model"]["kelas"] == int(raw_kelas[r, c])
    print(f"IN-03: max |indeks - CNN_Indeks| = {worst:.2e} over {len(responses)} points")


def test_in03_shap_and_window_values_equal_lookup(registry, ref_points, responses):
    names = registry.feature_names
    for (r, c, _, _), body in zip(ref_points, responses):
        lk = registry.lookup[:, r, c]
        by = {k["fitur"]: k for k in body["shap"]["kontribusi"]}
        for j, f in enumerate(names):
            assert abs(by[f]["shap"] - lk[1 + j]) <= 1e-5
            assert math.isclose(by[f]["nilai_jendela"], lk[11 + j], rel_tol=1e-6, abs_tol=1e-4)


def test_in05_point_values_equal_source_x_rasters(registry, ref_points, responses):
    """Centre values of the continuous X layers equal the source GeoTIFFs (Slope converted to degrees)."""
    k = registry.shap_config["input_reconstruction"]["slope"]["k"]
    src = {f["code"]: f["source"] for f in registry.features if f.get("source")}
    raw = {code: read_raw(path) for code, path in src.items()}
    for (r, c, _, _), body in zip(ref_points, responses):
        by = {kk["fitur"]: kk for kk in body["shap"]["kontribusi"]}
        for code, (arr, nd) in raw.items():
            v = float(arr[r, c])
            got = by[code]["nilai_titik"]
            if nd is not None and v == nd:
                assert got is None
                continue
            if code == "Slope":
                v = math.degrees(math.atan(k * v))
            assert got is not None and math.isclose(got, v, rel_tol=1e-5, abs_tol=1e-3), (code, got, v)
        for kk in body["shap"]["kontribusi"]:
            assert kk["satuan"]
            if kk["fitur"].startswith("LC_"):
                assert kk["nilai_titik"] is None and 0.0 <= kk["nilai_jendela"] <= 1.0


def test_in04_ten_features_sorted_and_additive(registry, responses):
    for body in responses:
        s = body["shap"]
        k = s["kontribusi"]
        assert len(k) == 10 and {x["fitur"] for x in k} == set(registry.feature_names)
        mags = [abs(x["shap"]) for x in k]
        assert mags == sorted(mags, reverse=True)
        for x in k:
            assert x["arah"] == ("menaikkan" if x["shap"] >= 0 else "menurunkan")
        assert s["prediksi"] == body["model"]["indeks"]
        assert abs(s["sum_shap"] - sum(x["shap"] for x in k)) <= 1e-4
        # IN-08 needs the gap: |base + sum - prediksi|
        assert abs(s["additivity_gap"] - abs(s["base_value"] + s["sum_shap"] - s["prediksi"])) <= 1e-5
        assert s["base_value"] == pytest.approx(registry.base_value, abs=1e-6)


def test_ec04_ec05_flags_match_pipeline_quality_flags(registry, ref_points, responses):
    for (r, c, _, _), body in zip(ref_points, responses):
        q = int(registry.quality_flags[r, c])
        assert q != 255
        assert body["flags"]["tepi_wilayah"] == bool(q & 1)
        assert body["flags"]["tepi_grid"] == bool(q & 2)
        assert body["flags"]["shap_perkiraan"] == bool(q & 4)


def test_admin_names_present(responses):
    named = [b for b in responses if b["admin"]["desa"] and b["admin"]["kecamatan"]]
    assert len(named) >= int(0.95 * len(responses))


def test_ec01_outside_grid(client):
    body = client.get("/api/v1/inspect", params={"lat": -7.0, "lon": 112.5}).json()
    assert body["status"] == "OUTSIDE_STUDY_AREA"
    assert body["koordinat"]["row"] is None and body["model"] is None and body["shap"] is None


def test_ec02_inside_grid_outside_polygon(client, registry):
    lon, lat = pixel_center_lonlat(registry, 0, 0)  # grid corner
    assert not registry.admin.in_city(lat, lon)
    body = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon}).json()
    assert body["status"] == "OUTSIDE_STUDY_AREA"
    assert (body["koordinat"]["row"], body["koordinat"]["col"]) == (0, 0)


def test_ec03_nodata_pixel_inside_polygon(client, registry, raw_indeks):
    _, valid = raw_indeks
    rows, cols = np.nonzero(~valid)
    rng = np.random.default_rng(7)
    for i in rng.permutation(len(rows)):
        r, c = int(rows[i]), int(cols[i])
        lon, lat = pixel_center_lonlat(registry, r, c)
        if registry.admin.in_city(lat, lon):
            break
    else:
        pytest.skip("no NoData pixel inside the city polygon")
    body = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon}).json()
    assert body["status"] == "NODATA"
    assert body["reason"] and body["model"] is None and body["shap"] is None


def test_ec03_cloud_reason(client, registry):
    lc = registry.values[5]
    rows, cols = np.nonzero((lc == 10) & (registry.lookup[0] == registry.nodata))
    for r, c in zip(rows, cols):
        lon, lat = pixel_center_lonlat(registry, int(r), int(c))
        if registry.admin.in_city(lat, lon):
            body = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon}).json()
            assert body["status"] == "NODATA"
            assert body["reason"] == "Piksel tertutup awan pada data tutupan lahan"
            return
    pytest.skip("no cloud pixel (LandCover code 10) inside the city polygon")


def test_ec06_floor_on_pixel_border():
    s = Sampler(GridSpec(crs="EPSG:32749", width=447, height=762, res=30.0, origin_x=662520.0, origin_y=9144960.0))
    p = s.index(662520.0 + 100 * 30.0, 9144960.0 - 200 * 30.0)  # exact corner of pixel (200, 100)
    assert (p.row, p.col, p.inside_grid) == (200, 100, True)
    p = s.index(662520.0 + 447 * 30.0, 9144960.0)  # right edge = outside
    assert not p.inside_grid
    assert not s.index(float("nan"), 0.0).inside_grid


def test_ec06_deterministic(client, ref_points):
    _, _, lat, lon = ref_points[0]
    a = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon}).json()
    b = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon}).json()
    assert a == b


def test_ec11_in09_existing_park(client, registry):
    rows, cols = np.nonzero((registry.values[7] == 1) & (registry.lookup[0] != registry.nodata))
    assert len(rows) > 0
    for r, c in zip(rows, cols):
        lon, lat = pixel_center_lonlat(registry, int(r), int(c))
        if registry.admin.in_city(lat, lon):
            body = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon}).json()
            assert body["status"] == "OK" and body["model"]["taman_eksisting"] is True
            return
    pytest.fail("no existing park pixel inside the city polygon")


@pytest.mark.parametrize("params", [
    {"lat": "abc", "lon": 112.5}, {"lat": 91, "lon": 112.5}, {"lat": -7.8, "lon": 181},
    {"lat": -7.8}, {"lat": "nan", "lon": 112.5},
])
def test_invalid_coordinate_422(client, params):
    res = client.get("/api/v1/inspect", params=params)
    assert res.status_code == 422
    assert res.json()["code"] == "INVALID_COORDINATE"


def test_inspect_cache_header_and_version(client, ref_points, registry):
    _, _, lat, lon = ref_points[0]
    res = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon})
    assert res.headers["cache-control"] == "public, max-age=3600"
    assert res.json()["data_version"] == registry.data_version
