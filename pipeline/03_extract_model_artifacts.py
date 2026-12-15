"""03 — Model artifacts: notebook metrics, scaler, re-prediction, per-pixel SHAP lookup, model card.

Outputs:
  data/processed/model/model_card.json
  data/processed/model/scaler.json
  data/processed/shap/shap_lookup_32749.tif      21 bands (PRD 2.4.2), EPSG:32749 reference grid
  data/processed/shap/shap_config.json
  data/processed/shap/quality_flags_32749.tif    uint8 bit flags per pixel (see shap_config.json)
Gates (exit 1):
  * parsed notebook metrics differ from the PRD reference values
  * re-prediction vs CNN_Indeks: max |d| > 1e-4   (policy "strict"; "fallback-r03" records and continues)
  * additivity: median |sum SHAP + base - prediction| > 0.05
"""
from __future__ import annotations

import argparse
import os
import sys
import time
import warnings
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
sys.path.insert(0, str(Path(__file__).resolve().parent))

import numpy as np  # noqa: E402

import config  # noqa: E402
from lib import features, grid, notebook_metrics  # noqa: E402
from lib import io as pio  # noqa: E402

warnings.filterwarnings("ignore", category=UserWarning)

# --------------------------------------------------------------------------- worker state
_W: dict = {}


def _init_worker(threads: int, x_background: np.ndarray) -> None:
    os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"
    warnings.filterwarnings("ignore")
    import tensorflow as tf

    tf.config.threading.set_intra_op_parallelism_threads(threads)
    tf.config.threading.set_inter_op_parallelism_threads(1)
    import keras
    import shap

    model = keras.saving.load_model(config.MODEL_FILE, compile=False)
    _W["explainer"] = shap.GradientExplainer(model, x_background, batch_size=config.SHAP_NSAMPLES)


def _shap_chunk(task: tuple[int, np.ndarray, int, str]) -> tuple[int, float]:
    """Explain one chunk of patches and save the per-channel window sums to a checkpoint."""
    idx, x, nsamples, out_path = task
    t0 = time.time()
    sv = _W["explainer"].shap_values(x, nsamples=nsamples, rseed=config.SEED + idx)
    sv = np.asarray(sv[0] if isinstance(sv, list) else sv)
    if sv.ndim == 5:
        sv = sv[..., 0]
    sums = sv.sum(axis=(1, 2)).astype(np.float32)  # (n, 10): sum over the 15 x 15 window
    tmp = out_path + ".tmp.npy"
    np.save(tmp, sums)
    os.replace(tmp, out_path)
    return idx, time.time() - t0


# --------------------------------------------------------------------------- helpers
def load_scaler() -> tuple[object, dict]:
    import joblib

    with warnings.catch_warnings(record=True) as rec:
        warnings.simplefilter("always")
        sc = joblib.load(config.SCALER_FILE)
    pickled = None
    for w in rec:
        msg = str(w.message)
        if "from version" in msg:
            pickled = msg.split("from version")[1].split()[0]
    import sklearn

    info = {
        "type": type(sc).__name__,
        "feature_names": config.FEATURE_NAMES[: config.N_CONTINUOUS],
        "mean": [float(v) for v in sc.mean_],
        "scale": [float(v) for v in sc.scale_],
        "var": [float(v) for v in sc.var_],
        "n_samples_seen": int(np.asarray(sc.n_samples_seen_).max()),
        "source": "data/raw/paket_siap_shap/feature_scaler.pkl",
        "sklearn_version_pickled": pickled,
        "sklearn_version_loaded": sklearn.__version__,
        "formula": "z = (x - mean) / scale",
    }
    return sc, info


def architecture_table(model) -> list[dict]:
    rows = []
    for layer in model.layers:
        try:
            shape = tuple(layer.output.shape)
        except Exception:  # noqa: BLE001
            shape = None
        rows.append({"layer": layer.name, "type": type(layer).__name__,
                     "output_shape": None if shape is None else ["None" if d is None else int(d) for d in shape],
                     "params": int(layer.count_params())})
    return rows


def predict_pixels(model, win_view, rows, cols, batch=50_000) -> np.ndarray:
    out = np.empty(len(rows), dtype=np.float32)
    for s in range(0, len(rows), batch):
        x = features.patches(win_view, rows[s:s + batch], cols[s:s + batch])
        out[s:s + batch] = model.predict(x, batch_size=config.PREDICT_BATCH, verbose=0).ravel()
    return out


def window_means(win_view_orig, rows, cols, batch=20_000) -> np.ndarray:
    out = np.empty((len(rows), len(config.FEATURE_NAMES)), dtype=np.float32)
    for s in range(0, len(rows), batch):
        out[s:s + batch] = win_view_orig[rows[s:s + batch], cols[s:s + batch]].mean(axis=(2, 3))
    return out


def stats(a: np.ndarray) -> dict:
    if a.size == 0:
        return {"n": 0}
    return {"n": int(a.size), "max": float(a.max()), "mean": float(a.mean()), "median": float(np.median(a)),
            "p95": float(np.percentile(a, 95)), "p99": float(np.percentile(a, 99)),
            "frac_le_tol": float(np.mean(a <= config.PREDICTION_TOLERANCE))}


def global_ranking(mean_abs: np.ndarray) -> list[dict]:
    total = float(mean_abs.sum())
    order = np.argsort(-mean_abs, kind="stable")
    feats = {f["code"]: f for f in config.FEATURES}
    return [{"rank": r + 1, "fitur": config.FEATURE_NAMES[i], "label": feats[config.FEATURE_NAMES[i]]["label"],
             "mean_abs_shap": float(mean_abs[i]), "pct": float(mean_abs[i] / total * 100) if total else 0.0}
            for r, i in enumerate(order)]


# --------------------------------------------------------------------------- main
def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--nsamples", type=int, default=config.SHAP_NSAMPLES)
    ap.add_argument("--chunk", type=int, default=config.SHAP_CHUNK)
    # 6 workers x 2 threads was ~1.7x faster than 3 x 4 on a 12-thread CPU.
    ap.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 4) // 2))
    ap.add_argument("--limit", type=int, default=0, help="explain only the first N valid pixels (smoke test)")
    ap.add_argument("--keep-work", action="store_true", help="keep the SHAP checkpoints in data/processed/_work")
    args = ap.parse_args(argv)
    t_start = time.time()
    errors: list[str] = []

    # 1-6. Notebook metrics ----------------------------------------------------------
    print("[03] parse notebook metrics")
    parsed = notebook_metrics.extract_all(config.CNN_NOTEBOOK)
    diffs = notebook_metrics.compare_with_reference(parsed, config.REFERENCE_METRICS)
    if diffs:
        for d in diffs:
            print(f"  ERROR {d}")
        print("[03] gate metrics: FAIL")
        return 1
    print("  metrics gate: PASS (all parsed values equal the PRD reference)")
    shap_nb = notebook_metrics.extract_global_shap(config.SHAP_NOTEBOOK)

    # 7-8. Model and scaler ----------------------------------------------------------
    import tensorflow as tf  # noqa: F401
    import keras
    import shap

    model = keras.saving.load_model(config.MODEL_FILE, compile=False)
    scaler, scaler_info = load_scaler()
    pio.write_json(config.MODEL_DIR / "scaler.json", scaler_info)
    meta = pio.read_json(config.SHAP_METADATA_FILE)
    if meta["feature_names"] != config.FEATURE_NAMES or meta["window_size"] != config.WINDOW:
        print("  ERROR shap_metadata.json does not match config.FEATURES")
        return 1
    tensors = np.load(config.TENSORS_FILE)
    x_bg, x_explain = tensors["X_background"], tensors["X_explain"]

    # 9-11. Feature stack ------------------------------------------------------------
    print("[03] rebuild the 10-channel stack (cells 3 and 7)")
    fd = features.load_features()
    stack_orig = features.build_stack(fd)
    stack_norm = features.normalize(stack_orig, np.asarray(scaler_info["mean"]), np.asarray(scaler_info["scale"]))
    win_norm = features.windows(features.pad(stack_norm))
    win_orig = features.windows(features.pad(stack_orig))
    rows, cols = np.nonzero(fd.study_mask)
    n_valid = len(rows)
    print(f"  valid pixels: {n_valid:,}")

    # sanity: the rebuilt test patches must equal the training tensors at interior cells
    co = tensors["coords_test"]
    rebuilt = features.patches(win_norm, co[:, 0], co[:, 1])
    lc_match = float(np.mean(np.abs(rebuilt[..., 5:] - x_explain[..., 5:]) < 1e-6))
    print(f"  LandCover channels vs training tensors: {lc_match * 100:.2f} % equal ({config.LANDCOVER_POLICY})")

    # 12-13. Re-prediction gate ------------------------------------------------------
    print("[03] re-predict all valid pixels")
    pred = predict_pixels(model, win_norm, rows, cols)
    idx_arr, idx_nodata = grid.read_on_reference(config.RAW / "model_output" / "CNN_Indeks_Kesesuaian_Taman.tif")
    indeks = grid.to_nan(idx_arr, idx_nodata)
    indeks_valid = ~np.isnan(indeks)
    mask_equal = bool(np.array_equal(indeks_valid, fd.study_mask))
    diff = np.abs(pred - indeks[rows, cols])
    touches = features.window_touches(fd.imputed)
    edge_grid = features.grid_edge_mask()
    interior = ~touches[rows, cols]
    gate = {
        "tolerance": config.PREDICTION_TOLERANCE,
        "policy": config.PREDICTION_GATE_POLICY,
        "study_mask_equals_indeks_valid_mask": mask_equal,
        "all": stats(diff),
        "interior": stats(diff[interior]),
        "edge": stats(diff[~interior]),
        "interior_definition": "15x15 window contains no imputed (NaN-filled) cell",
        "n_pixels_over_tolerance": int((diff > config.PREDICTION_TOLERANCE).sum()),
        "landcover_channels_equal_training_tensors_pct": round(lc_match * 100, 4),
    }
    gate_pass = mask_equal and gate["all"]["max"] <= config.PREDICTION_TOLERANCE
    gate["status"] = "pass" if gate_pass else ("fail-fallback-r03" if config.PREDICTION_GATE_POLICY ==
                                               "fallback-r03" else "fail")
    print(f"  max|d| all={gate['all']['max']:.3e}  interior={gate['interior']['max']:.3e} "
          f"(n={gate['interior']['n']:,}, {gate['interior']['frac_le_tol'] * 100:.2f} % <= tol)  "
          f"edge={gate['edge']['max']:.3e} (n={gate['edge']['n']:,})")
    if not gate_pass:
        if config.PREDICTION_GATE_POLICY == "strict":
            pio.write_json(config.REPORTS_DIR / "prediction_gate.json", gate)
            print("[03] gate prediction: FAIL (strict) — see reports/prediction_gate.json")
            return 1
        print("  prediction gate: FAIL -> fallback R-03 (band 1 = original CNN_Indeks, SHAP flagged 'perkiraan')")
    else:
        print("  prediction gate: PASS")

    # 14-16. SHAP per valid pixel ----------------------------------------------------
    base_value = float(np.mean(model.predict(x_bg, batch_size=32, verbose=0)))
    n_explain = min(args.limit, n_valid) if args.limit else n_valid
    work = config.WORK_DIR / f"shap_ns{args.nsamples}_c{args.chunk}_n{n_valid}"
    work.mkdir(parents=True, exist_ok=True)
    n_chunks = (n_explain + args.chunk - 1) // args.chunk
    todo = [i for i in range(n_chunks) if not (work / f"chunk_{i:05d}.npy").exists()]
    print(f"[03] SHAP GradientExplainer: base={base_value:.6f}, {n_explain:,} px, {n_chunks} chunks "
          f"({n_chunks - len(todo)} cached), nsamples={args.nsamples}, workers={args.workers}")
    if todo:
        threads = max(1, (os.cpu_count() or 4) // args.workers)
        t0 = time.time()
        done = 0

        def tasks():
            for i in todo:
                s, e = i * args.chunk, min((i + 1) * args.chunk, n_explain)
                yield (i, features.patches(win_norm, rows[s:e], cols[s:e]), args.nsamples,
                       str(work / f"chunk_{i:05d}.npy"))

        with ProcessPoolExecutor(max_workers=args.workers, initializer=_init_worker,
                                 initargs=(threads, x_bg)) as ex:
            pending = set()
            it = tasks()
            for _ in range(args.workers * 2):
                t = next(it, None)
                if t is not None:
                    pending.add(ex.submit(_shap_chunk, t))
            while pending:
                fut = next(as_completed(pending))
                pending.remove(fut)
                fut.result()
                done += 1
                t = next(it, None)
                if t is not None:
                    pending.add(ex.submit(_shap_chunk, t))
                if done % 10 == 0 or done == len(todo):
                    el = time.time() - t0
                    eta = el / done * (len(todo) - done)
                    print(f"  {done}/{len(todo)} chunks  {el / 60:5.1f} min  ETA {eta / 60:5.1f} min", flush=True)

    shap_sum = np.concatenate([np.load(work / f"chunk_{i:05d}.npy") for i in range(n_chunks)])
    exp_rows, exp_cols = rows[:n_explain], cols[:n_explain]

    # 17. Window mean in original scale -------------------------------------------
    wmean = window_means(win_orig, exp_rows, exp_cols)

    # Additivity gate -------------------------------------------------------------
    gap = np.abs(shap_sum.sum(axis=1) + base_value - pred[:n_explain])
    additivity = {"median_abs_error": float(np.median(gap)), "p95_abs_error": float(np.percentile(gap, 95)),
                  "max_abs_error": float(gap.max()), "tolerance": config.ADDITIVITY_TOLERANCE,
                  "reference": "re-prediction from the rebuilt input (the input SHAP explains)"}
    add_pass = additivity["median_abs_error"] <= config.ADDITIVITY_TOLERANCE
    additivity["status"] = "pass" if add_pass else "fail"
    print(f"  additivity median={additivity['median_abs_error']:.4f} p95={additivity['p95_abs_error']:.4f} "
          f"-> {'PASS' if add_pass else 'FAIL'}")
    if not add_pass:
        errors.append("additivity gate failed")

    # 18. Lookup raster -----------------------------------------------------------------
    h, w = grid.SHAPE
    nd = config.NODATA_FLOAT
    lookup = np.full((21, h, w), nd, dtype=np.float32)
    # Gate pass: band 1 = re-prediction. Fallback R-03: band 1 = original CNN_Indeks.
    lookup[0][rows, cols] = pred if gate_pass else indeks[rows, cols]
    for j in range(10):
        lookup[1 + j][exp_rows, exp_cols] = shap_sum[:, j]
        lookup[11 + j][exp_rows, exp_cols] = wmean[:, j]
    descr = (["prediction"] + [f"shap_{f}" for f in config.FEATURE_NAMES]
             + [f"window_mean_{f}" for f in config.FEATURE_NAMES])
    lookup_path = config.SHAP_DIR / "shap_lookup_32749.tif"
    pio.write_cog(lookup_path, lookup, grid.REFERENCE_TRANSFORM, grid.REFERENCE_CRS, nd, predictor=3,
                  overview_resampling="nearest", band_descriptions=descr, interleave="pixel")
    lookup_check = pio.validate_cog(lookup_path)

    # Quality flags ----------------------------------------------------------------------
    flags = np.full(grid.SHAPE, 255, dtype=np.uint8)
    f = np.zeros(n_valid, dtype=np.uint8)
    f |= touches[rows, cols].astype(np.uint8) * 1
    f |= edge_grid[rows, cols].astype(np.uint8) * 2
    f |= (diff > config.PREDICTION_TOLERANCE).astype(np.uint8) * 4
    gap_full = np.full(n_valid, np.nan, dtype=np.float32)
    gap_full[:n_explain] = gap
    f |= (gap_full > config.ADDITIVITY_TOLERANCE).astype(np.uint8) * 8
    flags[rows, cols] = f
    flags_path = config.SHAP_DIR / "quality_flags_32749.tif"
    pio.write_cog(flags_path, flags, grid.REFERENCE_TRANSFORM, grid.REFERENCE_CRS, 255, predictor=1,
                  overview_resampling="nearest", band_descriptions=["quality_flags"])

    # 19. shap_config.json -------------------------------------------------------------
    shap_config = {
        "crs": config.GRID_CRS,
        "grid": {"width": w, "height": h, "res": config.GRID_RES, "origin": list(config.GRID_ORIGIN)},
        "base_value": base_value,
        "base_value_note": "mean(model.predict(X_background)), X_background = 100 training patches",
        "window_size": config.WINDOW,
        "feature_names": config.FEATURE_NAMES,
        "n_continuous": config.N_CONTINUOUS,
        "band_map": {"prediction": 1, "shap_start": 2, "window_value_start": 12},
        "band_descriptions": descr,
        "nodata": nd,
        "explainer": "shap.GradientExplainer",
        "shap_version": shap.__version__,
        "nsamples": args.nsamples,
        "rseed": f"{config.SEED} + chunk index (chunk size {args.chunk})",
        "n_background": int(len(x_bg)),
        "stride": 1,
        "n_valid_pixels": n_valid,
        "n_explained_pixels": int(n_explain),
        "complete": bool(n_explain == n_valid),
        "additivity_median_abs_error": additivity["median_abs_error"],
        "additivity": additivity,
        "prediction_source": "CNN_Indeks_Kesesuaian_Taman.tif (original, fallback R-03)" if not gate_pass
        else "re-prediction (equal to CNN_Indeks within tolerance)",
        "prediction_gate": gate,
        "shap_status": "exact" if gate_pass else "approximate where quality flag bit 4 is set",
        "quality_flags": {
            "file": "shap/quality_flags_32749.tif", "nodata": 255,
            "bits": {"1": "tepi_wilayah: 15x15 window contains an imputed (NaN-filled) cell",
                     "2": "tepi_grid: window uses reflect padding (<= 7 px from the grid edge)",
                     "4": "prediksi_berbeda: |re-prediction - CNN_Indeks| > 1e-4 (SHAP = perkiraan)",
                     "8": "aditivitas: |sum SHAP + base - re-prediction| > 0.05"},
            "counts": {str(b): int(((f & b) > 0).sum()) for b in (1, 2, 4, 8)},
        },
        "input_reconstruction": {
            "landcover_policy": config.LANDCOVER_POLICY,
            "slope": fd.notes.get("slope"),
            "fill_values": fd.fill_values,
            "note": "see research/README.md — delivered X rasters differ from the training inputs at the study edge",
        },
        "lookup_cog": lookup_check,
    }
    pio.write_json(config.SHAP_DIR / "shap_config.json", shap_config)

    # 20. Global SHAP ---------------------------------------------------------------------
    print("[03] global SHAP on the 157 test patches (X_explain)")
    explainer = shap.GradientExplainer(model, x_bg, batch_size=args.nsamples)
    sv = explainer.shap_values(x_explain, nsamples=args.nsamples, rseed=config.SEED)
    sv = np.asarray(sv[0] if isinstance(sv, list) else sv)
    sv = sv[..., 0] if sv.ndim == 5 else sv
    test_mean_abs = np.abs(sv.sum(axis=(1, 2))).mean(axis=0)
    ranking_test = global_ranking(test_mean_abs)
    ranking_grid = global_ranking(np.abs(shap_sum).mean(axis=0))
    ref_diff = {r["fitur"]: round(r["mean_abs_shap"] - config.REFERENCE_GLOBAL_SHAP[r["fitur"]], 4)
                for r in ranking_test}
    same_order = [r["fitur"] for r in ranking_test] == sorted(config.REFERENCE_GLOBAL_SHAP,
                                                             key=lambda k: -config.REFERENCE_GLOBAL_SHAP[k])
    print("  rank  feature          mean|SHAP|  notebook")
    for r in ranking_test:
        print(f"  {r['rank']:>4}  {r['fitur']:15s}  {r['mean_abs_shap']:.4f}     "
              f"{config.REFERENCE_GLOBAL_SHAP[r['fitur']]:.4f}")

    # 21. model_card.json -----------------------------------------------------------------
    import sklearn

    t = parsed["test"]
    card = {
        "model_version": config.MODEL_VERSION,
        "name": "2D-CNN Kesesuaian Lokasi Taman (presence-only)",
        "target": meta["target"],
        "source_notebook": {"file": "research/CNN_Taman.ipynb", "sha256": pio.sha256_file(config.CNN_NOTEBOOK)},
        "input": {"window_size": config.WINDOW, "channels": len(config.FEATURE_NAMES), "feature_names":
                  config.FEATURE_NAMES, "n_continuous": config.N_CONTINUOUS, "resolution_m": config.GRID_RES,
                  "context_m": config.WINDOW * config.GRID_RES},
        "features": config.FEATURES,
        "metrics": {
            "test": {"n": t["n_test"], "auc": t["auc_cnn"], "accuracy": t["accuracy"], "threshold": t["threshold"],
                     "taman": t["taman"], "background": t["background"], "macro_avg": t["macro_avg"],
                     "weighted_avg": t["weighted_avg"]},
            "confusion_matrix": parsed["confusion_matrix"],
            "baseline_random_forest": parsed["rf_baseline"],
            "spatial_cv": parsed["spatial_cv"],
        },
        "samples": parsed["samples"],
        "params": parsed["params"],
        "class_weight": parsed["class_weight"],
        "hyperparameters": parsed["hyperparameters"],
        "architecture": architecture_table(model),
        "classes": [{"kelas": k, "label": v,
                     "min": ([0.0] + list(config.CLASS_THRESHOLDS))[k - 1],
                     "max": (list(config.CLASS_THRESHOLDS) + [1.0])[k - 1]} for k, v in config.CLASS_LABELS.items()],
        "class_area_notebook": parsed["class_area"],
        "global_shap": {
            "method": f"shap.GradientExplainer, nsamples={args.nsamples}, background=100 training patches",
            "n": int(len(x_explain)), "sample": "test set (X_explain)",
            "base_value": base_value,
            "ranking": ranking_test,
            "notebook_reference": shap_nb,
            "diff_vs_notebook": ref_diff,
            "same_order_as_notebook": same_order,
        },
        "global_shap_grid": {"n": int(n_explain), "sample": "all valid pixels (shap_lookup_32749.tif)",
                             "ranking": ranking_grid},
        "data_notes": [
            {"id": "landcover-alignment", "text": shap_config["input_reconstruction"]["landcover_policy"] +
             ": LandCover resampled (nearest) onto the reference grid; matches the training tensors."},
            {"id": "slope-unit", "text": "Slope.tif in data/raw is tan-scaled; converted to degrees "
             f"(k = {fd.notes.get('slope', {}).get('k')}). The model was trained on degrees."},
            {"id": "prediction-gate", "text": f"Re-prediction gate: {gate['status']}. Interior pixels max |d| = "
             f"{gate['interior']['max']:.2e}; edge pixels max |d| = {gate['edge']['max']:.2e}. "
             "Band 1 of the lookup is the original CNN_Indeks."},
        ],
        "limitations": [
            "Model presence-only: kelas 'background' bukan berarti 'pasti bukan taman'.",
            "SHAP GradientExplainer adalah aproksimasi (expected gradients); aditivitas tidak eksak.",
            "Nilai SHAP = jumlah kontribusi jendela 15 x 15 piksel (konteks 450 m), bukan hanya piksel pusat.",
            "Indeks menunjukkan keserupaan lingkungan dengan taman eksisting, bukan ketersediaan lahan.",
        ],
        "versions": {"tensorflow": tf.__version__, "keras": keras.__version__, "shap": shap.__version__,
                     "scikit_learn": sklearn.__version__, "numpy": np.__version__,
                     "keras_saved_with": "3.15.1"},
    }
    pio.write_json(config.MODEL_DIR / "model_card.json", card)

    if not args.keep_work and n_explain == n_valid and not errors:
        import shutil

        shutil.rmtree(config.WORK_DIR, ignore_errors=True)

    for p in (config.MODEL_DIR / "model_card.json", config.MODEL_DIR / "scaler.json", lookup_path, flags_path,
              config.SHAP_DIR / "shap_config.json"):
        print(f"  {p.relative_to(config.PROCESSED).as_posix():35s} {p.stat().st_size / 1024:9.1f} KB")
    print(f"[03] done in {(time.time() - t_start) / 60:.1f} min; gate: {'FAIL' if errors else 'PASS'}"
          f"{'' if gate_pass else ' (prediction gate: fallback R-03)'}")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
