"""SIRIH-BATU API (FastAPI). Run: uvicorn app.main:app --port 8000 (from backend/)."""
from __future__ import annotations

import logging
import sys
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1 import download, health, inspect, layers, model, stats, tiles
from app.core import middleware
from app.core.config import Settings, get_settings
from app.core.datasets import DatasetRegistry, DataNotReady
from app.core.errors import ApiError, api_error_handler, validation_error_handler
from app.services.tiles import TileCache

API_PREFIX = "/api/v1"
log = logging.getLogger("sirih_batu")


def _configure_logging() -> None:
    root = logging.getLogger("sirih_batu")
    if not root.handlers:
        h = logging.StreamHandler(sys.stdout)
        h.setFormatter(logging.Formatter("%(message)s"))
        root.addHandler(h)
        root.setLevel(logging.INFO)
        root.propagate = False


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()
    _configure_logging()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.registry = None
        app.state.registry_error = None
        try:
            app.state.registry = DatasetRegistry.load(settings.data_dir)
        except DataNotReady as e:  # step 3: the API still starts and answers 503 DATA_NOT_READY
            app.state.registry_error = str(e)
            log.warning('{"event": "data_not_ready", "reason": %r}', str(e))
        try:
            yield
        finally:
            if app.state.registry is not None:
                app.state.registry.close()

    app = FastAPI(
        title="SIRIH-BATU API",
        version="1.0.0",
        description="Sistem Informasi Ruang Intervensi Hijau Kota Batu - tile raster, inspeksi piksel "
                    "(SHAP precomputed), statistik zonal dan kartu model.",
        lifespan=lifespan,
        docs_url="/docs",
        openapi_url="/openapi.json",
    )
    app.state.settings = settings
    app.state.tile_cache = TileCache(settings.tile_cache_size)
    app.state.limiter = middleware.SlidingWindowLimiter(settings.inspect_rate_limit)

    app.add_exception_handler(ApiError, api_error_handler)
    app.add_exception_handler(RequestValidationError, validation_error_handler)

    api = APIRouter(prefix=API_PREFIX)
    for r in (health.router, layers.router, tiles.router, inspect.router, stats.router, model.router, download.router):
        api.include_router(r)
    app.include_router(api)

    middleware.install(app, app.state.limiter, settings.access_log)
    # Added last = outermost: CORS headers also on 429 and error responses. GET only (NF-07).
    app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origin_list, allow_methods=["GET"],
                       allow_headers=["*"], expose_headers=["ETag", "X-Tile-Cache", "Server-Timing"], max_age=3600)
    return app


app = create_app()
