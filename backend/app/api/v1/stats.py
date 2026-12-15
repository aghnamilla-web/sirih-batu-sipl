"""GET /api/v1/stats?level=kota|kecamatan|desa&id= - zonal statistics from data/processed/stats."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from app.api.deps import get_registry
from app.core.datasets import DatasetRegistry
from app.core.errors import ApiError
from app.schemas.stats import StatsLevel, StatsResponse

router = APIRouter(tags=["stats"])


def _histogram(hist: dict, level: str, unit_id: str | None) -> dict | None:
    counts = hist.get("kota") if level == "kota" else (hist.get(level) or {}).get(unit_id or "")
    if counts is None:
        return None
    return {"bins": hist["bins"], "ambang_kelas": hist.get("ambang_kelas"), "counts": counts}


@router.get("/stats", response_model=StatsResponse, summary="Statistik zonal kota, kecamatan atau desa")
def stats(response: Response, level: StatsLevel = Query("kota"),
          id: str | None = Query(None, max_length=80, description="id unit (slug), contoh 'sisir'"),
          reg: DatasetRegistry = Depends(get_registry)) -> dict:
    response.headers["Cache-Control"] = "public, max-age=3600"
    hist = reg.stats["histogram"]
    if level == "kota":
        if id not in (None, "", reg.stats["kota"].get("id")):
            raise ApiError(404, "UNIT_NOT_FOUND", f"Unit kota '{id}' tidak ditemukan.")
        return {"level": "kota", "id": reg.stats["kota"].get("id"), "data_version": reg.data_version,
                "data": reg.stats["kota"], "histogram": _histogram(hist, "kota", None)}

    doc = reg.stats[level]
    if not id:
        meta = {k: v for k, v in doc.items() if k != "items"}
        return {"level": level, "id": None, "data_version": reg.data_version,
                "data": {**meta, "items": doc["items"]}, "histogram": None}
    item = next((it for it in doc["items"] if it["id"] == id), None)
    if item is None:
        raise ApiError(404, "UNIT_NOT_FOUND", f"{level.capitalize()} '{id}' tidak ditemukan.",
                       {"ids": [it["id"] for it in doc["items"]]})
    return {"level": level, "id": id, "data_version": reg.data_version, "data": item,
            "histogram": _histogram(hist, level, id)}
