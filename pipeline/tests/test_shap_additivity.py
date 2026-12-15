"""Step 03 — SHAP lookup raster, prediction gate and additivity gate."""
import numpy as np
import pytest
import rasterio

import config
from lib import features, grid


@pytest.fixture(scope="module")
def lookup(processed):
    with rasterio.open(processed / "shap" / "shap_lookup_32749.tif") as ds:
        assert ds.count == 21
        assert ds.crs.to_epsg() == 32749
        assert ds.transform == grid.REFERENCE_TRANSFORM
        assert ds.nodata == config.NODATA_FLOAT
        assert list(ds.descriptions[:2]) == ["prediction", "shap_NDVI"]
        arr = ds.read()
    return arr


def test_lookup_is_complete(shap_config, lookup):
    assert shap_config["complete"] is True
    assert shap_config["n_explained_pixels"] == config.EXPECTED_VALID_PIXELS
    valid = lookup[0] != config.NODATA_FLOAT
    assert int(valid.sum()) == config.EXPECTED_VALID_PIXELS
    for b in range(21):
        assert (lookup[b][valid] != config.NODATA_FLOAT).all(), b
        assert (lookup[b][~valid] == config.NODATA_FLOAT).all(), b


def test_band1_follows_the_prediction_gate_policy(shap_config, lookup):
    arr, nd = grid.read_on_reference(config.RAW / "model_output" / "CNN_Indeks_Kesesuaian_Taman.tif")
    gate = shap_config["prediction_gate"]
    assert gate["study_mask_equals_indeks_valid_mask"] is True
    if gate["status"] == "pass":
        assert gate["all"]["max"] <= config.PREDICTION_TOLERANCE
        assert np.abs(lookup[0] - arr).max() <= config.PREDICTION_TOLERANCE
    else:
        assert config.PREDICTION_GATE_POLICY == "fallback-r03" and gate["status"] == "fail-fallback-r03"
        assert np.array_equal(lookup[0], arr)  # fallback R-03: band 1 = original CNN_Indeks
        # interior windows reproduce the model output (only the Slope rounding remains)
        assert gate["interior"]["frac_le_tol"] > 0.99 and gate["interior"]["max"] < 1e-3


def test_additivity_gate(shap_config):
    assert shap_config["additivity_median_abs_error"] <= config.ADDITIVITY_TOLERANCE
    assert shap_config["additivity"]["status"] == "pass"


def test_feature_order_and_config(shap_config):
    assert shap_config["feature_names"] == config.FEATURE_NAMES
    assert shap_config["band_map"] == {"prediction": 1, "shap_start": 2, "window_value_start": 12}
    assert shap_config["window_size"] == 15 and shap_config["stride"] == 1
    assert 0 < shap_config["base_value"] < 1


def test_base_value_is_mean_background_prediction(shap_config, keras_model):
    bg = np.load(config.TENSORS_FILE)["X_background"]
    assert abs(float(keras_model.predict(bg, verbose=0).mean()) - shap_config["base_value"]) < 1e-6


def test_sum_of_shap_plus_base_approximates_model_output(shap_config, lookup, keras_model, feature_data):
    """Re-check additivity on 300 random pixels against an independent re-prediction."""
    import joblib

    sc = joblib.load(config.SCALER_FILE)
    win = features.windows(features.pad(features.normalize(features.build_stack(feature_data), sc.mean_, sc.scale_)))
    rows, cols = np.nonzero(feature_data.study_mask)
    sel = np.random.default_rng(0).choice(len(rows), 300, replace=False)
    pred = keras_model.predict(features.patches(win, rows[sel], cols[sel]), verbose=0).ravel()
    s = lookup[1:11, rows[sel], cols[sel]].sum(axis=0)
    gap = np.abs(s + shap_config["base_value"] - pred)
    assert np.median(gap) <= config.ADDITIVITY_TOLERANCE


def test_window_mean_bands(lookup, feature_data):
    stack = features.build_stack(feature_data)
    win = features.windows(features.pad(stack))
    rows, cols = np.nonzero(feature_data.study_mask)
    sel = np.random.default_rng(1).choice(len(rows), 500, replace=False)
    expect = win[rows[sel], cols[sel]].mean(axis=(2, 3))
    got = lookup[11:21, rows[sel], cols[sel]].T
    assert np.allclose(got, expect, rtol=1e-5, atol=1e-4)
    lc = got[:, config.N_CONTINUOUS:]
    assert lc.min() >= 0 and lc.max() <= 1  # LC channels are proportions


def test_quality_flags(processed, shap_config):
    with rasterio.open(processed / "shap" / "quality_flags_32749.tif") as ds:
        f = ds.read(1)
    valid = f != 255
    assert int(valid.sum()) == config.EXPECTED_VALID_PIXELS
    for bit, n in shap_config["quality_flags"]["counts"].items():
        assert int(((f[valid] & int(bit)) > 0).sum()) == n
    # prediction differences concentrate in edge windows; interior differences stay rare
    mism = (f[valid] & 4) > 0
    edge = (f[valid] & 1) > 0
    assert (mism & ~edge).sum() < 0.01 * (~edge).sum()
    assert (mism & edge).sum() / max(1, edge.sum()) > 10 * (mism & ~edge).sum() / max(1, (~edge).sum())
