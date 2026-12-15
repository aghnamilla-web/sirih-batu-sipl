"""GET /health, /layers, /stats, /model (PRD 2.4.4; DB-01 backend part; rule G-5)."""
from __future__ import annotations

import json

import pytest


def test_health(client, registry):
    res = client.get("/api/v1/health")
    assert res.status_code == 200
    assert res.headers["cache-control"] == "no-store"
    assert res.json() == {"status": "ok", "data_version": registry.data_version,
                          "model_version": registry.model_version}


def test_layers_catalog(client, registry):
    res = client.get("/api/v1/layers")
    assert res.status_code == 200 and res.headers["cache-control"] == "public, max-age=3600"
    body = res.json()
    ids = [l["id"] for l in body["layers"]]
    assert ids == [l["id"] for l in registry.manifest["layers"]]  # z_order descending = PRD 5.1 order
    assert len(ids) == 11
    for l in body["layers"]:
        if l["kind"] == "raster":
            assert l["tile_url"] == f"/api/v1/tiles/{l['id']}/{{z}}/{{x}}/{{y}}.png"
            assert l["legend"]


def test_model_card_unchanged(client, registry):
    res = client.get("/api/v1/model")
    assert res.status_code == 200
    body = res.json()
    card = json.loads((registry.data_dir / "model" / "model_card.json").read_text(encoding="utf-8"))
    body.pop("data_version")
    assert body == card
    assert body["metrics"]["test"]["auc"] == card["metrics"]["test"]["auc"]


def test_stats_kota_db01(client):
    """DB-01: sum of the class areas equals the valid area (difference <= 0.01 ha)."""
    body = client.get("/api/v1/stats", params={"level": "kota"}).json()
    d = body["data"]
    total = sum(v["luas_ha"] for v in d["kelas"].values())
    assert abs(total - d["luas_valid_ha"]) <= 0.01
    assert len(d["kpi"]) == 4
    h = body["histogram"]
    assert sum(h["counts"]) == d["piksel_valid"] and len(h["bins"]) == len(h["counts"]) + 1


@pytest.mark.parametrize("level,n", [("kecamatan", 3), ("desa", 24)])
def test_stats_levels(client, level, n):
    body = client.get("/api/v1/stats", params={"level": level}).json()
    items = body["data"]["items"]
    assert len(items) == n
    one = client.get("/api/v1/stats", params={"level": level, "id": items[0]["id"]}).json()
    assert one["data"]["id"] == items[0]["id"] and one["histogram"]["counts"]


def test_stats_unknown_unit_and_level(client):
    res = client.get("/api/v1/stats", params={"level": "desa", "id": "xyz"})
    assert res.status_code == 404 and res.json()["code"] == "UNIT_NOT_FOUND"
    res = client.get("/api/v1/stats", params={"level": "provinsi"})
    assert res.status_code == 422 and res.json()["code"] == "INVALID_PARAMETER"


def test_openapi_docs(client):
    assert client.get("/docs").status_code == 200
    paths = client.get("/openapi.json").json()["paths"]
    for p in ("/api/v1/health", "/api/v1/layers", "/api/v1/tiles/{layer_id}/{z}/{x}/{y}.png", "/api/v1/inspect",
              "/api/v1/stats", "/api/v1/model"):
        assert p in paths
