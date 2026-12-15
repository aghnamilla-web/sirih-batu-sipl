"""Shared fixtures.

Data tests run against the real pipeline output (DATA_DIR, default data/processed). The reference
values for IN-03 come from the source GeoTIFFs in data/raw (read by the tests only, never by the app).
"""
from __future__ import annotations

import os
from pathlib import Path

import numpy as np
import pytest
import rasterio
from fastapi.testclient import TestClient

from app.core.config import REPO_ROOT, Settings
from app.main import create_app

RAW = REPO_ROOT / "data" / "raw"
DATA_DIR = Path(os.environ.get("DATA_DIR") or REPO_ROOT / "data" / "processed")
if not DATA_DIR.is_absolute():
    DATA_DIR = (REPO_ROOT / DATA_DIR).resolve()
ORIGIN = "http://localhost:5173"


def make_client(data_dir: Path, access_log_override: bool = False, **kw) -> TestClient:
    settings = Settings(data_dir=data_dir, cors_origins=ORIGIN, access_log=access_log_override, **kw)
    return TestClient(create_app(settings))


@pytest.fixture(scope="session")
def client():
    if not (DATA_DIR / "manifest.json").is_file():
        pytest.skip(f"pipeline output not ready in {DATA_DIR} (run `make pipeline`)")
    with make_client(DATA_DIR, inspect_rate_limit=0) as c:
        if c.app.state.registry is None:
            pytest.fail(f"DATA_NOT_READY: {c.app.state.registry_error}")
        yield c


@pytest.fixture(scope="session")
def registry(client):
    return client.app.state.registry


@pytest.fixture()
def empty_client(tmp_path):
    with make_client(tmp_path, inspect_rate_limit=30) as c:
        yield c


def read_raw(rel: str) -> tuple[np.ndarray, float | None]:
    with rasterio.open(RAW / rel) as ds:
        return ds.read(1), ds.nodata


@pytest.fixture(scope="session")
def raw_indeks():
    a, nd = read_raw("model_output/CNN_Indeks_Kesesuaian_Taman.tif")
    a = a.astype(np.float64)
    valid = np.isfinite(a) & (a != nd) & (a > -1e30)
    return a, valid


@pytest.fixture(scope="session")
def raw_kelas():
    return read_raw("model_output/CNN_Kelas_Kesesuaian_Taman.tif")[0]


def pixel_center_lonlat(registry, row: int, col: int) -> tuple[float, float]:
    from pyproj import Transformer

    g = registry.sampler.grid
    x = g.origin_x + (col + 0.5) * g.res
    y = g.origin_y - (row + 0.5) * g.res
    lon, lat = Transformer.from_crs(g.crs, "EPSG:4326", always_xy=True).transform(x, y)
    return lon, lat
