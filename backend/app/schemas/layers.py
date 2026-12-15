"""Layer catalog schema (GET /api/v1/layers). Entries come from manifest.json."""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict


class LayerEntry(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str
    title: str
    kind: str
    opacity: float
    visible: bool
    z_order: int
    legend: list[dict] | None = None
    tile_url: str | None = None


class LayerCatalog(BaseModel):
    data_version: str
    model_version: str | None
    layers: list[LayerEntry]
