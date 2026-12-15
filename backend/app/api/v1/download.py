"""GET /api/v1/download/{layer_id}.tif - the EPSG:3857 COG of a catalogued raster layer (PRD 4.5 point 10).

Only layers in manifest.json are served, by id: the path always comes from the registry, never from the request.
The model card is downloaded from /api/v1/model.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse

from app.api.deps import get_registry
from app.core.datasets import DatasetRegistry
from app.core.errors import ApiError

router = APIRouter(tags=["download"])


@router.get("/download/{layer_id}.tif", response_class=FileResponse,
            responses={200: {"content": {"image/tiff": {}}}},
            summary="Unduh GeoTIFF COG (EPSG:3857) sebuah layer raster")
def download(layer_id: str, reg: DatasetRegistry = Depends(get_registry)) -> FileResponse:
    layer = reg.rasters.get(layer_id)
    if layer is None:
        raise ApiError(404, "LAYER_NOT_FOUND", f"Layer '{layer_id}' tidak ada di katalog.",
                       {"layers": sorted(reg.rasters)})
    return FileResponse(
        layer.path,
        media_type="image/tiff",
        filename=f"sirih-batu_{layer_id}_{reg.data_version}.tif",
        headers={"Cache-Control": "public, max-age=3600"},
    )
