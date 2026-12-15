"""Colour rendering of raster values from the `render` block of each layer in manifest.json.

The manifest is the only source of colours for the server (PRD 2.5, 5.2). A renderer maps values to
palette indices (uint8, 0 = transparent) and returns the palette, so tiles are 8-bit paletted PNGs
(small tiles, PRD R-05). Supported render types:

* ``categorical``    - ``classes: [{value, color, color_dark?}]``; other values are transparent
* ``linear``         - ``stops: [[value, color], ...]``; linear interpolation, clamped
* ``linear-p2-p98``  - ``colors`` spread evenly from ``stats.p2`` to ``stats.p98``
* ``classes``        - ``breaks: [b0, b1, ...]`` + ``colors``; class i = [b_i, b_i+1), last class open
* ``quantile``       - ``stats.quantile_breaks`` + ``colors``; class i = (q_i, q_i+1]
"""
from __future__ import annotations

from collections.abc import Callable

import numpy as np

Palette = dict[int, tuple[int, int, int, int]]
Renderer = Callable[[np.ma.MaskedArray, str], tuple[np.ndarray, Palette]]

N_RAMP = 255  # palette indices 1..255 for continuous ramps; 0 = transparent
TRANSPARENT = (0, 0, 0, 0)


def hex_to_rgb(h: str) -> tuple[int, int, int]:
    h = h.lstrip("#")
    if len(h) != 6:
        raise ValueError(f"invalid colour {h!r}")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def _valid(values: np.ma.MaskedArray) -> tuple[np.ndarray, np.ndarray]:
    data = np.ma.getdata(values).astype(np.float64)
    return data, ~np.ma.getmaskarray(values) & np.isfinite(data)


def _palette(colors: list[tuple[int, int, int]]) -> Palette:
    pal: Palette = {0: TRANSPARENT}
    for i, rgb in enumerate(colors, start=1):
        pal[i] = (*rgb, 255)
    return pal


def _categorical(classes: list[dict]) -> Renderer:
    values = [int(c["value"]) for c in classes]
    pals = {"light": _palette([hex_to_rgb(c["color"]) for c in classes]),
            "dark": _palette([hex_to_rgb(c.get("color_dark", c["color"])) for c in classes])}

    def render(arr: np.ma.MaskedArray, theme: str) -> tuple[np.ndarray, Palette]:
        data, valid = _valid(arr)
        iv = np.where(valid, np.rint(np.where(valid, data, 0)), -1).astype(np.int64)
        idx = np.zeros(data.shape, dtype=np.uint8)
        for i, v in enumerate(values, start=1):
            idx[iv == v] = i
        return idx, pals["dark" if theme == "dark" else "light"]

    return render


def _linear(positions: list[float], colors: list[str]) -> Renderer:
    lo, hi = float(positions[0]), float(positions[-1])
    if hi <= lo:
        hi = lo + 1e-9
    xs = np.linspace(lo, hi, N_RAMP)
    rgb = np.array([hex_to_rgb(c) for c in colors], dtype=np.float64)
    lut = np.rint(np.stack([np.interp(xs, positions, rgb[:, b]) for b in range(3)], axis=1)).astype(int)
    pal = _palette([tuple(int(v) for v in row) for row in lut])

    def render(arr: np.ma.MaskedArray, theme: str) -> tuple[np.ndarray, Palette]:
        data, valid = _valid(arr)
        pos = np.clip(np.rint((np.where(valid, data, lo) - lo) / (hi - lo) * (N_RAMP - 1)), 0, N_RAMP - 1)
        idx = np.where(valid, pos.astype(np.int64) + 1, 0).astype(np.uint8)
        return idx, pal

    return render


def _binned(inner_edges: list[float], colors: list[str], right: bool) -> Renderer:
    edges = np.asarray(inner_edges, dtype=np.float64)
    pal = _palette([hex_to_rgb(c) for c in colors])
    n = len(colors)

    def render(arr: np.ma.MaskedArray, theme: str) -> tuple[np.ndarray, Palette]:
        data, valid = _valid(arr)
        cls = np.clip(np.digitize(np.where(valid, data, 0.0), edges, right=right), 0, n - 1)
        idx = np.where(valid, cls + 1, 0).astype(np.uint8)
        return idx, pal

    return render


def build_renderer(layer: dict) -> Renderer:
    """Return a function (values, theme) -> (palette index array, palette) for one raster layer."""
    spec = layer.get("render") or {}
    kind = spec.get("type")
    stats = layer.get("stats") or {}
    if kind == "categorical":
        return _categorical(spec["classes"])
    if kind == "linear":
        stops = spec["stops"]
        return _linear([float(s[0]) for s in stops], [s[1] for s in stops])
    if kind == "linear-p2-p98":
        colors = spec["colors"]
        lo, hi = float(stats["p2"]), float(stats["p98"])
        return _linear([float(v) for v in np.linspace(lo, hi, len(colors))], colors)
    if kind == "classes":
        breaks, colors = spec["breaks"], spec["colors"]
        if len(breaks) != len(colors):
            raise ValueError(f"{layer['id']}: classes needs one break per colour")
        return _binned([float(b) for b in breaks[1:]], colors, right=False)
    if kind == "quantile":
        q = stats["quantile_breaks"]
        colors = spec["colors"]
        if len(q) != len(colors) + 1:
            raise ValueError(f"{layer['id']}: quantile_breaks must have n_classes + 1 values")
        return _binned([float(b) for b in q[1:-1]], colors, right=True)
    raise ValueError(f"{layer.get('id')}: unknown render type {kind!r}")


def legend(layer: dict) -> list[dict]:
    """Legend entries derived from the same render block (the frontend may also use layers.ts)."""
    spec = layer.get("render") or {}
    kind = spec.get("type")
    stats = layer.get("stats") or {}
    if kind == "categorical":
        return [{k: c[k] for k in ("value", "label", "color", "color_dark") if k in c} for c in spec["classes"]]
    if kind == "linear":
        return [{"value": s[0], "color": s[1]} for s in spec["stops"]]
    if kind == "linear-p2-p98":
        vals = np.linspace(float(stats["p2"]), float(stats["p98"]), len(spec["colors"]))
        return [{"value": round(float(v), 4), "color": c} for v, c in zip(vals, spec["colors"])]
    if kind == "classes":
        b = spec["breaks"]
        return [{"min": b[i], "max": b[i + 1] if i + 1 < len(b) else None, "color": c}
                for i, c in enumerate(spec["colors"])]
    if kind == "quantile":
        q = stats["quantile_breaks"]
        return [{"min": round(float(q[i]), 4), "max": round(float(q[i + 1]), 4), "color": c}
                for i, c in enumerate(spec["colors"])]
    return []
