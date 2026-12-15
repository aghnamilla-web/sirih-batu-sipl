"""Point-in-polygon lookup of desa/kelurahan and kecamatan (Shapely STRtree, EPSG:4326)."""
from __future__ import annotations

import json
from pathlib import Path

import shapely
from shapely import STRtree
from shapely.geometry import Point, shape
from shapely.prepared import prep


def _load(path: Path) -> list[tuple[object, dict]]:
    data = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for f in data["features"]:
        g = shape(f["geometry"])
        if not g.is_valid:
            g = shapely.make_valid(g)
        out.append((g, f.get("properties") or {}))
    return out


class _Index:
    def __init__(self, items: list[tuple[object, dict]]):
        self.geoms = [g for g, _ in items]
        self.props = [p for _, p in items]
        self.tree = STRtree(self.geoms)

    def first_covering(self, pt: Point) -> dict | None:
        """EC-06: the first polygon (file order) that covers the point."""
        idx = self.tree.query(pt, predicate="covered_by")
        if len(idx) == 0:
            return None
        return self.props[int(min(idx))]


class AdminLookup:
    def __init__(self, vector_dir: Path):
        self._desa = _Index(_load(vector_dir / "admin_desa.geojson"))
        self._kec = _Index(_load(vector_dir / "admin_kecamatan.geojson"))
        kota = _load(vector_dir / "kota_boundary.geojson")
        self.kota_geom = shapely.union_all([g for g, _ in kota])
        self._kota = prep(self.kota_geom)
        self.desa_names = sorted(p.get("NAMOBJ") for p in self._desa.props)

    def in_city(self, lat: float, lon: float) -> bool:
        return bool(self._kota.covers(Point(lon, lat)))

    def lookup(self, lat: float, lon: float) -> dict:
        pt = Point(lon, lat)
        d = self._desa.first_covering(pt)
        k = self._kec.first_covering(pt)
        kec = (k or {}).get("WADMKC") or (d or {}).get("WADMKC")
        return {"desa": (d or {}).get("NAMOBJ"), "kecamatan": kec}
