import os
import sys
import warnings
from pathlib import Path

import pytest

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
warnings.filterwarnings("ignore")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import config  # noqa: E402
from lib import io as pio  # noqa: E402


@pytest.fixture(scope="session")
def processed():
    """Skip output tests until `make pipeline` has produced data/processed/manifest.json."""
    if not (config.PROCESSED / "manifest.json").exists():
        pytest.skip("data/processed is empty: run `make pipeline` first")
    return config.PROCESSED


@pytest.fixture(scope="session")
def shap_config(processed):
    return pio.read_json(processed / "shap" / "shap_config.json")


@pytest.fixture(scope="session")
def model_card(processed):
    return pio.read_json(processed / "model" / "model_card.json")


@pytest.fixture(scope="session")
def feature_data():
    from lib import features

    return features.load_features()


@pytest.fixture(scope="session")
def keras_model():
    import keras

    return keras.saving.load_model(config.MODEL_FILE, compile=False)
