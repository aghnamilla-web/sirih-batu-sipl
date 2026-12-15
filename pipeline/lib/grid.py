"""Reference grid helpers (PRD 0.1)."""
from __future__ import annotations

from pathlib import Path

import numpy as np
import rasterio
from affine import Affine
from rasterio.crs import CRS
from rasterio.warp import Resampling, reproject

import config

REFERENCE_TRANSFORM = Affine(config.GRID_RES, 0.0, config.GRID_ORIGIN[0], 0.0, -config.GRID_RES, config.GRID_ORIGIN[1])
REFERENCE_CRS = CRS.from_string(config.GRID_CRS)
SHAPE = (config.GRID_HEIGHT, config.GRID_WIDTH)


class GridError(ValueError):
    """Raised when a raster does not match the reference grid."""


def describe(ds: rasterio.DatasetReader) -> dict:
    return {
        "width": ds.width,
        "height": ds.height,
        "crs": ds.crs.to_string() if ds.crs else None,
        "res": [float(ds.res[0]), float(ds.res[1])],
        "origin": [float(ds.transform.c), float(ds.transform.f)],
        "dtype": ds.dtypes[0],
        "nodata": None if ds.nodata is None else float(ds.nodata),
        "count": ds.count,
    }


def compare(ds: rasterio.DatasetReader) -> dict:
    """Compare a dataset with the reference grid. Return checks and origin offsets."""
    dx = float(ds.transform.c - REFERENCE_TRANSFORM.c)
    dy = float(ds.transform.f - REFERENCE_TRANSFORM.f)
    return {
        "width_ok": ds.width == config.GRID_WIDTH,
        "height_ok": ds.height == config.GRID_HEIGHT,
        "crs_ok": ds.crs is not None and ds.crs == REFERENCE_CRS,
        "res_ok": bool(np.allclose(ds.res, (config.GRID_RES, config.GRID_RES), atol=1e-6)),
        "offset_m": [round(dx, 3), round(dy, 3)],
        "offset_px": [round(abs(dx) / config.GRID_RES, 4), round(abs(dy) / config.GRID_RES, 4)],
        "max_offset_px": round(max(abs(dx), abs(dy)) / config.GRID_RES, 4),
    }


def assert_reference_grid(ds: rasterio.DatasetReader) -> None:
    c = compare(ds)
    bad = [k for k in ("width_ok", "height_ok", "crs_ok", "res_ok") if not c[k]]
    if bad:
        raise GridError(f"{ds.name}: {', '.join(bad)} failed ({describe(ds)})")
    if c["max_offset_px"] >= 1.0:
        raise GridError(f"{ds.name}: origin offset {c['offset_m']} m is one pixel or more")


def read_on_reference(path: Path, policy: str = "index-aligned", band: int = 1) -> tuple[np.ndarray, float | None]:
    """Read one band on the reference grid.

    ``index-aligned`` returns the array as stored (the reference transform is assumed).
    ``geo-aligned`` resamples the array onto the reference grid with nearest neighbour.
    """
    with rasterio.open(path) as ds:
        assert_reference_grid(ds)
        arr = ds.read(band)
        nodata = ds.nodata
        if policy == "index-aligned" or ds.transform == REFERENCE_TRANSFORM:
            return arr, nodata
        if policy != "geo-aligned":
            raise ValueError(f"unknown alignment policy {policy!r}")
        fill = nodata if nodata is not None else 0
        out = np.full(SHAPE, fill, dtype=arr.dtype)
        reproject(
            arr, out,
            src_transform=ds.transform, src_crs=ds.crs, src_nodata=nodata,
            dst_transform=REFERENCE_TRANSFORM, dst_crs=REFERENCE_CRS, dst_nodata=fill,
            resampling=Resampling.nearest,
        )
        return out, nodata


def to_nan(arr: np.ndarray, nodata: float | None) -> np.ndarray:
    """Return a float32 copy with nodata (and non-finite / float-min sentinels) as NaN."""
    out = arr.astype(np.float32, copy=True)
    if nodata is not None:
        out[out == np.float32(nodata)] = np.nan
    out[~np.isfinite(out)] = np.nan
    out[out < -1e30] = np.nan
    return out
