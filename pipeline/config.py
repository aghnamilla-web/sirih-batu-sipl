"""Single source of truth for the SIRIH-BATU pipeline.

Paths, reference grid, layer specifications (PRD 5.1/5.2), feature dictionary (PRD 5.3),
quality-gate tolerances and the reference values from the notebook audit (PRD 2.3.2, 4.4).
"""
from __future__ import annotations

from pathlib import Path

# --------------------------------------------------------------------------- paths
ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"
PROCESSED = ROOT / "data" / "processed"
RESEARCH = ROOT / "research"

REPORTS_DIR = PROCESSED / "reports"
COG_DIR = PROCESSED / "cog"
VECTOR_DIR = PROCESSED / "vector"
SHAP_DIR = PROCESSED / "shap"
MODEL_DIR = PROCESSED / "model"
STATS_DIR = PROCESSED / "stats"
WORK_DIR = PROCESSED / "_work"  # checkpoints of step 03, deleted at the end

CNN_NOTEBOOK = RESEARCH / "CNN_Taman.ipynb"
SHAP_NOTEBOOK = RESEARCH / "SHAP_Taman.ipynb"

PAKET = RAW / "paket_siap_shap"
MODEL_FILE = PAKET / "cnn_taman_model.keras"
SCALER_FILE = PAKET / "feature_scaler.pkl"
TENSORS_FILE = PAKET / "shap_input_tensors.npz"
SHAP_METADATA_FILE = PAKET / "shap_metadata.json"

ADMIN_KECAMATAN = RAW / "admin" / "Administrasi Kecamatan.geojson"
ADMIN_DESA = RAW / "admin" / "Administrasi Desa.geojson"

# --------------------------------------------------------------------------- reference grid
REFERENCE_RASTER = RAW / "x" / "Elevasi.tif"
GRID_WIDTH = 447
GRID_HEIGHT = 762
GRID_CRS = "EPSG:32749"
GRID_RES = 30.0
GRID_ORIGIN = (662520.0, 9144960.0)
PIXEL_AREA_HA = GRID_RES * GRID_RES / 10_000.0
WEB_CRS = "EPSG:3857"
GEO_CRS = "EPSG:4326"

NODATA_FLOAT = -9999.0
NODATA_CATEGORICAL = 0

# --------------------------------------------------------------------------- decisions
# LandCover origin is shifted by (+25.1 m, -26.8 m). PRD A1 assumed "index-aligned".
# Decision 2026-12-15 (owner): use "geo-aligned" = nearest resample onto the reference grid.
# Evidence: the training patches in shap_input_tensors.npz match the geo-aligned LandCover
# 100 % and the study mask then equals the CNN_Indeks valid mask (212,447 px) exactly.
LANDCOVER_POLICY = "geo-aligned"  # or "index-aligned"
LANDCOVER_OFFSETS_PRD_M = (25.1, 26.8)

# Slope.tif in data/raw is not in degrees: it is linear in the DEM gradient (tan(slope) = k * value).
# The model was trained on slope in degrees. The pipeline converts: deg = atan(k * value), k fitted
# against the Horn gradient of Elevasi.tif. Expected k = 0.5236 (= pi/6).
SLOPE_TRANSFORM = "tan-scaled-to-degrees"
SLOPE_K_EXPECTED = 0.5236
SLOPE_K_TOLERANCE = 0.001

# Prediction gate failed with the delivered X rasters (edge windows differ, see research/README.md).
# Decision 2026-12-15 (owner): apply PRD R-03 fallback. "strict" exits with code 1 instead.
PREDICTION_GATE_POLICY = "fallback-r03"  # or "strict"

# --------------------------------------------------------------------------- quality gates
PREDICTION_TOLERANCE = 1e-4
ADDITIVITY_TOLERANCE = 0.05
GEOJSON_MAX_BYTES = 300 * 1024
EXPECTED_VALID_PIXELS = 212_447
EXPECTED_TOTAL_AREA_HA = 19_120.23
AREA_TOLERANCE_HA = 0.01

# --------------------------------------------------------------------------- model / SHAP
WINDOW = 15
PAD = WINDOW // 2
SEED = 42
PREDICT_BATCH = 256
# SHAP_Taman.ipynb used the GradientExplainer default (200). The additivity error is pure Monte-Carlo
# noise (~1/sqrt(nsamples)): median 0.069 at 200, 0.038 at 500, 0.030 at 1000 (157 test patches).
# 500 is the smallest common value that passes the PRD additivity gate (<= 0.05) with margin.
SHAP_NSAMPLES = 500
SHAP_CHUNK = 1024
N_BACKGROUND = 100

CLASS_THRESHOLDS = (0.25, 0.50, 0.75)
CLASS_LABELS = {1: "Tidak Sesuai", 2: "Kurang Sesuai", 3: "Cukup Sesuai", 4: "Sangat Sesuai"}

LC_CLASSES = {2: "LC_Tree", 5: "LC_Crops", 7: "LC_Built_Area", 8: "LC_Bare_Ground", 11: "LC_Rangeland"}
LC_CLOUD = 10

# PRD 5.3 — order = shap_metadata.json feature_names (rule G-9)
FEATURES = [
    {"code": "NDVI", "label": "NDVI", "type": "kontinu", "unit": "indeks", "source": "x/NDVI.tif", "status": "ok"},
    {"code": "Elevasi", "label": "Elevasi", "type": "kontinu", "unit": "mdpl", "source": "x/Elevasi.tif", "status": "ok"},
    {"code": "PD", "label": "Kepadatan Penduduk", "type": "kontinu", "unit": "jiwa/ha", "source": "x/PD.tif",
     "status": "perlu konfirmasi"},
    {"code": "Slope", "label": "Kemiringan Lereng", "type": "kontinu", "unit": "°", "source": "x/Slope.tif",
     "status": "derajat (dikonversi pipeline dari Slope.tif)"},
    {"code": "RD", "label": "Jarak ke Jaringan Jalan", "type": "kontinu", "unit": "m",
     "source": "x/Jarak ke Jaringan Jalan.tif", "status": "ok"},
    {"code": "LC_Tree", "label": "Tutupan: Pohon", "type": "biner", "unit": "% jendela", "lc_code": 2, "status": "ok"},
    {"code": "LC_Crops", "label": "Tutupan: Pertanian", "type": "biner", "unit": "% jendela", "lc_code": 5, "status": "ok"},
    {"code": "LC_Built_Area", "label": "Tutupan: Terbangun", "type": "biner", "unit": "% jendela", "lc_code": 7,
     "status": "ok"},
    {"code": "LC_Bare_Ground", "label": "Tutupan: Lahan Terbuka", "type": "biner", "unit": "% jendela", "lc_code": 8,
     "status": "ok"},
    {"code": "LC_Rangeland", "label": "Tutupan: Semak/Rumput", "type": "biner", "unit": "% jendela", "lc_code": 11,
     "status": "ok"},
]
FEATURE_NAMES = [f["code"] for f in FEATURES]
N_CONTINUOUS = 5

# --------------------------------------------------------------------------- layers (PRD 5.1 + 5.2)
LANDCOVER_LEGEND = [
    {"value": 1, "label": "Air", "color": "#8FB3BF", "model": False},
    {"value": 2, "label": "Pohon", "color": "#397D49", "model": True},
    {"value": 4, "label": "Vegetasi tergenang", "color": "#9A9CB8", "model": False},
    {"value": 5, "label": "Pertanian", "color": "#E49635", "model": True},
    {"value": 7, "label": "Area terbangun", "color": "#C4281B", "model": True},
    {"value": 8, "label": "Lahan terbuka", "color": "#A59B8F", "model": True},
    {"value": 9, "label": "Salju/es", "color": "#E5E7EB", "model": False},
    {"value": 10, "label": "Awan", "color": "#616161", "model": False},
    {"value": 11, "label": "Padang rumput/semak", "color": "#E3E2C3", "model": True},
]

LAYER_SPECS = [
    {
        "id": "admin-kecamatan", "title": "Batas Kecamatan", "kind": "vector",
        "source": "admin/Administrasi Kecamatan.geojson", "output": "vector/admin_kecamatan.geojson",
        "geometry": "MultiPolygon", "label_field": "WADMKC", "keep": ["WADMKC", "LUAS"],
        "opacity": 1.0, "visible": True,
    },
    {
        "id": "admin-desa", "title": "Batas Desa/Kelurahan", "kind": "vector",
        "source": "admin/Administrasi Desa.geojson", "output": "vector/admin_desa.geojson",
        "geometry": "MultiPolygon", "label_field": "NAMOBJ", "keep": ["NAMOBJ", "WADMKC", "LUAS"],
        "opacity": 0.8, "visible": True,
    },
    {
        "id": "cnn-kelas", "title": "Kesesuaian Lokasi Taman", "kind": "raster", "data_type": "categorical",
        "source": "model_output/CNN_Kelas_Kesesuaian_Taman.tif", "dtype": "uint8", "nodata": NODATA_CATEGORICAL,
        "resampling": "nearest", "overview_resampling": "mode", "opacity": 0.72, "visible": True, "unit": "kelas",
        "render": {"type": "categorical", "classes": [
            {"value": 1, "label": "Tidak Sesuai", "color": "#FEF3C7"},
            {"value": 2, "label": "Kurang Sesuai", "color": "#F59E0B"},
            {"value": 3, "label": "Cukup Sesuai", "color": "#D9480F"},
            {"value": 4, "label": "Sangat Sesuai", "color": "#67001F"},
        ]},
    },
    {
        "id": "cnn-indeks", "title": "Indeks Probabilitas Kesesuaian", "kind": "raster", "data_type": "continuous",
        "source": "model_output/CNN_Indeks_Kesesuaian_Taman.tif", "dtype": "float32", "nodata": NODATA_FLOAT,
        "resampling": "bilinear", "overview_resampling": "average", "opacity": 0.72, "visible": False, "unit": "0–1",
        "render": {"type": "linear", "stops": [[0.0, "#FFFBEB"], [0.25, "#FEF3C7"], [0.5, "#F59E0B"],
                                               [0.75, "#D9480F"], [1.0, "#67001F"]]},
    },
    {
        "id": "y-taman", "title": "Sebaran Taman Eksisting", "kind": "raster", "data_type": "categorical",
        "source": "y/TamanEks.tif", "dtype": "uint8", "nodata": NODATA_CATEGORICAL,
        "resampling": "nearest", "overview_resampling": "mode", "opacity": 1.0, "visible": False, "unit": "biner",
        "render": {"type": "categorical", "classes": [
            {"value": 1, "label": "Taman Eksisting", "color": "#15803D", "color_dark": "#4ADE80"},
        ]},
    },
    {
        "id": "x-elevasi", "title": "Elevasi", "kind": "raster", "data_type": "continuous",
        "source": "x/Elevasi.tif", "dtype": "float32", "nodata": NODATA_FLOAT, "feature": "Elevasi",
        "resampling": "bilinear", "overview_resampling": "average", "opacity": 0.7, "visible": False, "unit": "mdpl",
        "render": {"type": "linear-p2-p98", "colors": ["#F7F4E9", "#D9C9A3", "#A8875A", "#6B4E2E", "#3B2A1A"]},
    },
    {
        "id": "x-slope", "title": "Kemiringan Lereng", "kind": "raster", "data_type": "continuous",
        "source": "x/Slope.tif", "dtype": "float32", "nodata": NODATA_FLOAT, "feature": "Slope",
        "value_transform": SLOPE_TRANSFORM,
        "resampling": "bilinear", "overview_resampling": "average", "opacity": 0.7, "visible": False, "unit": "°",
        "render": {"type": "classes", "breaks": [0, 8, 15, 25, 40],
                   "colors": ["#FFF7BC", "#FEC44F", "#EC7014", "#993404", "#4A1A04"]},
    },
    {
        "id": "x-landcover", "title": "Tutupan Lahan", "kind": "raster", "data_type": "categorical",
        "source": "x/LandCover_447x762.tif", "dtype": "uint8", "nodata": NODATA_CATEGORICAL,
        "align": LANDCOVER_POLICY,
        "resampling": "nearest", "overview_resampling": "mode", "opacity": 0.7, "visible": False, "unit": "kelas ESRI",
        "render": {"type": "categorical", "classes": LANDCOVER_LEGEND},
    },
    {
        "id": "x-ndvi", "title": "NDVI", "kind": "raster", "data_type": "continuous",
        "source": "x/NDVI.tif", "dtype": "float32", "nodata": NODATA_FLOAT, "feature": "NDVI",
        "resampling": "bilinear", "overview_resampling": "average", "opacity": 0.7, "visible": False, "unit": "indeks",
        "render": {"type": "linear", "stops": [[0.0, "#8C510A"], [0.1375, "#D8B365"], [0.275, "#F6E8C3"],
                                               [0.4125, "#5AAE61"], [0.55, "#14532D"]]},
    },
    {
        "id": "x-pd", "title": "Kepadatan Penduduk", "kind": "raster", "data_type": "continuous",
        "source": "x/PD.tif", "dtype": "float32", "nodata": NODATA_FLOAT, "feature": "PD",
        "resampling": "bilinear", "overview_resampling": "average", "opacity": 0.7, "visible": False,
        "unit": "jiwa/ha",
        "render": {"type": "quantile", "n_classes": 5,
                   "colors": ["#F2F0F7", "#CBC9E2", "#9E9AC8", "#6A51A3", "#3F007D"]},
    },
    {
        "id": "x-rd", "title": "Jarak ke Jaringan Jalan", "kind": "raster", "data_type": "continuous",
        "source": "x/Jarak ke Jaringan Jalan.tif", "dtype": "float32", "nodata": NODATA_FLOAT, "feature": "RD",
        "resampling": "bilinear", "overview_resampling": "average", "opacity": 0.7, "visible": False, "unit": "m",
        "render": {"type": "classes", "breaks": [0, 100, 250, 500, 1000],
                   "colors": ["#F8FAFC", "#CBD5E1", "#94A3B8", "#475569", "#0F172A"]},
    },
]
RASTER_LAYERS = [s for s in LAYER_SPECS if s["kind"] == "raster"]
VECTOR_LAYERS = [s for s in LAYER_SPECS if s["kind"] == "vector"]

COG_BLOCKSIZE = 256
COG_OVERVIEW_LEVELS = 3  # factors 2, 4, 8
VECTOR_SIMPLIFY_M = 2.0
VECTOR_DECIMALS = 6

# --------------------------------------------------------------------------- reference values (PRD 2.3.2)
REFERENCE_METRICS = {
    "auc_cnn": 0.9213,
    "auc_rf": 0.9174,
    "accuracy": 0.8280,
    "background": {"precision": 0.9505, "recall": 0.8136, "f1": 0.8767, "support": 118},
    "taman": {"precision": 0.6071, "recall": 0.8718, "f1": 0.7158, "support": 39},
    "macro_avg": {"f1": 0.7963},
    "weighted_avg": {"f1": 0.8367},
    "confusion_matrix": {"tn": 96, "fp": 22, "fn": 5, "tp": 34},
    "cv_auc_mean": 0.8279,
    "cv_auc_std": 0.0812,
    "cv_block_auc": {0: 0.8081, 2: 0.7949, 3: 0.9900, 4: 0.7882, 5: 0.8064, 6: 0.8910, 7: 0.7165},
    "samples": {"taman": 261, "background": 783, "train_augmented": 5840, "val": 157, "test": 157},
    "params_total": 104_481,
    "params_trainable": 104_033,
    "class_weight": {0: 0.667, 1: 1.995},
}

REFERENCE_CLASS_AREA = {  # PRD 4.4 — pixels / ha / %
    1: {"pixels": 149_920, "ha": 13_492.80, "pct": 70.57},
    2: {"pixels": 11_187, "ha": 1_006.83, "pct": 5.27},
    3: {"pixels": 14_579, "ha": 1_312.11, "pct": 6.86},
    4: {"pixels": 36_761, "ha": 3_308.49, "pct": 17.30},
}

REFERENCE_GLOBAL_SHAP = {  # PRD 4.4 — mean |SHAP|, n = 157 test samples
    "Slope": 0.1576, "RD": 0.1409, "LC_Tree": 0.0885, "Elevasi": 0.0792, "LC_Crops": 0.0586,
    "LC_Built_Area": 0.0499, "PD": 0.0389, "NDVI": 0.0362, "LC_Rangeland": 0.0083, "LC_Bare_Ground": 0.0000,
}

MODEL_VERSION = "cnn-taman-2026-12-14"
