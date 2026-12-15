"""GET /api/v1/layers - layer catalog from manifest.json (+ legend derived from the render block)."""
from __future__ import annotations

import copy

from fastapi import APIRouter, Depends, Response

from app.api.deps import get_registry
from app.core.datasets import DatasetRegistry
from app.schemas.layers import LayerCatalog
from app.services.colormaps import legend

router = APIRouter(tags=["layers"])


@router.get("/layers", response_model=LayerCatalog, summary="Katalog layer (urutan, opasitas, legenda, URL tile)")
def layers(response: Response, reg: DatasetRegistry = Depends(get_registry)) -> dict:
    out = []
    for entry in reg.manifest["layers"]:
        e = copy.deepcopy(entry)
        if e.get("kind") == "raster":
            e["legend"] = legend(e)
        out.append(e)
    out.sort(key=lambda e: -e["z_order"])
    response.headers["Cache-Control"] = "public, max-age=3600"
    return {"data_version": reg.data_version, "model_version": reg.model_version, "layers": out}
