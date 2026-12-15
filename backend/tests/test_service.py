"""DATA_NOT_READY, CORS, GET-only, rate limit (NF-07), JSON log (NF-08), no TensorFlow (G-4)."""
from __future__ import annotations

import importlib.metadata as md
import json
import logging
from pathlib import Path

from app.core.middleware import SlidingWindowLimiter
from conftest import ORIGIN, make_client

APP_DIR = Path(__file__).resolve().parents[1] / "app"


def test_data_not_ready_503(empty_client):
    for url in ("/api/v1/health", "/api/v1/layers", "/api/v1/model", "/api/v1/stats",
                "/api/v1/inspect?lat=-7.87&lon=112.52", "/api/v1/tiles/cnn-kelas/12/1/1.png"):
        res = empty_client.get(url)
        assert res.status_code == 503, url
        assert res.json()["code"] == "DATA_NOT_READY", url


def test_cors_restricted_to_frontend_origin(empty_client):
    ok = empty_client.get("/api/v1/health", headers={"Origin": ORIGIN})
    assert ok.headers.get("access-control-allow-origin") == ORIGIN
    bad = empty_client.get("/api/v1/health", headers={"Origin": "http://evil.example"})
    assert "access-control-allow-origin" not in bad.headers


def test_get_only(empty_client):
    assert empty_client.post("/api/v1/inspect").status_code == 405
    pre = empty_client.options("/api/v1/health", headers={"Origin": ORIGIN, "Access-Control-Request-Method": "POST"})
    assert pre.status_code == 400


def test_rate_limit_30_per_second(empty_client):
    codes = [empty_client.get("/api/v1/inspect?lat=-7.87&lon=112.52").status_code for _ in range(35)]
    assert codes[:30] == [503] * 30  # limiter runs before the data check
    assert set(codes[30:]) == {429}
    res = empty_client.get("/api/v1/inspect?lat=-7.87&lon=112.52")
    assert res.json()["code"] == "RATE_LIMITED" and int(res.headers["retry-after"]) >= 1
    assert empty_client.get("/api/v1/health").status_code == 503  # other endpoints are not limited


def test_limiter_window():
    lim = SlidingWindowLimiter(2, window=1.0)
    assert lim.allow("a", 0.0)[0] and lim.allow("a", 0.1)[0]
    assert not lim.allow("a", 0.5)[0]
    assert lim.allow("b", 0.5)[0]  # per IP
    assert lim.allow("a", 1.01)[0]  # first hit left the window


def test_json_access_log(tmp_path, caplog):
    root = logging.getLogger("sirih_batu")
    with caplog.at_level(logging.INFO, logger="sirih_batu.access"):
        root.propagate = True  # let caplog see the records
        try:
            with make_client(tmp_path, access_log_override=True) as c:
                c.get("/api/v1/health")
        finally:
            root.propagate = False
    rec = [json.loads(r.getMessage()) for r in caplog.records if r.name == "sirih_batu.access"]
    assert rec and rec[-1]["endpoint"] == "/api/v1/health" and rec[-1]["status"] == 503
    assert isinstance(rec[-1]["latency_ms"], float)


def test_no_tensorflow_g4():
    dists = {(d.metadata["Name"] or "").lower() for d in md.distributions()}
    assert not {n for n in dists if n.startswith("tensorflow") or n in {"keras", "tf-keras", "shap"}}
    for p in APP_DIR.rglob("*.py"):
        text = p.read_text(encoding="utf-8")
        assert "import tensorflow" not in text and "from tensorflow" not in text, p
