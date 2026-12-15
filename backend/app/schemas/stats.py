"""Schemas for /health, /layers, /stats. The body of zonal statistics follows the pipeline JSON."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict

StatsLevel = Literal["kota", "kecamatan", "desa"]


class HealthResponse(BaseModel):
    status: Literal["ok", "DATA_NOT_READY"]
    data_version: str | None
    model_version: str | None
    reason: str | None = None


class StatsResponse(BaseModel):
    model_config = ConfigDict(extra="allow")

    level: StatsLevel
    id: str | None
    data_version: str
    data: Any
    histogram: dict | None = None
