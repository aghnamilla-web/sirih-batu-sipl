"""GET /api/v1/tiles - rendering, transparent tiles, cache headers, ETag, LRU (PRD 2.5, Phase 2 steps 6-8)."""
from __future__ import annotations

import io

import morecantile
import numpy as np
import pytest
import rasterio

from app.services.colormaps import build_renderer, hex_to_rgb
from app.services.tiles import TileCache

TMS = morecantile.tms.get("WebMercatorQuad")
CENTER = (112.53, -7.86)


def decode(png: bytes) -> np.ndarray:
    """PNG -> (4, H, W) RGBA via GDAL (paletted PNG expanded with its colour table)."""
    with rasterio.MemoryFile(png) as mem, mem.open() as ds:
        idx = ds.read(1)
        cmap = ds.colormap(1)
    lut = np.zeros((256, 4), dtype=np.uint8)
    for k, v in cmap.items():
        lut[k] = v
    return lut[idx].transpose(2, 0, 1)


@pytest.fixture(scope="module")
def raster_ids(registry):
    return list(registry.rasters)


def test_every_raster_layer_renders(client, raster_ids):
    t = TMS.tile(*CENTER, 12)
    for lid in raster_ids:
        res = client.get(f"/api/v1/tiles/{lid}/12/{t.x}/{t.y}.png")
        assert res.status_code == 200, lid
        assert res.headers["content-type"] == "image/png"
        assert res.headers["cache-control"] == "public, max-age=86400, immutable"
        rgba = decode(res.content)
        assert rgba.shape == (4, 256, 256)
        if lid != "y-taman":  # sparse layer
            assert (rgba[3] > 0).mean() > 0.2, lid


def test_outside_extent_is_transparent(client):
    res = client.get("/api/v1/tiles/cnn-kelas/12/0/0.png")
    assert res.status_code == 200
    assert not decode(res.content)[3].any()


def test_categorical_colours_follow_manifest(client, registry):
    entry = registry.rasters["cnn-kelas"].entry
    allowed = {hex_to_rgb(c["color"]) for c in entry["render"]["classes"]}
    t = TMS.tile(*CENTER, 13)
    rgba = decode(client.get(f"/api/v1/tiles/cnn-kelas/13/{t.x}/{t.y}.png").content)
    opaque = rgba[3] == 255
    colours = {tuple(int(v) for v in rgba[:3, i, j]) for i, j in zip(*np.nonzero(opaque))}
    assert colours and colours <= allowed
    assert set(np.unique(rgba[3])) <= {0, 255}


def test_dark_theme_variant(client, registry):
    rows, cols = np.nonzero(registry.values[7] == 1)
    # any park pixel: tile at z14 around it
    from conftest import pixel_center_lonlat

    lon, lat = pixel_center_lonlat(registry, int(rows[0]), int(cols[0]))
    t = TMS.tile(lon, lat, 14)
    dark = decode(client.get(f"/api/v1/tiles/y-taman/14/{t.x}/{t.y}.png", params={"theme": "dark"}).content)
    light = decode(client.get(f"/api/v1/tiles/y-taman/14/{t.x}/{t.y}.png").content)
    cls = registry.rasters["y-taman"].entry["render"]["classes"][0]
    on = light[3] == 255
    assert on.any()
    assert tuple(light[:3, on][:, 0]) == hex_to_rgb(cls["color"])
    assert tuple(dark[:3, on][:, 0]) == hex_to_rgb(cls["color_dark"])


def test_highlight_dims_other_classes(client, registry):
    """LG-05: ?highlight=4 keeps class 4 opaque and draws the other classes at 20 % alpha."""
    entry = registry.rasters["cnn-kelas"].entry
    c4 = hex_to_rgb(next(c["color"] for c in entry["render"]["classes"] if c["value"] == 4))
    t = TMS.tile(*CENTER, 12)
    url = f"/api/v1/tiles/cnn-kelas/12/{t.x}/{t.y}.png"
    plain = decode(client.get(url).content)
    hl = decode(client.get(url, params={"highlight": 4}).content)
    drawn = plain[3] == 255
    is4 = drawn & np.all(plain[:3] == np.array(c4)[:, None, None], axis=0)
    assert is4.any() and (drawn & ~is4).any()
    assert (hl[3][is4] == 255).all()
    assert (hl[3][drawn & ~is4] == 51).all()
    assert not hl[3][~drawn].any()
    # continuous layers ignore the parameter
    t11 = TMS.tile(*CENTER, 11)
    e = f"/api/v1/tiles/x-elevasi/11/{t11.x}/{t11.y}.png"
    assert client.get(e, params={"highlight": 2}).content == client.get(e).content


def test_lru_hit_and_etag(client):
    t = TMS.tile(*CENTER, 11)
    url = f"/api/v1/tiles/x-elevasi/11/{t.x}/{t.y}.png"
    a = client.get(url)
    b = client.get(url)
    assert b.headers["x-tile-cache"] == "HIT"
    assert a.content == b.content
    assert a.headers["etag"] == b.headers["etag"]
    c = client.get(url, headers={"If-None-Match": a.headers["etag"]})
    assert c.status_code == 304


def test_unknown_layer_404(client):
    res = client.get("/api/v1/tiles/nope/12/1/1.png")
    assert res.status_code == 404 and res.json()["code"] == "LAYER_NOT_FOUND"


def test_invalid_tile_index(client):
    assert client.get("/api/v1/tiles/cnn-kelas/2/9/0.png").status_code == 422
    assert client.get("/api/v1/tiles/cnn-kelas/30/0/0.png").status_code == 422


def test_lru_eviction():
    c = TileCache(2)
    c.put(("a",), b"1")
    c.put(("b",), b"2")
    assert c.get(("a",)) == b"1"  # a is now most recent
    c.put(("c",), b"3")
    assert c.get(("b",)) is None and c.get(("a",)) == b"1" and len(c) == 2


def test_renderer_types():
    m = np.ma.MaskedArray(np.array([[0.0, 0.5, 1.0, -9999.0]]), mask=[[False, False, False, True]])
    lin = build_renderer({"id": "t", "render": {"type": "linear", "stops": [[0, "#000000"], [1, "#FFFFFF"]]}})
    idx, pal = lin(m, "light")
    assert idx[0, 3] == 0 and pal[0][3] == 0
    assert pal[int(idx[0, 0])][:3] == (0, 0, 0) and pal[int(idx[0, 2])][:3] == (255, 255, 255)
    cls = build_renderer({"id": "t", "render": {"type": "classes", "breaks": [0, 8, 15],
                                                "colors": ["#000001", "#000002", "#000003"]}})
    v = np.ma.MaskedArray(np.array([[0.0, 7.99, 8.0, 14.9, 15.0, 99.0]]))
    idx, pal = cls(v, "light")
    assert [pal[int(i)][2] for i in idx[0]] == [1, 1, 2, 2, 3, 3]
    q = build_renderer({"id": "t", "stats": {"quantile_breaks": [0, 0, 0, 0, 4.4, 288]},
                        "render": {"type": "quantile", "colors": ["#000001", "#000002", "#000003", "#000004",
                                                                  "#000005"]}})
    idx, pal = q(np.ma.MaskedArray(np.array([[0.0, 1.0, 4.4, 5.0]])), "light")
    assert [pal[int(i)][2] for i in idx[0]] == [1, 4, 4, 5]
