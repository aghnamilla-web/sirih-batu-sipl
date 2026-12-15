"""Step 01 — reference grid and alignment report."""
import numpy as np
import pytest
import rasterio
from affine import Affine
from rasterio.io import MemoryFile

import config
from lib import grid
from lib import io as pio


def _mem_raster(origin, width=config.GRID_WIDTH, height=config.GRID_HEIGHT, crs=config.GRID_CRS):
    mem = MemoryFile()
    ds = mem.open(driver="GTiff", width=width, height=height, count=1, dtype="uint8", crs=crs,
                  transform=Affine(30, 0, origin[0], 0, -30, origin[1]))
    ds.write(np.zeros((1, height, width), np.uint8))
    return mem, ds


def test_reference_raster_is_the_reference_grid():
    with rasterio.open(config.REFERENCE_RASTER) as ds:
        assert (ds.width, ds.height) == (447, 762)
        assert ds.crs.to_epsg() == 32749
        assert ds.transform == grid.REFERENCE_TRANSFORM
        grid.assert_reference_grid(ds)


def test_offset_below_one_pixel_is_accepted():
    mem, ds = _mem_raster((662545.1, 9144933.2))
    c = grid.compare(ds)
    assert 0 < c["max_offset_px"] < 1
    grid.assert_reference_grid(ds)  # warning only, no exception
    ds.close(); mem.close()


@pytest.mark.parametrize("origin", [(662550.0, 9144960.0), (662520.0, 9144925.0)])
def test_offset_of_one_pixel_or_more_fails(origin):
    mem, ds = _mem_raster(origin)
    with pytest.raises(grid.GridError):
        grid.assert_reference_grid(ds)
    ds.close(); mem.close()


@pytest.mark.parametrize("kw", [{"width": 446}, {"height": 763}, {"crs": "EPSG:32748"}])
def test_wrong_shape_or_crs_fails(kw):
    mem, ds = _mem_raster(config.GRID_ORIGIN, **kw)
    with pytest.raises(grid.GridError):
        grid.assert_reference_grid(ds)
    ds.close(); mem.close()


def test_geo_aligned_landcover_equals_one_pixel_shift():
    path = config.RAW / "x" / "LandCover_447x762.tif"
    raw, _ = grid.read_on_reference(path, "index-aligned")
    geo, _ = grid.read_on_reference(path, "geo-aligned")
    assert np.array_equal(geo[1:, 1:], raw[:-1, :-1])
    assert (geo[0] == 0).all() and (geo[:, 0] == 0).all()


def test_alignment_report_records_landcover_offset(processed):
    rep = pio.read_json(processed / "reports" / "alignment_report.json")
    assert rep["errors"] == []
    assert len(rep["files"]) == 9
    lc = rep["policies"]["landcover"]
    assert lc["offset_m"] == {"x": 25.1, "y": 26.8}
    assert lc["policy"] == config.LANDCOVER_POLICY
    others = [f for f in rep["files"] if "LandCover" not in f["file"]]
    assert all(f["max_offset_px"] == 0 for f in others)
