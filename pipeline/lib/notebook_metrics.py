"""Parse model metrics from the notebook outputs (PRD 2.3.2).

Cells are located by their markdown title, never by number, so inserted cells do not break the parser.
"""
from __future__ import annotations

import re
from pathlib import Path

import nbformat

ANCHOR_TEST = "Uji Akhir Independen pada Test Set"
ANCHOR_CV = "Spatial Block Cross-Validation"
ANCHOR_SAMPLES = "Pemotongan Patch"
ANCHOR_ARCH = "Arsitektur Model 2D-CNN"
ANCHOR_TRAIN = "Siklus Pelatihan"
ANCHOR_AREA = "Klasifikasi Kelas Kesesuaian"
ANCHOR_PARAMS = "Instalasi Pustaka"
ANCHOR_RF = "Model Pembanding Baseline"

ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
NUM = r"([\d.]+)"


def _read(nb_path: str | Path):
    return nbformat.read(str(nb_path), as_version=4)


def _code_after(nb, anchor: str):
    idx = next(i for i, c in enumerate(nb.cells)
               if c.cell_type == "markdown" and anchor in "".join(c.source))
    return next(c for c in nb.cells[idx + 1:] if c.cell_type == "code")


def _stream(cell) -> str:
    return ANSI.sub("", "".join(o.get("text", "") for o in cell.outputs if o.output_type == "stream"))


def _rich_text(cell) -> str:
    parts = []
    for o in cell.outputs:
        if o.output_type in ("display_data", "execute_result"):
            parts.append(o.get("data", {}).get("text/plain", ""))
        elif o.output_type == "stream":
            parts.append(o.get("text", ""))
    return ANSI.sub("", "".join(parts))


def _search(pattern: str, text: str, what: str) -> re.Match:
    m = re.search(pattern, text)
    if m is None:
        raise ValueError(f"cannot parse {what!r} from notebook output")
    return m


def extract_test_metrics(nb_path: str | Path) -> dict:
    text = _stream(_code_after(_read(nb_path), ANCHOR_TEST))
    m = {
        "auc_cnn": float(_search(r"Test AUC 2D-CNN.*?:\s*" + NUM, text, "auc_cnn").group(1)),
        "auc_rf": float(_search(r"Test AUC Random Forest\s*:\s*" + NUM, text, "auc_rf").group(1)),
    }
    for label in ("Background", "Taman"):
        p, r, f1, s = _search(rf"{label}\s+{NUM}\s+{NUM}\s+{NUM}\s+(\d+)", text, label).groups()
        m[label.lower()] = {"precision": float(p), "recall": float(r), "f1": float(f1), "support": int(s)}
    acc, n = _search(r"accuracy\s+" + NUM + r"\s+(\d+)", text, "accuracy").groups()
    m["accuracy"] = float(acc)
    m["n_test"] = int(n)
    for avg in ("macro avg", "weighted avg"):
        p, r, f1, s = _search(rf"{avg}\s+{NUM}\s+{NUM}\s+{NUM}\s+(\d+)", text, avg).groups()
        m[avg.replace(" ", "_")] = {"precision": float(p), "recall": float(r), "f1": float(f1), "support": int(s)}
    m["threshold"] = 0.5
    return m


def confusion_from_report(m: dict) -> dict:
    """Derive TN/FP/FN/TP from per-class recall and support (and check with precision)."""
    s_bg, s_tm = m["background"]["support"], m["taman"]["support"]
    tn = round(m["background"]["recall"] * s_bg)
    tp = round(m["taman"]["recall"] * s_tm)
    fp, fn = s_bg - tn, s_tm - tp
    # consistency check with the reported precision (4 decimals)
    if abs(tp / (tp + fp) - m["taman"]["precision"]) > 5e-4 or abs(tn / (tn + fn) - m["background"]["precision"]) > 5e-4:
        raise ValueError("confusion matrix is not consistent with the reported precision")
    return {"tn": tn, "fp": fp, "fn": fn, "tp": tp,
            "labels": ["Background", "Taman"], "matrix": [[tn, fp], [fn, tp]]}


def extract_cv(nb_path: str | Path) -> dict:
    text = _stream(_code_after(_read(nb_path), ANCHOR_CV))
    blocks = {int(b): float(v) for b, v in re.findall(r"Blok Spasial (\d+): AUC = " + NUM, text)}
    mean, std = _search(r"Spatial Block CV AUC:\s*" + NUM + r"\s*\(±\s*" + NUM + r"\)", text, "cv").groups()
    return {"auc_mean": float(mean), "auc_std": float(std), "block_auc": blocks,
            "n_blocks_valid": len(blocks), "n_blocks": 8}


def extract_samples(nb_path: str | Path) -> dict:
    text = _stream(_code_after(_read(nb_path), ANCHOR_SAMPLES))
    pos, bg = _search(r"Taman \(1\):\s*(\d+)\s*\|\s*Background \(0\):\s*(\d+)", text, "samples").groups()
    tr, va, te = _search(r"Train \(Aug\):\s*\((\d+),.*?Val:\s*\((\d+),.*?Test:\s*\((\d+),", text, "split").groups()
    return {"taman": int(pos), "background": int(bg), "train_augmented": int(tr), "val": int(va), "test": int(te)}


def extract_params(nb_path: str | Path) -> dict:
    text = _rich_text(_code_after(_read(nb_path), ANCHOR_ARCH))
    total = _search(r"Total params:\s*([\d,]+)", text, "total params").group(1)
    trainable = _search(r"Trainable params:\s*([\d,]+)", text, "trainable params").group(1)
    non = _search(r"Non-trainable params:\s*([\d,]+)", text, "non-trainable params").group(1)
    return {"total": int(total.replace(",", "")), "trainable": int(trainable.replace(",", "")),
            "non_trainable": int(non.replace(",", ""))}


def extract_class_weight(nb_path: str | Path) -> dict:
    text = _stream(_code_after(_read(nb_path), ANCHOR_TRAIN))
    pairs = re.findall(r"(\d+):\s*(?:np\.float64\()?([\d.]+)\)?", _search(r"Class Weights.*", text, "cw").group(0))
    return {int(k): float(v) for k, v in pairs}


def extract_class_area(nb_path: str | Path) -> dict:
    text = _stream(_code_after(_read(nb_path), ANCHOR_AREA))
    out = {}
    for k, name, ha, pct in re.findall(r"-\s*(\d)\s*-\s*([A-Za-z ]+?)\s*:\s*" + NUM + r"\s*Ha\s*\(\s*" + NUM + r"%\)", text):
        out[int(k)] = {"label": name.strip(), "ha": float(ha), "pct": float(pct)}
    if len(out) != 4:
        raise ValueError("cannot parse the 4 class areas")
    return out


def extract_rf_baseline(nb_path: str | Path) -> dict:
    text = _stream(_code_after(_read(nb_path), ANCHOR_RF))
    src = "".join(_code_after(_read(nb_path), ANCHOR_RF).source)
    auc = float(_search(r"Test AUC:\s*" + NUM, text, "rf auc").group(1))
    params = {k: int(v) for k, v in re.findall(r"(n_estimators|max_depth)=(\d+)", src)}
    return {"auc": auc, "features": "piksel pusat (10 kanal)", **params}


def extract_hyperparameters(nb_path: str | Path) -> dict:
    src = "".join(_code_after(_read(nb_path), ANCHOR_PARAMS).source)
    keys = ["SEED", "WINDOW", "STRIDE", "BG_RATIO", "USE_AUGMENTATION", "TEST_SIZE", "VAL_SIZE", "CV_BLOCKS",
            "BATCH_SIZE", "EPOCHS", "LEARNING_RATE", "DROPOUT", "PATIENCE"]
    out = {}
    for k in keys:
        m = re.search(rf"^{k}\s*=\s*([^#\n]+)", src, re.M)
        if m is None:
            raise ValueError(f"hyper-parameter {k} not found")
        raw = m.group(1).strip()
        if raw in ("True", "False"):
            out[k.lower()] = raw == "True"
        elif raw.startswith("("):
            out[k.lower()] = [int(x) for x in re.findall(r"\d+", raw)]
        else:
            out[k.lower()] = float(raw) if any(ch in raw for ch in ".e") else int(raw)
    return out


def extract_global_shap(nb_path: str | Path) -> dict:
    """Mean |SHAP| ranking printed by SHAP_Taman.ipynb (code cell 2, NOT the old cell 5)."""
    nb = _read(nb_path)
    cell = next(c for c in nb.cells if c.cell_type == "code" and "PERINGKAT KEPENTINGAN GLOBAL" in "".join(c.source))
    text = _stream(cell)
    rows = re.findall(r"^\s*(\w+)\s+([\d.]+)\s+([\d.]+)\s*$", text, re.M)
    return {name: {"mean_abs_shap": float(v), "pct": float(p)} for name, v, p in rows}


def extract_all(nb_path: str | Path) -> dict:
    test = extract_test_metrics(nb_path)
    return {
        "test": test,
        "confusion_matrix": confusion_from_report(test),
        "rf_baseline": extract_rf_baseline(nb_path),
        "spatial_cv": extract_cv(nb_path),
        "samples": extract_samples(nb_path),
        "params": extract_params(nb_path),
        "class_weight": extract_class_weight(nb_path),
        "class_area": extract_class_area(nb_path),
        "hyperparameters": extract_hyperparameters(nb_path),
    }


def compare_with_reference(parsed: dict, ref: dict) -> list[str]:
    """Return a list of differences between parsed metrics and the PRD reference values."""
    diffs = []

    def chk(name, got, want, tol=5e-5):
        if isinstance(want, int) and not isinstance(want, bool):
            ok = got == want
        else:
            ok = abs(float(got) - float(want)) <= tol
        if not ok:
            diffs.append(f"{name}: parsed {got} != reference {want}")

    t = parsed["test"]
    chk("auc_cnn", t["auc_cnn"], ref["auc_cnn"])
    chk("auc_rf", t["auc_rf"], ref["auc_rf"])
    chk("accuracy", t["accuracy"], ref["accuracy"])
    for cls in ("background", "taman"):
        for k, v in ref[cls].items():
            chk(f"{cls}.{k}", t[cls][k], v)
    chk("macro_avg.f1", t["macro_avg"]["f1"], ref["macro_avg"]["f1"])
    chk("weighted_avg.f1", t["weighted_avg"]["f1"], ref["weighted_avg"]["f1"])
    for k, v in ref["confusion_matrix"].items():
        chk(f"confusion.{k}", parsed["confusion_matrix"][k], v)
    chk("cv_auc_mean", parsed["spatial_cv"]["auc_mean"], ref["cv_auc_mean"])
    chk("cv_auc_std", parsed["spatial_cv"]["auc_std"], ref["cv_auc_std"])
    if set(parsed["spatial_cv"]["block_auc"]) != set(ref["cv_block_auc"]):
        diffs.append(f"cv blocks {sorted(parsed['spatial_cv']['block_auc'])} != {sorted(ref['cv_block_auc'])}")
    for b, v in ref["cv_block_auc"].items():
        if b in parsed["spatial_cv"]["block_auc"]:
            chk(f"cv_block_{b}", parsed["spatial_cv"]["block_auc"][b], v)
    for k, v in ref["samples"].items():
        chk(f"samples.{k}", parsed["samples"][k], v)
    chk("params_total", parsed["params"]["total"], ref["params_total"])
    chk("params_trainable", parsed["params"]["trainable"], ref["params_trainable"])
    for k, v in ref["class_weight"].items():
        chk(f"class_weight.{k}", parsed["class_weight"][k], v, tol=5e-4)
    return diffs
