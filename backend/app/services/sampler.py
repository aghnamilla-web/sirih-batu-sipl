"""EPSG:4326 -> EPSG:32749 transform and pixel indexing on the original model grid (PRD 2.4.2)."""
from __future__ import annotations

import math
from dataclasses import dataclass

from pyproj import Transformer


@dataclass(frozen=True)
class GridSpec:
    crs: str
    width: int
    height: int
    res: float
    origin_x: float  # upper-left corner x
    origin_y: float  # upper-left corner y

    @classmethod
    def from_config(cls, cfg: dict) -> "GridSpec":
        g = cfg["grid"]
        return cls(crs=cfg.get("crs", "EPSG:32749"), width=int(g["width"]), height=int(g["height"]),
                   res=float(g["res"]), origin_x=float(g["origin"][0]), origin_y=float(g["origin"][1]))


@dataclass(frozen=True)
class PixelLocation:
    utm_x: float
    utm_y: float
    row: int
    col: int
    inside_grid: bool


class Sampler:
    def __init__(self, grid: GridSpec):
        self.grid = grid
        # always_xy=True: input order is (lon, lat), output order is (x, y).
        self._to_utm = Transformer.from_crs("EPSG:4326", grid.crs, always_xy=True)

    def index(self, x: float, y: float) -> PixelLocation:
        """Pixel = floor of the grid index (EC-06: deterministic on pixel borders)."""
        g = self.grid
        if not (math.isfinite(x) and math.isfinite(y)):
            return PixelLocation(utm_x=float(x), utm_y=float(y), row=-1, col=-1, inside_grid=False)
        col = math.floor((x - g.origin_x) / g.res)
        row = math.floor((g.origin_y - y) / g.res)
        inside = 0 <= row < g.height and 0 <= col < g.width
        return PixelLocation(utm_x=float(x), utm_y=float(y), row=int(row), col=int(col), inside_grid=inside)

    def locate(self, lat: float, lon: float) -> PixelLocation:
        x, y = self._to_utm.transform(lon, lat)
        return self.index(x, y)
