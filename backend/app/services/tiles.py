"""XYZ tile rendering with rio-tiler + an in-memory LRU cache (PRD 2.5, NF-02).

Tiles are 256 px 8-bit paletted PNGs with a tRNS chunk: RGBA for the browser, small on the wire.
"""
from __future__ import annotations

import threading
import warnings
from collections import OrderedDict

import numpy as np
from rasterio.errors import NotGeoreferencedWarning
from rasterio.io import MemoryFile
from rio_tiler.errors import TileOutsideBounds

from app.core.datasets import RasterLayer
from app.services.colormaps import TRANSPARENT, Palette

TILE_SIZE = 256

warnings.filterwarnings("ignore", category=NotGeoreferencedWarning)
warnings.filterwarnings("ignore", message=".*below the dataset minzoom.*")
warnings.filterwarnings("ignore", message=".*is above the dataset maxzoom.*")


def encode_png(idx: np.ndarray, palette: Palette) -> bytes:
    h, w = idx.shape
    with MemoryFile() as mem:
        with mem.open(driver="PNG", width=w, height=h, count=1, dtype="uint8", ZLEVEL=6) as dst:
            dst.write(idx, 1)
            dst.write_colormap(1, palette)
        return mem.read()


EMPTY_TILE = encode_png(np.zeros((TILE_SIZE, TILE_SIZE), dtype=np.uint8), {0: TRANSPARENT})


class TileCache:
    def __init__(self, maxsize: int):
        self.maxsize = maxsize
        self._data: OrderedDict[tuple, bytes] = OrderedDict()
        self._lock = threading.Lock()
        self.hits = 0
        self.misses = 0

    def get(self, key: tuple) -> bytes | None:
        with self._lock:
            v = self._data.get(key)
            if v is None:
                self.misses += 1
                return None
            self._data.move_to_end(key)
            self.hits += 1
            return v

    def put(self, key: tuple, value: bytes) -> None:
        if self.maxsize <= 0:
            return
        with self._lock:
            self._data[key] = value
            self._data.move_to_end(key)
            while len(self._data) > self.maxsize:
                self._data.popitem(last=False)

    def __len__(self) -> int:
        return len(self._data)


DIM_ALPHA = 51  # 20 % (PRD LG-05: the other classes dim to 20 % while one legend class is pointed at)


def highlight_palette(layer: RasterLayer, palette: Palette, highlight: int | None) -> Palette:
    """For a categorical layer, keep class `highlight` opaque and dim the others to 20 %."""
    spec = (layer.entry.get("render") or {})
    if highlight is None or spec.get("type") != "categorical":
        return palette
    keep = {i for i, c in enumerate(spec["classes"], start=1) if int(c["value"]) == highlight}
    return {i: (rgba if i == 0 or i in keep else (*rgba[:3], DIM_ALPHA)) for i, rgba in palette.items()}


def render_tile(layer: RasterLayer, z: int, x: int, y: int, theme: str, highlight: int | None = None) -> bytes:
    """Render one tile. Tiles outside the data extent are transparent (PRD 7, Phase 2 step 7)."""
    src = layer.reader
    with layer.lock:
        if not src.tile_exists(x, y, z):
            return EMPTY_TILE
        try:
            img = src.tile(x, y, z, tilesize=TILE_SIZE, indexes=1,
                           resampling_method=layer.resampling, reproject_method=layer.resampling)
        except TileOutsideBounds:
            return EMPTY_TILE
    idx, palette = layer.renderer(img.array[0], theme)
    if not idx.any():
        return EMPTY_TILE
    return encode_png(idx, highlight_palette(layer, palette, highlight))
