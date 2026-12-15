# SIRIH-BATU — task runner
# Works with GNU make on Windows (cmd) and on Linux/macOS (sh).

ifeq ($(OS),Windows_NT)
PY ?= pipeline/.venv/Scripts/python.exe
BPY ?= backend/.venv/Scripts/python.exe
else
PY ?= pipeline/.venv/bin/python
BPY ?= backend/.venv/bin/python
endif

SOURCE ?= ../Data WebGIS
PIPELINE_ARGS ?=

.PHONY: help setup setup-backend bootstrap pipeline pipeline-clean validate cog model stats \
        test test-pipeline test-backend test-frontend e2e latency dev dev-backend dev-frontend build build-frontend tiles-static

help:
	@echo "make setup          - create pipeline/.venv (Python 3.11, uv) and install dependencies"
	@echo "make bootstrap      - Phase 0: fill data/raw, research, fonts, logos, images from SOURCE"
	@echo "make pipeline       - Phase 1: run ETL 01-04 into data/processed"
	@echo "make pipeline-clean - delete data/processed"
	@echo "make test           - run all tests"
	@echo "make dev            - run backend + frontend for development"
	@echo "make build          - build the Docker images"
	@echo "make tiles-static   - export static XYZ PNG tiles"

setup: setup-backend
	uv venv --python 3.11 pipeline/.venv
	uv pip install --python $(PY) -e "pipeline[dev]"

setup-backend:
	uv venv --python 3.11 backend/.venv
	uv pip install --python $(BPY) -e "backend[dev]"

bootstrap:
	$(PY) pipeline/tools/bootstrap_phase0.py --source "$(SOURCE)"

# --------------------------------------------------------------------------- Phase 1
pipeline: validate cog model stats

validate:
	$(PY) pipeline/01_validate_alignment.py

cog: validate
	$(PY) pipeline/02_convert_to_cog.py

model: cog
	$(PY) pipeline/03_extract_model_artifacts.py $(PIPELINE_ARGS)

stats: model
	$(PY) pipeline/04_generate_zonal_stats.py

pipeline-clean:
	$(PY) -c "import shutil; shutil.rmtree('data/processed', ignore_errors=True)"

# --------------------------------------------------------------------------- tests
test: test-pipeline test-backend test-frontend

test-pipeline:
	$(PY) -m pytest pipeline/tests -q

test-backend:
	$(BPY) -m pytest -q -c backend/pyproject.toml backend/tests

# --------------------------------------------------------------------------- app
dev: dev-backend dev-frontend

dev-backend:
	$(BPY) -m uvicorn app.main:app --app-dir backend --reload --reload-dir backend/app --port 8000

dev-frontend:
	npm --prefix frontend run dev

test-frontend:
	npm --prefix frontend run test
	npm --prefix frontend run check:hex

e2e:
	npm --prefix frontend run test:e2e

# backend (:8000) and the production build (vite preview --port 8080) must be running
latency:
	$(BPY) backend/tools/measure_latency.py --base http://localhost:8000
	npm --prefix frontend run test:perf

build-frontend:
	npm --prefix frontend run build
	npm --prefix frontend run check:bundle

build:
	docker compose build

tiles-static:
	@echo "tiles-static is built in Phase 9 (XYZ PNG export from data/processed/cog)"
