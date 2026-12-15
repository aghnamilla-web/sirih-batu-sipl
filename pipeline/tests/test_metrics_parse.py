"""Step 03 — "Sel 11" metric extraction (PRD 2.3.2) and model_card.json."""
import nbformat

import config
from lib import notebook_metrics as nm


def test_parsed_metrics_equal_reference():
    parsed = nm.extract_all(config.CNN_NOTEBOOK)
    assert nm.compare_with_reference(parsed, config.REFERENCE_METRICS) == []


def test_test_set_values():
    m = nm.extract_test_metrics(config.CNN_NOTEBOOK)
    assert m["auc_cnn"] == 0.9213 and m["auc_rf"] == 0.9174
    assert m["accuracy"] == 0.8280 and m["n_test"] == 157
    assert m["taman"] == {"precision": 0.6071, "recall": 0.8718, "f1": 0.7158, "support": 39}
    assert m["background"]["support"] == 118


def test_confusion_matrix_from_precision_recall_support():
    cm = nm.confusion_from_report(nm.extract_test_metrics(config.CNN_NOTEBOOK))
    assert (cm["tn"], cm["fp"], cm["fn"], cm["tp"]) == (96, 22, 5, 34)


def test_cell_is_found_by_title_not_by_number(tmp_path):
    nb = nbformat.read(str(config.CNN_NOTEBOOK), as_version=4)
    nb.cells.insert(0, nbformat.v4.new_code_cell("print('inserted')"))
    nb.cells.insert(5, nbformat.v4.new_markdown_cell("Sel sisipan"))
    p = tmp_path / "shifted.ipynb"
    nbformat.write(nb, str(p))
    assert nm.extract_test_metrics(p)["auc_cnn"] == 0.9213
    assert nm.extract_cv(p)["auc_mean"] == 0.8279


def test_cv_samples_params_class_weight():
    cv = nm.extract_cv(config.CNN_NOTEBOOK)
    assert (cv["auc_mean"], cv["auc_std"], cv["n_blocks_valid"]) == (0.8279, 0.0812, 7)
    assert 1 not in cv["block_auc"]
    assert nm.extract_samples(config.CNN_NOTEBOOK)["train_augmented"] == 5840
    assert nm.extract_params(config.CNN_NOTEBOOK) == {"total": 104481, "trainable": 104033, "non_trainable": 448}
    cw = nm.extract_class_weight(config.CNN_NOTEBOOK)
    assert round(cw[0], 3) == 0.667 and round(cw[1], 3) == 1.995


def test_class_area_from_notebook():
    area = nm.extract_class_area(config.CNN_NOTEBOOK)
    for k, ref in config.REFERENCE_CLASS_AREA.items():
        assert area[k]["ha"] == ref["ha"] and area[k]["pct"] == ref["pct"]


def test_global_shap_reference_from_shap_notebook():
    g = nm.extract_global_shap(config.SHAP_NOTEBOOK)
    assert list(g) == sorted(config.REFERENCE_GLOBAL_SHAP, key=lambda k: -config.REFERENCE_GLOBAL_SHAP[k])
    for k, v in config.REFERENCE_GLOBAL_SHAP.items():
        assert round(g[k]["mean_abs_shap"], 4) == v


def test_model_card_acceptance_values(model_card):
    t = model_card["metrics"]["test"]
    assert t["auc"] == 0.9213 and t["accuracy"] == 0.8280
    cv = model_card["metrics"]["spatial_cv"]
    assert (cv["auc_mean"], cv["auc_std"]) == (0.8279, 0.0812)
    assert model_card["params"]["total"] == 104481
    assert model_card["input"]["feature_names"] == config.FEATURE_NAMES
    assert len(model_card["architecture"]) >= 12
    ranks = model_card["global_shap"]["ranking"]
    assert [r["rank"] for r in ranks] == list(range(1, 11))
    assert abs(sum(r["pct"] for r in ranks) - 100) < 1e-6
    # stochastic estimate: top-2 features as in the notebook, values close to the reference
    assert [r["fitur"] for r in ranks[:2]] == ["Slope", "RD"]
    assert all(abs(d) < 0.02 for d in model_card["global_shap"]["diff_vs_notebook"].values())


def test_scaler_json_matches_pickle(processed):
    import joblib

    from lib import io as pio

    s = pio.read_json(processed / "model" / "scaler.json")
    sc = joblib.load(config.SCALER_FILE)
    assert s["feature_names"] == config.FEATURE_NAMES[:5]
    assert s["mean"] == [float(v) for v in sc.mean_]
    assert s["scale"] == [float(v) for v in sc.scale_]
