# SIRIH-BATU backend - FastAPI + Uvicorn. No TensorFlow (rule G-4): SHAP is precomputed by the pipeline.
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DATA_DIR=/data/processed

WORKDIR /srv
# rasterio wheels bundle GDAL, so no system GDAL is needed.
COPY pyproject.toml ./
COPY app ./app
RUN pip install . \
 && python -c "import importlib.metadata as m, sys; bad=[d.metadata['Name'] for d in m.distributions() if d.metadata['Name'].lower().startswith('tensorflow')]; sys.exit(f'TensorFlow found: {bad}' if bad else 0)" \
 && useradd --system --uid 10001 app

USER app
EXPOSE 8000
# data/processed is mounted read-only at /data/processed (docker-compose.yml).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2", "--no-access-log"]
