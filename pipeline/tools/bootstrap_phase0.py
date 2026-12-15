"""Phase 0 bootstrap: fill data/raw/, research/ and the frontend brand assets.

Usage (from the repository root):
    python pipeline/tools/bootstrap_phase0.py --source "../Data WebGIS"

Steps (PRD section 7, Phase 0):
  * copy the source data into data/raw/ (sub-folder map of PRD section 2.6)
  * copy the notebooks into research/
  * extract the fonts, instance/subset them to Latin + Latin Extended, write woff2
  * copy the logo SVGs and convert every <text> element into outline paths
  * convert the park photos to 1600 px webp

The script is idempotent. It never writes into the source folder.
"""
from __future__ import annotations

import argparse
import html
import io
import re
import shutil
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

RAW_MAP = {
    "x": [
        "00. Data Variabel Analisis/X/Elevasi.tif",
        "00. Data Variabel Analisis/X/Slope.tif",
        "00. Data Variabel Analisis/X/LandCover_447x762.tif",
        "00. Data Variabel Analisis/X/NDVI.tif",
        "00. Data Variabel Analisis/X/PD.tif",
        "00. Data Variabel Analisis/X/Jarak ke Jaringan Jalan.tif",
    ],
    "y": ["00. Data Variabel Analisis/Y/TamanEks.tif"],
    "model_output": [
        "02. Output CNN Model/CNN_Indeks_Kesesuaian_Taman.tif",
        "02. Output CNN Model/CNN_Indeks_Kesesuaian_Taman.tif.aux.xml",
        "02. Output CNN Model/CNN_Kelas_Kesesuaian_Taman.tif",
        "02. Output CNN Model/CNN_Kelas_Kesesuaian_Taman.tif.aux.xml",
    ],
    "paket_siap_shap": [
        "02. Output CNN Model/paket_siap_shap/cnn_taman_model.keras",
        "02. Output CNN Model/paket_siap_shap/feature_scaler.pkl",
        "02. Output CNN Model/paket_siap_shap/shap_input_tensors.npz",
        "02. Output CNN Model/paket_siap_shap/shap_metadata.json",
    ],
    "admin": [
        "03. Batas Administrasi GeoJSON/Administrasi Kecamatan.geojson",
        "03. Batas Administrasi GeoJSON/Administrasi Kecamatan.qmd",
        "03. Batas Administrasi GeoJSON/Administrasi Desa.geojson",
        "03. Batas Administrasi GeoJSON/Administrasi Desa.qmd",
    ],
}

NOTEBOOKS = [
    "01. Script CNN dan SHAP/CNN_Taman.ipynb",
    "01. Script CNN dan SHAP/SHAP_Taman.ipynb",
]

# (zip, member inside zip, output stem, css family, weight, variable-axis location or None)
FONTS = [
    ("Bricolage_Grotesque.zip", "BricolageGrotesque-VariableFont_opsz,wdth,wght.ttf",
     "bricolage-grotesque-800", "Bricolage Grotesque", 800, {"wght": 800, "wdth": 100, "opsz": 48}),
    ("Plus_Jakarta_Sans.zip", "static/PlusJakartaSans-SemiBold.ttf",
     "plus-jakarta-sans-600", "Plus Jakarta Sans", 600, None),
    ("Plus_Jakarta_Sans.zip", "static/PlusJakartaSans-Bold.ttf",
     "plus-jakarta-sans-700", "Plus Jakarta Sans", 700, None),
    ("Inter.zip", "static/Inter_18pt-Regular.ttf", "inter-400", "Inter", 400, None),
    ("Inter.zip", "static/Inter_18pt-Medium.ttf", "inter-500", "Inter", 500, None),
    ("Inter.zip", "static/Inter_18pt-SemiBold.ttf", "inter-600", "Inter", 600, None),
    ("JetBrains_Mono.zip", "static/JetBrainsMono-Medium.ttf", "jetbrains-mono-500", "JetBrains Mono", 500, None),
]

# Latin (Basic + Latin-1 Supplement) + Latin Extended-A/B + common punctuation/symbols.
UNICODE_RANGE_CSS = (
    "U+0000-024F, U+0259, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0300-0301, U+0303-0304, "
    "U+0308-0309, U+0323, U+0329, U+1E00-1EFF, U+2000-206F, U+2070-209F, U+20A0-20CF, "
    "U+2113, U+2122, U+2190-21FF, U+2212, U+2215, U+FEFF, U+FFFD"
)


def _unicodes() -> list[int]:
    out: list[int] = []
    for part in UNICODE_RANGE_CSS.split(","):
        part = part.strip().removeprefix("U+")
        if "-" in part:
            a, b = part.split("-")
            out.extend(range(int(a, 16), int(b, 16) + 1))
        else:
            out.append(int(part, 16))
    return out


# --------------------------------------------------------------------------- data
def copy_raw(src: Path) -> list[Path]:
    written = []
    for sub, files in RAW_MAP.items():
        dst_dir = ROOT / "data" / "raw" / sub
        dst_dir.mkdir(parents=True, exist_ok=True)
        for rel in files:
            s = src / rel
            d = dst_dir / s.name
            if not d.exists() or d.stat().st_size != s.stat().st_size:
                shutil.copy2(s, d)
            written.append(d)
    rdir = ROOT / "research"
    rdir.mkdir(exist_ok=True)
    for rel in NOTEBOOKS:
        s = src / rel
        d = rdir / s.name
        if not d.exists() or d.stat().st_size != s.stat().st_size:
            shutil.copy2(s, d)
        written.append(d)
    return written


# --------------------------------------------------------------------------- fonts
def build_fonts(src: Path) -> list[Path]:
    from fontTools.subset import Options, Subsetter
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    out_dir = ROOT / "frontend" / "public" / "fonts"
    out_dir.mkdir(parents=True, exist_ok=True)
    unicodes = _unicodes()
    css = [
        "/* Generated by pipeline/tools/bootstrap_phase0.py — do not edit by hand. */",
        "/* Subset: Latin + Latin Extended. Source: Data WebGIS/Font/*.zip (SIL OFL 1.1). */",
        "",
    ]
    written = []
    for zname, member, stem, family, weight, axes in FONTS:
        with zipfile.ZipFile(src / "Font" / zname) as zf:
            font = TTFont(io.BytesIO(zf.read(member)))
        if axes is not None:
            font = instancer.instantiateVariableFont(font, axes)
        opts = Options()
        opts.flavor = "woff2"
        opts.layout_features = ["*"]
        opts.name_IDs = ["*"]
        opts.notdef_outline = True
        opts.hinting = False
        sub = Subsetter(opts)
        sub.populate(unicodes=unicodes)
        sub.subset(font)
        dst = out_dir / f"{stem}.woff2"
        font.flavor = "woff2"
        font.save(dst)
        written.append(dst)
        css += [
            "@font-face {",
            f"  font-family: \"{family}\";",
            "  font-style: normal;",
            f"  font-weight: {weight};",
            "  font-display: swap;",
            f"  src: url(\"/fonts/{stem}.woff2\") format(\"woff2\");",
            f"  unicode-range: {UNICODE_RANGE_CSS};",
            "}",
            "",
        ]
    styles = ROOT / "frontend" / "src" / "styles"
    styles.mkdir(parents=True, exist_ok=True)
    (styles / "fonts.css").write_text("\n".join(css), encoding="utf-8")
    written.append(styles / "fonts.css")
    return written


# --------------------------------------------------------------------------- logos
TEXT_RE = re.compile(r"<text\b([^>]*)>(.*?)</text>", re.S)
ATTR_RE = re.compile(r'([\w-]+)="([^"]*)"')


class _PathPen:
    """Record glyph outlines as SVG path data, in font units, y-up."""

    def __init__(self, dx: float, scale: float, x0: float, y0: float):
        self.parts: list[str] = []
        self.dx, self.s, self.x0, self.y0 = dx, scale, x0, y0

    def _p(self, pt):
        x = self.x0 + (self.dx + pt[0]) * self.s
        y = self.y0 - pt[1] * self.s
        return f"{x:.2f} {y:.2f}"

    def moveTo(self, pt):
        self.parts.append("M" + self._p(pt))

    def lineTo(self, pt):
        self.parts.append("L" + self._p(pt))

    def curveTo(self, *pts):
        self.parts.append("C" + " ".join(self._p(p) for p in pts))

    def qCurveTo(self, *pts):
        # Expand implied on-curve points into explicit quadratic segments.
        from fontTools.pens.basePen import decomposeQuadraticSegment

        if pts[-1] is None:  # closed contour of off-curve points only (rare)
            pts = pts[:-1]
        for a, b in decomposeQuadraticSegment(list(pts)):
            self.parts.append("Q" + self._p(a) + " " + self._p(b))

    def closePath(self):
        self.parts.append("Z")

    endPath = closePath

    def addComponent(self, *a, **k):  # glyphs are decomposed by the caller
        raise NotImplementedError


def _text_to_path(font_bytes: bytes, attrs: dict[str, str], text: str) -> str:
    import uharfbuzz as hb
    from fontTools.pens.recordingPen import DecomposingRecordingPen
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    size = float(attrs["font-size"])
    weight = float(attrs.get("font-weight", 400))
    spacing = float(attrs.get("letter-spacing", 0))
    x, y = float(attrs["x"]), float(attrs["y"])
    anchor = attrs.get("text-anchor", "start")

    # Browser default: font-optical-sizing:auto -> opsz = font size in px (clamped to font range).
    vf = TTFont(io.BytesIO(font_bytes))
    lo, hi = next((a.minValue, a.maxValue) for a in vf["fvar"].axes if a.axisTag == "opsz")
    loc = {"wght": weight, "wdth": 100, "opsz": max(lo, min(hi, size))}
    inst = instancer.instantiateVariableFont(vf, loc)
    buf = io.BytesIO()
    inst.save(buf)
    data = buf.getvalue()

    hbfont = hb.Font(hb.Face(data))
    hb_buf = hb.Buffer()
    hb_buf.add_str(text)
    hb_buf.guess_segment_properties()
    hb.shape(hbfont, hb_buf, {"kern": True, "liga": False})
    upem = inst["head"].unitsPerEm
    scale = size / upem
    spacing_units = spacing / scale

    total = sum(p.x_advance for p in hb_buf.glyph_positions) + spacing_units * len(text)
    if anchor == "end":
        x0 = x - total * scale
    elif anchor == "middle":
        x0 = x - total * scale / 2
    else:
        x0 = x

    glyph_set = inst.getGlyphSet()
    order = inst.getGlyphOrder()
    parts: list[str] = []
    pen_x = 0.0
    for info, pos in zip(hb_buf.glyph_infos, hb_buf.glyph_positions):
        name = order[info.codepoint]
        rec = DecomposingRecordingPen(glyph_set)
        glyph_set[name].draw(rec)
        pen = _PathPen(pen_x + pos.x_offset, scale, x0, y)
        rec.replay(pen)
        parts.extend(pen.parts)
        pen_x += pos.x_advance + spacing_units
    return "".join(parts)


def build_logos(src: Path) -> list[Path]:
    with zipfile.ZipFile(src / "Font" / "Bricolage_Grotesque.zip") as zf:
        vf_bytes = zf.read("BricolageGrotesque-VariableFont_opsz,wdth,wght.ttf")
    dst_dir = ROOT / "frontend" / "src" / "assets" / "brand"
    dst_dir.mkdir(parents=True, exist_ok=True)
    written = []
    for svg in sorted((src / "Logo").glob("*.svg")):
        raw = svg.read_text(encoding="utf-8")

        def repl(m: re.Match) -> str:
            attrs = dict(ATTR_RE.findall(m.group(1)))
            text = html.unescape(m.group(2)).strip()
            d = _text_to_path(vf_bytes, attrs, text)
            return f'<path fill="{attrs["fill"]}" aria-label="{html.escape(text)}" d="{d}" />'

        out = TEXT_RE.sub(repl, raw)
        assert "<text" not in out, svg.name
        # Keep the original file names, but lower-case (wordmark-*.svg in PRD 2.6).
        dst = dst_dir / svg.name.lower()
        dst.write_text(out, encoding="utf-8")
        written.append(dst)
    return written


# --------------------------------------------------------------------------- photos
def build_photos(src: Path) -> list[Path]:
    from PIL import Image, ImageOps

    out_dir = ROOT / "frontend" / "public" / "images"
    out_dir.mkdir(parents=True, exist_ok=True)
    written = []
    for i in range(1, 5):
        s = src / "Stock Images" / f"park {i}.jpeg"
        im = ImageOps.exif_transpose(Image.open(s)).convert("RGB")
        # PRD asks for 1600 px. The sources are only 736 px wide, so the width is
        # capped at 1600 px and never upscaled (upscaling adds bytes, not detail).
        if im.width > 1600:
            h = round(im.height * 1600 / im.width)
            im = im.resize((1600, h), Image.LANCZOS)
        d = out_dir / f"park-{i}.webp"
        im.save(d, "WEBP", quality=80, method=6)
        written.append(d)
    # "batu sigil.jpeg" is intentionally NOT copied (PRD 3.4 rule 6).
    return written


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", required=True, type=Path, help='Path to "Data WebGIS/"')
    args = ap.parse_args(argv)
    src = args.source.resolve()
    if not (src / "Logo").is_dir():
        print(f"error: {src} is not the 'Data WebGIS' folder", file=sys.stderr)
        return 1
    for step in (copy_raw, build_fonts, build_logos, build_photos):
        files = step(src)
        print(f"[{step.__name__}]")
        for f in files:
            print(f"  {f.relative_to(ROOT).as_posix():70s} {f.stat().st_size:>10,d} B")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
