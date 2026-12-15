"""File writers with SHA-256 hashes, and COG helpers."""
from __future__ import annotations

import hashlib
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from rasterio.io import MemoryFile
from rio_cogeo.cogeo import cog_translate, cog_validate
from rio_cogeo.profiles import cog_profiles

import config


def slugify(text: str) -> str:
    """'Oro-oro Ombo' -> 'oro-oro-ombo' (stable ids for admin units)."""
    import re
    import unicodedata

    t = unicodedata.normalize("NFKD", str(text)).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _clean(obj):
    """Make an object JSON-safe: numpy scalars -> Python, NaN/inf -> None."""
    if isinstance(obj, dict):
        return {str(k): _clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [_clean(v) for v in obj]
    if isinstance(obj, np.ndarray):
        return _clean(obj.tolist())
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        v = float(obj)
        return None if not math.isfinite(v) else v
    if isinstance(obj, np.bool_):
        return bool(obj)
    return obj


def write_json(path: Path, obj, compact: bool = False) -> str:
    """Write UTF-8 JSON and return its SHA-256."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(_clean(obj), ensure_ascii=False, indent=None if compact else 2,
                      separators=(",", ":") if compact else None)
    path.write_text(text + ("" if compact else "\n"), encoding="utf-8")
    return sha256_file(path)


def read_json(path: Path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def write_cog(path: Path, data: np.ndarray, transform, crs, nodata, *, predictor: int,
              overview_resampling: str, band_descriptions: list[str] | None = None,
              overview_level: int | None = config.COG_OVERVIEW_LEVELS, interleave: str = "pixel") -> None:
    """Write ``data`` (bands, rows, cols) or (rows, cols) as a Cloud Optimized GeoTIFF."""
    if data.ndim == 2:
        data = data[np.newaxis]
    count, height, width = data.shape
    path.parent.mkdir(parents=True, exist_ok=True)
    src_profile = {
        "driver": "GTiff", "width": width, "height": height, "count": count, "dtype": data.dtype.name,
        "crs": crs, "transform": transform, "nodata": nodata,
    }
    dst_profile = cog_profiles.get("deflate")
    dst_profile.update(
        blockxsize=config.COG_BLOCKSIZE, blockysize=config.COG_BLOCKSIZE,
        predictor=predictor, interleave=interleave,
    )
    with MemoryFile() as mem:
        with mem.open(**src_profile) as tmp:
            tmp.write(data)
            if band_descriptions:
                for i, d in enumerate(band_descriptions, start=1):
                    tmp.set_band_description(i, d)
        with mem.open() as src:
            cog_translate(
                src, str(path), dst_profile,
                overview_level=overview_level, overview_resampling=overview_resampling,
                in_memory=True, quiet=True, use_cog_driver=False,
            )


def validate_cog(path: Path) -> dict:
    """Same check as ``rio cogeo validate``."""
    valid, errors, warnings = cog_validate(str(path), quiet=True)
    with rasterio.open(path) as ds:
        overviews = ds.overviews(1)
        blocks = ds.block_shapes[0]
    return {"valid": bool(valid), "errors": errors, "warnings": warnings,
            "overviews": overviews, "block_shape": list(blocks)}
