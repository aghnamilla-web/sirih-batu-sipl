"""01 — Validate that every GeoTIFF in data/raw/ is on the reference grid.

Output: data/processed/reports/alignment_report.json
Gate (exit 1): width != 447, height != 762, CRS != EPSG:32749, resolution != 30 m,
or an origin offset of one pixel (30 m) or more. An offset below one pixel is a warning.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402
import rasterio  # noqa: E402

import config  # noqa: E402
from lib import grid  # noqa: E402
from lib import io as pio  # noqa: E402


def raster_stats(ds: rasterio.DatasetReader) -> dict:
    arr = grid.to_nan(ds.read(1), ds.nodata)
    valid = arr[~np.isnan(arr)]
    out = {"valid_pixels": int(valid.size), "nan_pct": round(float(np.isnan(arr).mean() * 100), 4)}
    if valid.size:
        out.update(min=float(valid.min()), max=float(valid.max()), mean=float(valid.mean()))
    return out


def main() -> int:
    ref_path = config.REFERENCE_RASTER
    report = {
        # no run timestamp: processed files are byte-identical between runs (NF-06); manifest.json keeps the time
        "reference": {"file": ref_path.relative_to(config.RAW).as_posix()},
        "expected": {"width": config.GRID_WIDTH, "height": config.GRID_HEIGHT, "crs": config.GRID_CRS,
                     "res": config.GRID_RES, "origin": list(config.GRID_ORIGIN)},
        "files": [], "warnings": [], "errors": [], "policies": {},
    }
    with rasterio.open(ref_path) as ref:
        report["reference"].update(grid.describe(ref))
        ref_ok = (ref.width, ref.height) == (config.GRID_WIDTH, config.GRID_HEIGHT) and ref.crs == grid.REFERENCE_CRS
        if not ref_ok or ref.transform != grid.REFERENCE_TRANSFORM:
            report["errors"].append(f"reference raster does not match the expected grid: {grid.describe(ref)}")

    for path in sorted(config.RAW.rglob("*.tif")):
        rel = path.relative_to(config.RAW).as_posix()
        with rasterio.open(path) as ds:
            entry = {"file": rel, **grid.describe(ds), **grid.compare(ds), "stats": raster_stats(ds)}
        checks = ("width_ok", "height_ok", "crs_ok", "res_ok")
        failed = [c for c in checks if not entry[c]]
        if failed:
            report["errors"].append(f"{rel}: {', '.join(failed)}")
            entry["status"] = "error"
        elif entry["max_offset_px"] >= 1.0:
            report["errors"].append(f"{rel}: origin offset {entry['offset_m']} m >= 1 pixel")
            entry["status"] = "error"
        elif entry["max_offset_px"] > 0:
            report["warnings"].append(
                f"{rel}: origin offset {entry['offset_m']} m (< 1 pixel) — alignment policy applied")
            entry["status"] = "warning"
        else:
            entry["status"] = "ok"
        report["files"].append(entry)

    lc = next((f for f in report["files"] if f["file"].endswith("LandCover_447x762.tif")), None)
    if lc is not None:
        dx, dy = (abs(v) for v in lc["offset_m"])
        report["policies"]["landcover"] = {
            "file": lc["file"],
            "policy": config.LANDCOVER_POLICY,
            "offset_m": {"x": round(dx, 1), "y": round(dy, 1)},
            "offset_m_exact": lc["offset_m"],
            "offset_px": lc["offset_px"],
            "prd_offset_m": {"x": config.LANDCOVER_OFFSETS_PRD_M[0], "y": config.LANDCOVER_OFFSETS_PRD_M[1]},
            "geo_aligned_equivalent_shift_px": {"rows": 1, "cols": 1},
            "decision": (
                "geo-aligned: nearest resample onto the reference grid (equivalent to a +1 row, +1 col shift). "
                "PRD A1/R-01 assumed index-aligned; the training tensors in shap_input_tensors.npz match the "
                "geo-aligned grid 100 % and the study mask equals the CNN_Indeks valid mask (decision 2026-12-15)."
            ) if config.LANDCOVER_POLICY == "geo-aligned" else
            "index-aligned: the reference transform is used for this file without resampling (PRD A1).",
        }
        if (round(dx, 1), round(dy, 1)) != config.LANDCOVER_OFFSETS_PRD_M:
            report["warnings"].append(f"LandCover offset {dx:.1f}/{dy:.1f} m differs from PRD values")

    report["status"] = "fail" if report["errors"] else ("warning" if report["warnings"] else "ok")
    out = config.REPORTS_DIR / "alignment_report.json"
    pio.write_json(out, report)

    print(f"[01] {len(report['files'])} GeoTIFF checked -> {out.relative_to(config.ROOT).as_posix()}")
    for w in report["warnings"]:
        print(f"  WARNING {w}")
    for e in report["errors"]:
        print(f"  ERROR   {e}")
    print(f"[01] gate: {'FAIL' if report['errors'] else 'PASS'}")
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
