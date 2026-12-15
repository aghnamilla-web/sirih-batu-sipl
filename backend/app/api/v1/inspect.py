"""GET /api/v1/inspect - pixel inspection from the precomputed SHAP lookup."""
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.api.deps import get_registry
from app.core.datasets import DatasetRegistry
from app.schemas.inspect import InspectQuery, InspectResponse
from app.services.inspector import inspect_point

router = APIRouter(tags=["inspect"])


@router.get("/inspect", response_model=InspectResponse, response_model_exclude_none=False,
            summary="Inspeksi piksel: indeks, kelas, kontribusi SHAP dan nilai variabel")
def inspect(q: Annotated[InspectQuery, Query()], response: Response,
            reg: DatasetRegistry = Depends(get_registry)) -> InspectResponse:
    result = inspect_point(reg, q.lat, q.lon)
    response.headers["Cache-Control"] = "public, max-age=3600"
    return result
