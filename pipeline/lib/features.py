"""Rebuild the 10-channel model input exactly as CNN_Taman.ipynb cells 3 and 7.

Channel order = shap_metadata.json feature_names (rule G-9).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

import config
from lib import grid


@dataclass
class FeatureData:
    raw: dict[str, np.ndarray]           # continuous rasters, original scale, NaN = nodata
    landcover: np.ndarray                # float32 ESRI codes on the reference grid, NaN = nodata or cloud
    landcover_codes: np.ndarray          # uint8 ESRI codes on the reference grid, 0 = nodata (cloud kept)
    study_mask: np.ndarray               # bool, all channels valid (notebook cell 5)
    imputed: np.ndarray                  # bool, any channel NaN at this pixel (value imputed by mean)
    fill_values: dict[str, float]        # nanmean used to fill each continuous raster
    notes: dict = field(default_factory=dict)


def horn_rise(elev: np.ndarray, res: float = config.GRID_RES) -> np.ndarray:
    """tan(slope) with Horn's 3x3 method (the method used by GDAL/QGIS/ArcGIS)."""
    z = np.pad(elev.astype(np.float64), 1, mode="edge")
    a, b, c = z[:-2, :-2], z[:-2, 1:-1], z[:-2, 2:]
    d, f = z[1:-1, :-2], z[1:-1, 2:]
    g, h, i = z[2:, :-2], z[2:, 1:-1], z[2:, 2:]
    dzdx = ((c + 2 * f + i) - (a + 2 * d + g)) / (8 * res)
    dzdy = ((g + 2 * h + i) - (a + 2 * b + c)) / (8 * res)
    return np.hypot(dzdx, dzdy)


def slope_to_degrees(slope_raw: np.ndarray, elev: np.ndarray) -> tuple[np.ndarray, dict]:
    """Convert the delivered Slope.tif (tan(slope) / k) to degrees.

    k is fitted against the Horn gradient of the DEM. The fit is a hard check: the relation
    must be linear (correlation > 0.9999) and k must be close to the expected value.
    """
    rise = horn_rise(elev)
    ok = np.isfinite(rise) & np.isfinite(slope_raw) & (slope_raw > 1e-3)
    ratio = rise[ok] / slope_raw[ok]
    k = float(np.median(ratio))
    corr = float(np.corrcoef(rise[ok], slope_raw[ok])[0, 1])
    info = {
        "transform": "deg = degrees(arctan(k * value))",
        "k": round(k, 7),
        "k_p01_p99": [round(float(v), 6) for v in np.percentile(ratio, [1, 99])],
        "correlation_with_dem_gradient": round(corr, 9),
        "raw_range": [float(np.nanmin(slope_raw)), float(np.nanmax(slope_raw))],
    }
    if corr < 0.9999 or abs(k - config.SLOPE_K_EXPECTED) > config.SLOPE_K_TOLERANCE:
        raise ValueError(f"Slope.tif is not tan-scaled as expected: {info}")
    deg = np.degrees(np.arctan(slope_raw.astype(np.float64) * k)).astype(np.float32)
    info["degree_range"] = [float(np.nanmin(deg)), float(np.nanmax(deg))]
    return deg, info


def read_raw_feature(spec_source: str) -> np.ndarray:
    arr, nodata = grid.read_on_reference(config.RAW / spec_source)
    return grid.to_nan(arr, nodata)


def load_features() -> FeatureData:
    raw: dict[str, np.ndarray] = {}
    for f in config.FEATURES[: config.N_CONTINUOUS]:
        raw[f["code"]] = read_raw_feature(f["source"])
    notes = {}
    if config.SLOPE_TRANSFORM == "tan-scaled-to-degrees":
        raw["Slope"], notes["slope"] = slope_to_degrees(raw["Slope"], raw["Elevasi"])

    lc_codes, lc_nodata = grid.read_on_reference(config.RAW / "x" / "LandCover_447x762.tif", config.LANDCOVER_POLICY)
    lc = grid.to_nan(lc_codes, lc_nodata)
    lc[lc == config.LC_CLOUD] = np.nan  # notebook cell 3: clouds are ignored
    notes["landcover_policy"] = config.LANDCOVER_POLICY

    study = ~np.isnan(lc)
    imputed = np.isnan(lc).copy()
    for a in raw.values():
        study &= ~np.isnan(a)
        imputed |= np.isnan(a)
    fills = {k: float(np.nanmean(v)) for k, v in raw.items()}
    codes = np.where(lc_codes == (lc_nodata if lc_nodata is not None else 0), 0, lc_codes).astype(np.uint8)
    return FeatureData(raw=raw, landcover=lc, landcover_codes=codes, study_mask=study,
                       imputed=imputed, fill_values=fills, notes=notes)


def build_stack(fd: FeatureData) -> np.ndarray:
    """(H, W, 10) float32 in ORIGINAL scale, NaN filled with the raster mean (cell 7)."""
    layers = []
    for code in config.FEATURE_NAMES[: config.N_CONTINUOUS]:
        a = fd.raw[code].copy()
        a[np.isnan(a)] = fd.fill_values[code]
        layers.append(a.astype(np.float32))
    for lc_code in config.LC_CLASSES:
        layers.append(np.where(fd.landcover == lc_code, 1.0, 0.0).astype(np.float32))
    return np.stack(layers, axis=-1)


def normalize(stack: np.ndarray, mean: np.ndarray, scale: np.ndarray) -> np.ndarray:
    out = stack.copy()
    n = config.N_CONTINUOUS
    out[..., :n] = ((stack[..., :n] - mean.astype(np.float32)) / scale.astype(np.float32)).astype(np.float32)
    return out


def pad(stack: np.ndarray) -> np.ndarray:
    p = config.PAD
    return np.pad(stack, ((p, p), (p, p), (0, 0)), mode="reflect")


def windows(padded: np.ndarray) -> np.ndarray:
    """Zero-copy view: windows(padded)[r, c] is the (15, 15, C) patch centred on (r, c)."""
    w = config.WINDOW
    v = np.lib.stride_tricks.sliding_window_view(padded, (w, w), axis=(0, 1))  # (H, W, C, w, w)
    return v


def patches(win_view: np.ndarray, rows: np.ndarray, cols: np.ndarray) -> np.ndarray:
    """Gather (n, 15, 15, C) float32 patches for the given pixel indices."""
    return np.ascontiguousarray(win_view[rows, cols].transpose(0, 2, 3, 1), dtype=np.float32)


def window_touches(mask: np.ndarray) -> np.ndarray:
    """True where the 15x15 window (with reflect padding) contains a True cell of ``mask``."""
    from scipy.ndimage import maximum_filter

    p = config.PAD
    padded = np.pad(mask, p, mode="reflect").astype(np.uint8)
    return maximum_filter(padded, size=config.WINDOW)[p:-p, p:-p].astype(bool)


def grid_edge_mask() -> np.ndarray:
    """True where the window uses reflect padding (<= 7 px from the grid edge)."""
    h, w = grid.SHAPE
    r = np.arange(h)[:, None]
    c = np.arange(w)[None, :]
    p = config.PAD
    return (r < p) | (r >= h - p) | (c < p) | (c >= w - p)
