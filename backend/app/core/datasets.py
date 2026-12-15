"""DatasetRegistry: opens every processed dataset once at startup (PRD 7, Phase 2 step 2).

* Raster COGs (EPSG:3857) stay open as rasterio handles; one lock per handle (GDAL handles are not
  thread-safe and FastAPI runs sync endpoints in a thread pool).
* The SHAP lookup (21 bands), the inspect values (8 bands) and the quality flags are small
  (< 40 MB together) and are read into memory, so /inspect is a pure array lookup.
* The backend reads only data/processed/ (PRD 2.6, layer rule 2).
"""
from __future__ import annotations

import json
import logging
import threading
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import rasterio
from rio_tiler.io import Reader

from app.services.admin_lookup import AdminLookup
from app.services.colormaps import Renderer, build_renderer
from app.services.sampler import GridSpec, Sampler

log = logging.getLogger("sirih_batu.datasets")

LOOKUP_BANDS = 21
INSPECT_BANDS = ["NDVI", "Elevasi", "PD", "Slope", "RD", "landcover_code", "kelas", "taman_eksisting"]
LC_CLOUD = 10


class DataNotReady(RuntimeError):
    pass


@dataclass
class RasterLayer:
    id: str
    entry: dict
    path: Path
    dataset: rasterio.io.DatasetReader
    reader: Reader
    lock: threading.Lock
    renderer: Renderer
    resampling: str


@dataclass
class DatasetRegistry:
    data_dir: Path
    manifest: dict
    shap_config: dict
    model_card: dict
    stats: dict[str, dict]
    rasters: dict[str, RasterLayer]
    lookup: np.ndarray          # (21, H, W) float32, NoData = nodata
    values: np.ndarray          # (8, H, W) float32, NoData = nodata
    quality_flags: np.ndarray   # (H, W) uint8, 255 = no flag data
    tepi_wilayah: np.ndarray    # (H, W) bool, 15x15 window contains a NoData (imputed) cell
    tepi_grid: np.ndarray       # (H, W) bool, window uses reflect padding
    nodata: float
    sampler: Sampler
    admin: AdminLookup
    features: list[dict]
    _closed: bool = field(default=False, repr=False)

    # ------------------------------------------------------------------ properties
    @property
    def data_version(self) -> str:
        return self.manifest["data_version"]

    @property
    def model_version(self) -> str:
        return self.manifest.get("model_version") or self.model_card.get("model_version")

    @property
    def base_value(self) -> float:
        return float(self.shap_config["base_value"])

    @property
    def feature_names(self) -> list[str]:
        return list(self.shap_config["feature_names"])

    # ------------------------------------------------------------------ loading
    @classmethod
    def load(cls, data_dir: Path) -> "DatasetRegistry":
        data_dir = Path(data_dir)
        manifest_path = data_dir / "manifest.json"
        if not manifest_path.is_file():
            raise DataNotReady(f"manifest.json tidak ditemukan di {data_dir}")
        manifest = _read_json(manifest_path)
        shap_info = manifest.get("shap") or {}
        need = {
            "lookup": data_dir / shap_info.get("file", "shap/shap_lookup_32749.tif"),
            "shap_config": data_dir / shap_info.get("config", "shap/shap_config.json"),
            "inspect_values": data_dir / (shap_info.get("inspect_values") or {}).get(
                "file", "shap/inspect_values_32749.tif"),
            "quality_flags": data_dir / shap_info.get("quality_flags", "shap/quality_flags_32749.tif"),
            "model_card": data_dir / "model" / "model_card.json",
        }
        missing = [f"{k} ({p.relative_to(data_dir).as_posix()})" for k, p in need.items() if not p.is_file()]
        if missing:
            raise DataNotReady("berkas hasil pipeline tidak lengkap: " + ", ".join(missing))

        shap_config = _read_json(need["shap_config"])
        grid = GridSpec.from_config(shap_config)
        nodata = float(shap_config.get("nodata", -9999.0))
        shape = (grid.height, grid.width)

        lookup = _read_all(need["lookup"], LOOKUP_BANDS, shape)
        values = _read_all(need["inspect_values"], len(INSPECT_BANDS), shape)
        with rasterio.open(need["quality_flags"]) as ds:
            flags = ds.read(1)
        if flags.shape != shape:
            raise DataNotReady("quality_flags_32749.tif tidak sesuai grid acuan")

        stats = {}
        for name in ("kota", "kecamatan", "desa", "histogram"):
            p = data_dir / "stats" / f"{name}.json"
            if not p.is_file():
                raise DataNotReady(f"stats/{name}.json tidak ditemukan")
            stats[name] = _read_json(p)

        model_card = _read_json(need["model_card"])
        features = model_card.get("features") or []
        if [f["code"] for f in features] != shap_config["feature_names"]:
            raise DataNotReady("urutan fitur model_card.json berbeda dengan shap_config.json (aturan G-9)")

        rasters: dict[str, RasterLayer] = {}
        for entry in manifest["layers"]:
            if entry.get("kind") != "raster":
                continue
            path = data_dir / entry["file"]
            if not path.is_file():
                raise DataNotReady(f"COG {entry['file']} tidak ditemukan")
            ds = rasterio.open(path)
            # Nearest everywhere: 30 m pixel borders stay honest (PRD 2.5); overviews were built
            # with mode (categorical) / average (continuous) by the pipeline.
            rasters[entry["id"]] = RasterLayer(
                id=entry["id"], entry=entry, path=path, dataset=ds, reader=Reader(None, dataset=ds),
                lock=threading.Lock(), renderer=build_renderer(entry), resampling="nearest")

        tepi_wilayah = _window_touches(_imputed_mask(values, nodata), int(shap_config.get("window_size", 15)))
        tepi_grid = _grid_edge(shape, int(shap_config.get("window_size", 15)) // 2)

        reg = cls(data_dir=data_dir, manifest=manifest, shap_config=shap_config, model_card=model_card,
                  stats=stats, rasters=rasters, lookup=lookup, values=values, quality_flags=flags,
                  tepi_wilayah=tepi_wilayah, tepi_grid=tepi_grid, nodata=nodata, sampler=Sampler(grid),
                  admin=AdminLookup(data_dir / "vector"), features=features)
        log.info(json.dumps({"event": "datasets_loaded", "data_version": reg.data_version,
                             "rasters": len(rasters), "data_dir": str(data_dir)}))
        return reg

    def close(self) -> None:
        if self._closed:
            return
        for r in self.rasters.values():
            r.dataset.close()
        self._closed = True


# ---------------------------------------------------------------------- helpers
def _read_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def _read_all(path: Path, count: int, shape: tuple[int, int]) -> np.ndarray:
    with rasterio.open(path) as ds:
        if ds.count != count or (ds.height, ds.width) != shape:
            raise DataNotReady(f"{path.name}: diharapkan {count} band {shape}, ditemukan {ds.count} band "
                               f"{(ds.height, ds.width)}")
        return ds.read().astype(np.float32, copy=False)


def _imputed_mask(values: np.ndarray, nodata: float) -> np.ndarray:
    """Cells that the model input filled with the channel mean: any X NoData, LandCover NoData or cloud."""
    m = np.zeros(values.shape[1:], dtype=bool)
    for b in range(5):
        m |= values[b] == nodata
    lc = values[5]
    m |= (lc == nodata) | (lc == LC_CLOUD)
    return m


def _window_touches(mask: np.ndarray, window: int) -> np.ndarray:
    """True where the window x window neighbourhood (reflect padding) contains a True cell."""
    p = window // 2
    padded = np.pad(mask, p, mode="reflect")
    v = np.lib.stride_tricks.sliding_window_view(padded, (window, window))
    return v.any(axis=(-2, -1))


def _grid_edge(shape: tuple[int, int], pad: int) -> np.ndarray:
    h, w = shape
    r = np.arange(h)[:, None]
    c = np.arange(w)[None, :]
    return (r < pad) | (r >= h - pad) | (c < pad) | (c >= w - pad)
