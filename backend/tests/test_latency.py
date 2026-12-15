"""IN-02 (backend part): p95 latency of /inspect <= 250 ms for 500 requests on the local machine."""
from __future__ import annotations

import time

import numpy as np

from conftest import pixel_center_lonlat

N_REQUESTS = 500
P95_LIMIT_MS = 250.0


def test_in02_inspect_p95(client, registry, raw_indeks):
    _, valid = raw_indeks
    rows, cols = np.nonzero(valid)
    rng = np.random.default_rng(2026)
    pick = rng.choice(len(rows), N_REQUESTS, replace=False)
    pts = [pixel_center_lonlat(registry, int(rows[i]), int(cols[i])) for i in pick]
    client.get("/api/v1/inspect", params={"lat": pts[0][1], "lon": pts[0][0]})  # warm-up
    ms = []
    for lon, lat in pts:
        t0 = time.perf_counter()
        res = client.get("/api/v1/inspect", params={"lat": lat, "lon": lon})
        ms.append((time.perf_counter() - t0) * 1000)
        assert res.status_code == 200
    p50, p95, p99 = np.percentile(ms, [50, 95, 99])
    print(f"IN-02 /inspect n={N_REQUESTS}: p50={p50:.1f} ms p95={p95:.1f} ms p99={p99:.1f} ms max={max(ms):.1f} ms")
    assert p95 <= P95_LIMIT_MS
