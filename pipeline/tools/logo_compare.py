"""Write an HTML page that shows each original logo (live text, web font) above
its outline-path conversion, plus a pixel-difference overlay.

Usage: python pipeline/tools/logo_compare.py --source "../Data WebGIS" --out <file.html>
"""
from __future__ import annotations

import argparse
import base64
import io
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    a = ap.parse_args()
    with zipfile.ZipFile(a.source / "Font" / "Bricolage_Grotesque.zip") as zf:
        vf = zf.read("BricolageGrotesque-VariableFont_opsz,wdth,wght.ttf")
    font_uri = "data:font/ttf;base64," + base64.b64encode(vf).decode()
    rows = []
    for orig in sorted((a.source / "Logo").glob("*.svg")):
        conv = ROOT / "frontend/src/assets/brand" / orig.name.lower()
        o = orig.read_text(encoding="utf-8")
        c = conv.read_text(encoding="utf-8")
        bg = "#0F172A" if "dark" in orig.name.lower() else "#FFFFFF"
        rows.append(f"""
<section style="background:{bg}">
  <h2>{orig.name}</h2>
  <div class="pair">
    <div><small>original (live text)</small><div class="box o">{o}</div></div>
    <div><small>outline paths</small><div class="box c">{c}</div></div>
    <div><small>overlay (difference)</small><div class="box ov"><div class="l">{o}</div><div class="l diff">{c}</div></div></div>
  </div>
</section>""")
    page = f"""<!doctype html><html><head><meta charset="utf-8"><title>Logo comparison</title>
<style>
@font-face {{ font-family: 'Bricolage Grotesque'; src: url({font_uri}) format('truetype');
  font-weight: 200 800; font-stretch: 75% 100%; }}
body {{ margin:0; font-family: sans-serif; }}
section {{ padding: 12px 16px; }}
h2 {{ font-size: 14px; color: #888; margin: 0 0 6px; }}
small {{ color:#888; display:block }}
.pair {{ display:flex; gap:24px; }}
.box svg {{ width: 528px; height: auto; display:block; }}
.box.ov {{ position:relative; }}
.ov .l {{ position:absolute; inset:0; }}
.ov .l:first-child {{ position:relative; }}
.diff {{ mix-blend-mode: difference; }}
</style></head><body>{''.join(rows)}</body></html>"""
    a.out.write_text(page, encoding="utf-8")
    print(a.out)


if __name__ == "__main__":
    main()
