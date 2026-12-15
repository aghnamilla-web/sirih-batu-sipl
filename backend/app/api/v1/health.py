"""GET /api/v1/health - status and data version (NF-08)."""
from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

router = APIRouter(tags=["health"])


@router.get("/health", summary="Status layanan dan versi data")
def health(request: Request) -> JSONResponse:
    reg = getattr(request.app.state, "registry", None)
    headers = {"Cache-Control": "no-store"}
    if reg is None:
        body = {"status": "DATA_NOT_READY", "code": "DATA_NOT_READY", "data_version": None, "model_version": None,
                "reason": getattr(request.app.state, "registry_error", None)}
        return JSONResponse(body, status_code=503, headers=headers)
    return JSONResponse({"status": "ok", "data_version": reg.data_version, "model_version": reg.model_version},
                        headers=headers)
