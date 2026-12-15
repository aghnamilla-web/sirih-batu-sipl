"""GET /api/v1/model - model_card.json (rule G-5: metrics are never hard-coded)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Response

from app.api.deps import get_registry
from app.core.datasets import DatasetRegistry

router = APIRouter(tags=["model"])


@router.get("/model", summary="Kartu model: metrik, hiperparameter, arsitektur, ranking SHAP global")
def model(response: Response, reg: DatasetRegistry = Depends(get_registry)) -> dict:
    response.headers["Cache-Control"] = "public, max-age=3600"
    return {**reg.model_card, "data_version": reg.data_version}
