"""PRD 6.3 latency budget and NF-02, measured over HTTP against a running backend (Phase 9).

    backend/.venv/Scripts/python.exe backend/tools/measure_latency.py [--base http://localhost:8000] [--out docs/qa/latency-server.json]

Cold tiles: every request asks for a tile key the server LRU has not seen (layer x zoom 10-14 inside the city).
LRU hits: the same tiles again, without If-None-Match, so the PNG body is sent. Restart the server before a run,
or the "cold" set may already sit in its LRU. /inspect: random points inside the city bbox.
"""
from __future__ import annotations

import argparse
import json
import random
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
import morecantile

TMS = morecantile.tms.get("WebMercatorQuad")
BBOX = (112.4737, -7.9395, 112.5961, -7.7324)  # Kota Batu, EPSG:4326 (manifest bounds)
RASTERS = ["cnn-kelas", "cnn-indeks", "y-taman", "x-elevasi", "x-slope", "x-landcover", "x-ndvi", "x-pd", "x-rd"]
BUDGET = {"tile_lru_hit_p95_ms": 10, "tile_cache_hit_p95_ms": 50, "tile_cold_p95_ms": 300, "inspect_p95_ms": 250}


def pct(v: list[float], q: float) -> float:
    s = sorted(v)
    return s[min(len(s) - 1, max(0, round(q / 100 * (len(s) - 1))))]


def summary(ms: list[float]) -> dict:
    return {"n": len(ms), "p50": round(pct(ms, 50), 1), "p95": round(pct(ms, 95), 1), "max": round(max(ms), 1),
            "mean": round(statistics.fmean(ms), 1)}


def timed(c: httpx.Client, url: str, **kw) -> tuple[float, httpx.Response]:
    t0 = time.perf_counter()
    r = c.get(url, **kw)
    return (time.perf_counter() - t0) * 1000, r


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default="http://localhost:8000")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parents[2] / "docs" / "qa" / "latency-server.json"))
    ap.add_argument("--tiles", type=int, default=300)
    ap.add_argument("--inspect", type=int, default=300)
    a = ap.parse_args()
    rng = random.Random(2026)

    tiles = [(layer, t.z, t.x, t.y) for z in range(10, 15) for t in TMS.tiles(*BBOX, zooms=[z]) for layer in RASTERS]
    rng.shuffle(tiles)
    tiles = tiles[: a.tiles]

    with httpx.Client(base_url=a.base, timeout=30) as c:
        c.get("/api/v1/health").raise_for_status()
        c.get(f"/api/v1/tiles/{tiles[0][0]}/{tiles[0][1]}/{tiles[0][2]}/{tiles[0][3]}.png")  # warm the process, not the set
        cold, hit, etag = [], [], []
        miss_flags = 0
        for layer, z, x, y in tiles[1:]:
            ms, r = timed(c, f"/api/v1/tiles/{layer}/{z}/{x}/{y}.png")
            r.raise_for_status()
            miss_flags += r.headers.get("x-tile-cache") == "MISS"
            cold.append(ms)
        for layer, z, x, y in tiles[1:]:
            ms, r = timed(c, f"/api/v1/tiles/{layer}/{z}/{x}/{y}.png")
            hit.append(ms)
            ms2, r2 = timed(c, f"/api/v1/tiles/{layer}/{z}/{x}/{y}.png", headers={"If-None-Match": r.headers["etag"]})
            assert r2.status_code == 304
            etag.append(ms2)

        ins = []
        for _ in range(a.inspect):
            lon = rng.uniform(BBOX[0], BBOX[2])
            lat = rng.uniform(BBOX[1], BBOX[3])
            ms, r = timed(c, "/api/v1/inspect", params={"lat": round(lat, 6), "lon": round(lon, 6)})
            assert r.status_code in (200, 404, 422), r.status_code
            ins.append(ms)
            # stay under the NF-07 limit of 30 requests per second per IP
            time.sleep(max(0.0, 0.04 - ms / 1000))

    res = {
        "measured_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "base": a.base,
        "note": "HTTP round trip on the local machine, uvicorn as started by the dev launcher (single client, sequential).",
        "tile_cold": {**summary(cold), "server_reported_miss": miss_flags},
        "tile_lru_hit": summary(hit),
        "tile_etag_304": summary(etag),
        "inspect": summary(ins),
        "budget": BUDGET,
    }
    res["pass"] = {
        "tile_cold_p95": res["tile_cold"]["p95"] <= BUDGET["tile_cold_p95_ms"],
        "tile_lru_hit_p95": res["tile_lru_hit"]["p95"] <= BUDGET["tile_lru_hit_p95_ms"],
        "tile_cache_hit_p95 (NF-02)": res["tile_lru_hit"]["p95"] <= BUDGET["tile_cache_hit_p95_ms"],
        "inspect_p95": res["inspect"]["p95"] <= BUDGET["inspect_p95_ms"],
    }
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(res, indent=2), encoding="utf-8")
    print(json.dumps(res, indent=2))
    return 0 if all(res["pass"].values()) else 1


if __name__ == "__main__":
    raise SystemExit(main())
