"""GET /api/v1/tiles/{layer_id}/{z}/{x}/{y}.png - coloured XYZ tiles from the EPSG:3857 COGs."""
from __future__ import annotations

from typing import Literal

from fastapi import APIRouter, Depends, Path, Query, Request, Response

from app.api.deps import get_registry
from app.core.datasets import DatasetRegistry
from app.core.errors import ApiError
from app.services.tiles import render_tile

router = APIRouter(tags=["tiles"])

TILE_CACHE_CONTROL = "public, max-age=86400, immutable"


@router.get("/tiles/{layer_id}/{z}/{x}/{y}.png", response_class=Response,
            responses={200: {"content": {"image/png": {}}}},
            summary="Tile PNG 256 px RGBA dengan colormap dari manifest")
def tile(request: Request, layer_id: str, z: int = Path(ge=0, le=22), x: int = Path(ge=0), y: int = Path(ge=0),
         theme: Literal["light", "dark"] = Query("light", description="Varian warna untuk basemap gelap"),
         highlight: int | None = Query(None, ge=0, le=255,
                                       description="Layer kategorikal: kelas ini tetap penuh, kelas lain 20 % (LG-05)"),
         reg: DatasetRegistry = Depends(get_registry)) -> Response:
    layer = reg.rasters.get(layer_id)
    if layer is None:
        raise ApiError(404, "LAYER_NOT_FOUND", f"Layer '{layer_id}' tidak ada di katalog.",
                       {"layers": sorted(reg.rasters)})
    n = 1 << z
    if x >= n or y >= n:
        raise ApiError(422, "INVALID_TILE", f"Tile {z}/{x}/{y} tidak valid.")

    hl = "" if highlight is None else f"-h{highlight}"
    etag = f'"{reg.data_version}-{layer_id}-{theme}{hl}-{z}-{x}-{y}"'
    headers = {"Cache-Control": TILE_CACHE_CONTROL, "ETag": etag}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)

    cache = request.app.state.tile_cache
    key = (reg.data_version, layer_id, theme, highlight, z, x, y)
    png = cache.get(key)
    if png is None:
        png = render_tile(layer, z, x, y, theme, highlight)
        cache.put(key, png)
        headers["X-Tile-Cache"] = "MISS"
    else:
        headers["X-Tile-Cache"] = "HIT"
    return Response(content=png, media_type="image/png", headers=headers)
