"""Shared dependencies: the loaded DatasetRegistry or HTTP 503 DATA_NOT_READY (PRD 2.4.4)."""
from __future__ import annotations

from fastapi import Request

from app.core.datasets import DatasetRegistry
from app.core.errors import ApiError


def get_registry(request: Request) -> DatasetRegistry:
    reg = getattr(request.app.state, "registry", None)
    if reg is None:
        reason = getattr(request.app.state, "registry_error", None) or "data belum dimuat"
        raise ApiError(503, "DATA_NOT_READY", "Data hasil pipeline belum tersedia. Jalankan `make pipeline`.",
                       {"reason": reason}, headers={"Retry-After": "60"})
    return reg
