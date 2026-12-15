"""Step 03 — rebuilt 10-channel input versus the training tensors."""
import numpy as np

import config
from lib import features, grid


def test_slope_is_converted_to_degrees(feature_data):
    info = feature_data.notes["slope"]
    assert abs(info["k"] - config.SLOPE_K_EXPECTED) < config.SLOPE_K_TOLERANCE
    assert info["correlation_with_dem_gradient"] > 0.9999
    lo, hi = info["degree_range"]
    assert 0.0 < lo < 0.1 and 52.5 < hi < 53.1  # notebook audit: 0.05 - 53.01 degrees


def test_study_mask_equals_cnn_indeks_valid_mask(feature_data):
    arr, nd = grid.read_on_reference(config.RAW / "model_output" / "CNN_Indeks_Kesesuaian_Taman.tif")
    assert int(feature_data.study_mask.sum()) == config.EXPECTED_VALID_PIXELS
    assert np.array_equal(feature_data.study_mask, arr != nd)


def test_rebuilt_patches_match_training_tensors(feature_data):
    import joblib

    sc = joblib.load(config.SCALER_FILE)
    stack = features.normalize(features.build_stack(feature_data), sc.mean_, sc.scale_)
    win = features.windows(features.pad(stack))
    t = np.load(config.TENSORS_FILE)
    co, xe = t["coords_test"], t["X_explain"]
    p = features.patches(win, co[:, 0], co[:, 1])
    assert p.shape == xe.shape == (157, 15, 15, 10)
    names = config.FEATURE_NAMES
    for ch in ("PD", "RD", "LC_Tree", "LC_Crops", "LC_Built_Area", "LC_Bare_Ground", "LC_Rangeland"):
        j = names.index(ch)
        assert np.abs(p[..., j] - xe[..., j]).max() < 1e-5, ch
    # Slope: reconstructed to within 0.012 degrees at cells that are valid in the delivered raster
    j = names.index("Slope")
    valid = np.stack([np.pad(~np.isnan(feature_data.raw["Slope"]), 7, mode="reflect")[r:r + 15, c:c + 15]
                      for r, c in co])
    assert (np.abs(p[..., j] - xe[..., j])[valid] * sc.scale_[j]).max() < 0.015


def test_feature_order_follows_shap_metadata():
    from lib import io as pio

    meta = pio.read_json(config.SHAP_METADATA_FILE)
    assert meta["feature_names"] == config.FEATURE_NAMES
    assert meta["n_continuous_features"] == config.N_CONTINUOUS
