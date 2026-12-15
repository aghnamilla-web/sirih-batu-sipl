"""Step 02 — COG and GeoJSON outputs."""
import json
import re

import pytest
import rasterio

import config
from lib import io as pio

RASTER_IDS = [s["id"] for s in config.RASTER_LAYERS]


@pytest.mark.parametrize("layer_id", RASTER_IDS)
def test_cog_is_valid_web_mercator(processed, layer_id):
    p = processed / "cog" / f"{layer_id}.tif"
    assert pio.validate_cog(p)["valid"]
    spec = next(s for s in config.RASTER_LAYERS if s["id"] == layer_id)
    with rasterio.open(p) as ds:
        assert ds.crs.to_epsg() == 3857
        assert ds.overviews(1) == [2, 4, 8]
        assert ds.block_shapes[0] == (256, 256)
        assert ds.nodata == spec["nodata"]
        assert ds.dtypes[0] == spec["dtype"]
        assert ds.profile["compress"].lower() == "deflate"


def test_continuous_layers_have_stretch_statistics(processed):
    ls = pio.read_json(processed / "reports" / "layer_stats.json")
    for s in config.RASTER_LAYERS:
        st = ls["rasters"][s["id"]]["source_grid_stats"]
        if s["data_type"] == "continuous":
            assert st["min"] <= st["p2"] <= st["p98"] <= st["max"]
        else:
            assert st["value_counts"]
    assert ls["rasters"]["cnn-kelas"]["source_grid_stats"]["value_counts"] == {
        str(k): v["pixels"] for k, v in config.REFERENCE_CLASS_AREA.items()}


@pytest.mark.parametrize("name,n", [("admin_kecamatan", 3), ("admin_desa", 24), ("kota_boundary", 1)])
def test_geojson_is_web_ready(processed, name, n):
    p = processed / "vector" / f"{name}.geojson"
    assert p.stat().st_size < config.GEOJSON_MAX_BYTES
    text = p.read_text(encoding="utf-8")
    fc = json.loads(text)
    assert "crs" not in fc  # RFC 7946: EPSG:4326 implied
    assert len(fc["features"]) == n
    # every number has at most 6 decimals, and coordinates are 2D lon/lat in Kota Batu
    assert not re.search(r"\d\.\d{7,}", json.dumps([f["geometry"] for f in fc["features"]]))

    def walk(c):
        if isinstance(c[0], (int, float)):
            assert len(c) == 2 and 112.4 < c[0] < 112.7 and -8.0 < c[1] < -7.7
        else:
            for x in c:
                walk(x)

    import shapely.geometry

    for f in fc["features"]:
        walk(f["geometry"]["coordinates"])
        assert shapely.geometry.shape(f["geometry"]).is_valid


def test_desa_have_names_and_kecamatan(processed):
    fc = json.loads((processed / "vector" / "admin_desa.geojson").read_text(encoding="utf-8"))
    props = [f["properties"] for f in fc["features"]]
    assert {p["WADMKC"] for p in props} == {"Batu", "Bumiaji", "Junrejo"}
    assert len({p["id"] for p in props}) == 24
