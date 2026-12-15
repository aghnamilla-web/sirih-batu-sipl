/**
 * The hero maket: an isometric model of Kota Batu on a 13 × 13 board, drawn on one canvas.
 * Forested slopes at the back, terraces on the shoulders, and in the valley houses, gardens,
 * rows of beds, a pond, roads, and one bright cell: the candidate for a new park.
 *
 * Ported from the reference landing (Data WebGIS/Contoh Landing Page SIRIH BATU.html), in the
 * PRD palette: every colour is read from the --maket-* tokens (design-tokens.css, rule G-6).
 * Additions over the reference: side faces shade towards their foot, every block has a lit
 * top rim, the board casts a soft shadow, and the cell under the pointer takes an accent rim.
 * To invite the pointer: two accent rings spread from the candidate while the hero is on screen;
 * every other cell names its land use in a small tag when pointed at; the candidate's pill lifts,
 * says what a click does ("Buka di peta"), and a click on it or on the cell calls onPick.
 *
 * Each cell is painted once into its own sprite at mount and on resize; a frame only places
 * sprites. Frames run while the intro or a hover is still moving, then the loop stops.
 * Reduced motion: no intro, the hover lands at once.
 */
type Pt = [number, number];
type Ctx = CanvasRenderingContext2D;
type Kind = "hutan" | "teras" | "jalan" | "kolam" | "rumah" | "kebun" | "baris" | "taman" | "bunga" | "pohon" | "target";

interface Cell {
  i: number; j: number; h: number; t: Kind; d: number;
  l: number; lt: number;
  spr?: HTMLCanvasElement; sx: number; sy: number; w: number; hh: number;
}

const TOKENS = ["g10", "g9", "g8", "g7", "g6", "g5", "g4", "g3", "g2", "paper", "accent", "accent-hover", "accent-l", "accent-r"] as const;

/** What the hover tooltip calls each kind of cell. */
const NAME: Record<Kind, string> = {
  hutan: "Hutan lereng", teras: "Kebun teras", jalan: "Jalan", kolam: "Kolam", rumah: "Permukiman", kebun: "Kebun buah",
  baris: "Bedeng sayur", taman: "Taman eksisting", bunga: "Taman bunga", pohon: "Pepohonan", target: "Kandidat taman baru",
};
const RIPPLE_MS = 2600;
type Palette = Record<(typeof TOKENS)[number], string>;

const N = 13;
const PLAN: Record<string, Kind> = {
  "7,7": "target", "5,9": "kolam", "6,9": "kolam", "6,10": "kolam", "6,7": "bunga", "7,8": "bunga", "8,7": "baris", "7,6": "bunga",
  "6,6": "rumah", "8,8": "bunga", "8,6": "taman", "6,8": "pohon", "10,6": "rumah", "10,8": "rumah", "11,6": "kebun", "10,10": "baris",
  "11,10": "baris", "11,11": "baris", "12,11": "bunga", "12,12": "pohon", "10,7": "taman", "11,8": "rumah", "12,8": "kebun",
  "4,7": "rumah", "4,6": "kebun", "3,7": "baris", "12,9": "kebun",
};

/** A stable pseudo-random number in [0, 1) for a cell and a salt. */
const rnd = (i: number, j: number, k = 0) => {
  const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

const rgb = (hex: string) => {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
};
const alpha = (hex: string, a: number) => `rgba(${rgb(hex).join(",")},${a})`;
const mix = (a: string, b: string, t: number) => {
  const x = rgb(a), y = rgb(b);
  return `rgb(${x.map((v, k) => Math.round(v + (y[k] - v) * t)).join(",")})`;
};

function relief(i: number, j: number) {
  const g = (x: number, y: number, s: number, h: number) => h * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / s);
  return Math.round((g(0.5, 1.5, 11, 5) + g(11.5, -0.5, 9, 3.3) + g(-0.5, 11.5, 8, 2.2) + g(5, -1, 8, 1.2) + 0.28) * 4) / 4;
}

function board(): Cell[] {
  const cells: Cell[] = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const h = relief(i, j);
    let t = PLAN[`${i},${j}`];
    if (!t) {
      if ((i === 9 && j >= 3) || (j === 5 && i >= 5 && h < 1.2)) t = "jalan";
      else if (h > 1.5) t = "hutan";
      else if (h > 0.7) t = rnd(i, j) > 0.45 ? "teras" : "hutan";
      else t = (["rumah", "kebun", "baris", "taman", "baris", "pohon"] as const)[Math.floor(rnd(i, j, 1) * 6)];
    }
    const z = t === "target" ? 1.25 : t === "jalan" ? Math.min(h, 0.35) : t === "kolam" ? 0.2 : h;
    cells.push({ i, j, h: z, t, d: Math.hypot(i - 6, j - 6), l: 0, lt: 0, sx: 0, sy: 0, w: 0, hh: 0 });
  }
  return cells;
}

/** u, v inside a cell (0..1), z in cell units: the isometric point, relative to the cell's back corner. */
const pt = (a: number, u: number, v: number, z: number): Pt => [(u - v) * a, ((u + v) * a) / 2 - z * a];

function painter(C: Palette) {
  const poly = (g: Ctx, p: Pt[], f: string | CanvasGradient) => {
    g.beginPath();
    p.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = f;
    g.fill();
  };
  const plane = (g: Ctx, a: number, u0: number, v0: number, u1: number, v1: number, z: number, f: string) =>
    poly(g, [pt(a, u0, v0, z), pt(a, u1, v0, z), pt(a, u1, v1, z), pt(a, u0, v1, z)], f);
  /** A side face that darkens towards its foot. */
  const shaded = (g: Ctx, a: number, z0: number, z1: number, f: string) => {
    const gr = g.createLinearGradient(0, -z1 * a, 0, -z0 * a + a);
    gr.addColorStop(0, f);
    gr.addColorStop(1, mix(f, C.g10, 0.45));
    return gr;
  };
  const block = (g: Ctx, a: number, u0: number, v0: number, u1: number, v1: number, z0: number, z1: number, ct: string, cl: string, cr: string, fine = false) => {
    poly(g, [pt(a, u0, v1, z0), pt(a, u1, v1, z0), pt(a, u1, v1, z1), pt(a, u0, v1, z1)], fine ? shaded(g, a, z0, z1, cl) : cl);
    poly(g, [pt(a, u1, v0, z0), pt(a, u1, v1, z0), pt(a, u1, v1, z1), pt(a, u1, v0, z1)], fine ? shaded(g, a, z0, z1, cr) : cr);
    plane(g, a, u0, v0, u1, v1, z1, ct);
    if (fine) {
      // the lit rim: the two front edges of the top face
      g.strokeStyle = alpha(C.paper, 0.22);
      g.lineWidth = Math.max(1, a * 0.03);
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(...pt(a, u0, v1, z1));
      g.lineTo(...pt(a, u1, v1, z1));
      g.lineTo(...pt(a, u1, v0, z1));
      g.stroke();
    }
  };
  const shadow = (g: Ctx, x: number, y: number, r: number) => {
    g.fillStyle = alpha(C.g9, 0.34);
    g.beginPath();
    g.ellipse(x + r * 0.35, y + r * 0.1, r * 1.15, r * 0.5, 0, 0, 7);
    g.fill();
  };
  const conifer = (g: Ctx, a: number, u: number, v: number, z: number, s: number) => {
    const [x, y] = pt(a, u, v, z), w = a * 0.3 * s, h = a * 1.05 * s;
    shadow(g, x, y, w);
    for (let k = 0; k < 3; k++) {
      const b = y - h * 0.12 - k * h * 0.26, ww = w * (1 - k * 0.24), t = b - h * 0.46;
      g.beginPath(); g.moveTo(x, t); g.lineTo(x - ww, b); g.quadraticCurveTo(x, b + ww * 0.5, x + ww, b); g.closePath(); g.fillStyle = C.g5; g.fill();
      g.beginPath(); g.moveTo(x, t); g.lineTo(x + ww * 0.1, b + ww * 0.26); g.quadraticCurveTo(x + ww * 0.6, b + ww * 0.2, x + ww, b); g.closePath(); g.fillStyle = C.g8; g.fill();
      g.beginPath(); g.moveTo(x, t); g.lineTo(x - ww, b); g.lineTo(x - ww * 0.55, b + ww * 0.16); g.closePath(); g.fillStyle = C.g4; g.fill();
    }
  };
  const round = (g: Ctx, a: number, u: number, v: number, z: number, s: number, light: boolean) => {
    const [x, y] = pt(a, u, v, z), r = a * 0.27 * s, cy = y - r * 1.7;
    shadow(g, x, y, r);
    g.fillStyle = C.g9;
    g.fillRect(x - r * 0.12, y - r * 0.9, r * 0.24, r * 0.9);
    g.save();
    g.beginPath(); g.arc(x, cy, r, 0, 7); g.clip();
    g.fillStyle = light ? C.g6 : C.g7; g.fillRect(x - r, cy - r, 2 * r, 2 * r);
    g.fillStyle = light ? C.g4 : C.g5; g.beginPath(); g.arc(x - r * 0.28, cy - r * 0.25, r * 0.95, 0, 7); g.fill();
    g.fillStyle = light ? C.g3 : C.g4; g.beginPath(); g.arc(x - r * 0.42, cy - r * 0.45, r * 0.5, 0, 7); g.fill();
    g.restore();
  };
  const leaf = (g: Ctx, a: number, u: number, v: number, z: number, s: number) => {
    const [x, y] = pt(a, u, v, z), w = a * 0.25 * s, h = a * 0.95 * s;
    shadow(g, x, y, w);
    g.fillStyle = C.g4; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - w * 1.7, y - h * 0.35, x - w * 0.9, y - h * 0.8, x, y - h); g.closePath(); g.fill();
    g.fillStyle = C.g7; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + w * 1.7, y - h * 0.35, x + w * 0.9, y - h * 0.8, x, y - h); g.closePath(); g.fill();
  };
  const flower = (g: Ctx, x: number, y: number, r: number, f: string, c: string) => {
    g.fillStyle = f;
    for (let k = 0; k < 4; k++) {
      const t = (k * Math.PI) / 2 + 0.4;
      g.beginPath(); g.ellipse(x + Math.cos(t) * r * 0.62, y + Math.sin(t) * r * 0.5, r * 0.56, r * 0.46, t, 0, 7); g.fill();
    }
    g.fillStyle = c; g.beginPath(); g.arc(x, y, r * 0.3, 0, 7); g.fill();
  };
  const beds = (g: Ctx, a: number, z: number, f1: string, f2: string, n = 4) => {
    for (let k = 0; k < n; k++) {
      const v = 0.12 + (k * 0.8) / n;
      block(g, a, 0.1, v, 0.9, v + (0.46 / n) * 1.1, z, z + 0.09, f1, f2, C.g7);
    }
  };
  const house = (g: Ctx, a: number, u0: number, v0: number, u1: number, v1: number, z: number, w: number, r: number) => {
    const m = (v0 + v1) / 2, e = 0.05;
    poly(g, [pt(a, u0 + 0.15, v1, z), pt(a, u1 + 0.12, v1, z), pt(a, u1 + 0.12, v0 + 0.1, z), pt(a, u1, v0, z)], alpha(C.g9, 0.3));
    block(g, a, u0, v0, u1, v1, z, z + w, C.paper, C.paper, C.g3);
    poly(g, [pt(a, u1, v0, z + w), pt(a, u1, v1, z + w), pt(a, u1, m, z + w + r)], C.g3);
    poly(g, [pt(a, u0 - e, v0 - e, z + w), pt(a, u1 + e, v0 - e, z + w), pt(a, u1 + e, m, z + w + r), pt(a, u0 - e, m, z + w + r)], C.g5);
    poly(g, [pt(a, u0 - e, v1 + e, z + w - 0.03), pt(a, u1 + e, v1 + e, z + w - 0.03), pt(a, u1 + e, m, z + w + r), pt(a, u0 - e, m, z + w + r)], C.g6);
    const t = (u1 - u0) / 5;
    for (const k of [1, 3])
      poly(g, [pt(a, u0 + t * k, v1, z + w * 0.3), pt(a, u0 + t * (k + 1), v1, z + w * 0.3), pt(a, u0 + t * (k + 1), v1, z + w * 0.75), pt(a, u0 + t * k, v1, z + w * 0.75)], C.g7);
  };

  const faces: Record<Kind, [string, string, string]> = {
    hutan: [C.g4, C.g6, C.g7], teras: [C.g4, C.g6, C.g7], jalan: [C.g2, C.g5, C.g7], kolam: [C.g5, C.g6, C.g7],
    rumah: [C.g3, C.g5, C.g6], kebun: [C.g5, C.g6, C.g7], baris: [C.g3, C.g5, C.g6], taman: [C.g4, C.g5, C.g6],
    bunga: [C.g5, C.g6, C.g7], pohon: [C.g4, C.g5, C.g6], target: [C.accent, C["accent-l"], C["accent-r"]],
  };

  /** Paints one cell, its block and what stands on it, with the cell's back corner at the origin. */
  function cell(g: Ctx, a: number, s: Cell) {
    const { i, j, t } = s, z = s.h, [ct, cl, cr] = faces[t], p = 0.035, q = 1 - p, r = (k: number) => rnd(i, j, k + 20);
    block(g, a, p, p, q, q, -0.25, z, ct, cl, cr, true);
    if (t !== "target" && z > 0.5) {
      // terrace lines on the slopes
      g.strokeStyle = alpha(C.g9, 0.22);
      g.lineWidth = 1;
      for (let k = 0.5; k < z; k += 0.5) {
        g.beginPath(); g.moveTo(...pt(a, p, q, k - 0.1)); g.lineTo(...pt(a, q, q, k - 0.1)); g.lineTo(...pt(a, q, p, k - 0.1)); g.stroke();
      }
    }
    if (t === "hutan") {
      const n: Pt[] = r(9) > 0.5 ? [[0.3, 0.28], [0.74, 0.4], [0.34, 0.76]] : [[0.5, 0.22], [0.24, 0.62], [0.72, 0.72]];
      n.forEach(([u, v], k) => {
        const w = 0.95 + r(k) * 0.5;
        if (r(k + 5) > 0.22) conifer(g, a, u, v, z, w);
        else leaf(g, a, u, v, z, w * 0.9);
      });
    } else if (t === "teras") {
      block(g, a, p, p, 0.66, q, z, z + 0.16, C.g3, C.g5, C.g6);
      block(g, a, p, p, 0.34, q, z + 0.16, z + 0.34, C.g4, C.g5, C.g6);
      for (const v of [0.2, 0.5, 0.8]) round(g, a, 0.18, v, z + 0.34, 0.55, true);
      for (const v of [0.15, 0.38, 0.61, 0.84]) {
        const [x, y] = pt(a, 0.5, v, z + 0.16);
        g.fillStyle = C.g5; g.beginPath(); g.arc(x, y - a * 0.04, a * 0.06, 0, 7); g.fill();
      }
    } else if (t === "jalan") {
      const si = i === 9, sj = j === 5;
      g.strokeStyle = C.g4;
      g.lineWidth = a * 0.045;
      g.setLineDash([a * 0.2, a * 0.16]);
      g.beginPath();
      if (si) { g.moveTo(...pt(a, 0.5, 0, z)); g.lineTo(...pt(a, 0.5, 1, z)); }
      if (sj) { g.moveTo(...pt(a, 0, 0.5, z)); g.lineTo(...pt(a, 1, 0.5, z)); }
      g.stroke();
      g.setLineDash([]);
      if (!(si && sj) && (i + j) % 3 === 0) round(g, a, si ? 0.14 : 0.5, si ? 0.5 : 0.14, z, 0.6, false);
    } else if (t === "kolam") {
      plane(g, a, 0.1, 0.1, 0.9, 0.9, z + 0.005, C.g2);
      g.strokeStyle = C.g4;
      g.lineWidth = 1.3;
      for (const v of [0.35, 0.6]) { g.beginPath(); g.moveTo(...pt(a, 0.25, v, z)); g.lineTo(...pt(a, 0.6 + r(1) * 0.2, v, z)); g.stroke(); }
      const [x, y] = pt(a, 0.7, 0.28, z);
      flower(g, x, y, a * 0.1, C.paper, C.accent);
      round(g, a, 0.12, 0.88, z, 0.5, true);
    } else if (t === "rumah") {
      if (r(1) > 0.5) { house(g, a, 0.2, 0.14, 0.82, 0.6, z, 0.36, 0.26); round(g, a, 0.25, 0.84, z, 0.62, false); round(g, a, 0.72, 0.86, z, 0.5, true); }
      else { round(g, a, 0.3, 0.16, z, 0.75, false); house(g, a, 0.14, 0.36, 0.6, 0.86, z, 0.5, 0.28); round(g, a, 0.84, 0.6, z, 0.6, true); }
    } else if (t === "kebun") {
      for (const u of [0.2, 0.5, 0.8]) for (const v of [0.2, 0.5, 0.8]) round(g, a, u, v, z, 0.56, true);
    } else if (t === "baris") {
      beds(g, a, z, C.g5, C.g6, 4);
    } else if (t === "bunga") {
      beds(g, a, z, C.g4, C.g6, 3);
      for (let k = 0; k < 3; k++) for (let m = 0; m < 4; m++) {
        const [x, y] = pt(a, 0.18 + m * 0.21, 0.2 + k * 0.265, z + 0.12);
        flower(g, x, y, a * 0.088, (k + m) % 3 ? C.paper : C.accent, (k + m) % 3 ? C.accent : C.g8);
      }
    } else if (t === "taman") {
      plane(g, a, p, 0.44, q, 0.58, z, C.g2);
      const [x, y] = pt(a, 0.5, 0.51, z);
      g.fillStyle = C.g2; g.beginPath(); g.ellipse(x, y, a * 0.34, a * 0.17, 0, 0, 7); g.fill();
      g.fillStyle = C.g5; g.beginPath(); g.ellipse(x, y, a * 0.2, a * 0.1, 0, 0, 7); g.fill();
      flower(g, x, y - a * 0.03, a * 0.11, C.paper, C.accent);
      round(g, a, 0.22, 0.22, z, 0.8, false); leaf(g, a, 0.78, 0.22, z, 0.7); round(g, a, 0.22, 0.78, z, 0.62, true); round(g, a, 0.8, 0.8, z, 0.5, false);
    } else if (t === "pohon") {
      round(g, a, 0.35, 0.35, z, 1.25, false); leaf(g, a, 0.76, 0.4, z, 0.85); round(g, a, 0.45, 0.8, z, 0.7, true);
    } else if (t === "target") {
      plane(g, a, 0.13, 0.13, 0.87, 0.87, z, C.g5);
      plane(g, a, 0.43, 0.13, 0.57, 0.87, z, C.accent);
      plane(g, a, 0.13, 0.43, 0.87, 0.57, z, C.accent);
      round(g, a, 0.26, 0.26, z, 0.85, true); leaf(g, a, 0.76, 0.26, z, 0.8); round(g, a, 0.26, 0.76, z, 0.7, true);
      const [x, y] = pt(a, 0.73, 0.73, z + 0.06);
      flower(g, x, y, a * 0.15, C.paper, C.accent);
    }
  }

  return { poly, flower, cell };
}

export interface MaketOptions {
  /** The pill over the candidate cell. */
  label: string;
  /** CSS font family for the pill. */
  font: string;
  /** The pill's words while the pointer is on the candidate: what a click does. */
  action: string;
  /** Called when the candidate cell or its pill is clicked. */
  onPick?: () => void;
}

/** Mounts the maket on a canvas. The canvas's palette comes from the --maket-* tokens in scope. Returns the tear-down. */
export function mountMaket(cv: HTMLCanvasElement, { label, font, action, onPick }: MaketOptions): () => void {
  const cx = typeof ResizeObserver === "undefined" ? null : cv.getContext("2d");
  if (!cx) return () => undefined;

  const css = getComputedStyle(cv);
  const C = Object.fromEntries(TOKENS.map((k) => [k, css.getPropertyValue(`--maket-${k}`).trim()])) as Palette;
  const P = painter(C);
  const sel = board();
  const target = sel.find((s) => s.t === "target")!;
  const motion = !matchMedia("(prefers-reduced-motion: reduce)").matches;

  let A = 34, ox = 0, oy = 0, dpr = 1, hov: Cell | null = null, raf = 0, onPill = false, seen = true;
  /** The candidate pill's box on screen, from the last frame, for the hit test. */
  const pill = { x: 0, y: 0, w: 0, h: 0 };
  const start = document.hidden ? -1e5 : performance.now();
  const hot = () => onPill || hov === target;

  /** A rounded label with a small pointer under it, centred on x, its pointer tip at y. */
  function tag(text: string, x: number, y: number, size: number, fill: string, ink: string, weight = 600, edge?: string) {
    const g = cx!;
    g.font = `${weight} ${size}px ${font}`;
    const w = g.measureText(text).width + size * 1.6, h = size * 2.1, top = y - h - size * 0.45;
    g.save();
    g.shadowColor = alpha(C.g10, 0.45);
    g.shadowBlur = size * 0.9;
    g.shadowOffsetY = size * 0.25;
    g.fillStyle = fill;
    g.beginPath(); g.roundRect(x - w / 2, top, w, h, h / 2); g.fill();
    g.restore();
    if (edge) {
      // a light outline, so the pill parts from the greens behind it
      g.strokeStyle = edge; g.lineWidth = 2;
      g.beginPath(); g.roundRect(x - w / 2 - 1, top - 1, w + 2, h + 2, h / 2 + 1); g.stroke();
    }
    g.fillStyle = fill;
    g.beginPath(); g.moveTo(x - size * 0.45, top + h - 1); g.lineTo(x, y); g.lineTo(x + size * 0.45, top + h - 1); g.closePath(); g.fill();
    g.fillStyle = ink; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, x, top + h / 2 + 1);
    return { x: x - w / 2, y: top, w, h };
  }

  const ease = (t: number) => 1 - (1 - t) ** 3;
  const corner = (o: number, z: number): Pt[] => [pt(A, -o, -o, z), pt(A, N + o, -o, z), pt(A, N + o, N + o, z), pt(A, -o, N + o, z)];

  /** Stems and blooms rising from a cell the pointer is on, t from 0 to 1. */
  function sprout(x: number, y: number, t: number) {
    for (const [dx, h, r] of [[-0.26, 0.62, 0.15], [0.24, 0.72, 0.15], [0, 1.05, 0.2]]) {
      const k = Math.min(1, t * 1.15), X = x + dx * A, Y = y + Math.abs(dx) * A * 0.1, H = h * A * k;
      cx!.strokeStyle = C.paper;
      cx!.lineWidth = Math.max(1.5, A * 0.05);
      cx!.beginPath(); cx!.moveTo(X * 0.4 + x * 0.6, Y); cx!.quadraticCurveTo(X, Y - H * 0.4, X, Y - H); cx!.stroke();
      cx!.fillStyle = C.g3;
      cx!.beginPath(); cx!.ellipse(X + A * 0.09 * k, Y - H * 0.45, A * 0.11 * k, A * 0.05 * k, -0.6, 0, 7); cx!.fill();
      P.flower(cx!, X, Y - H, A * r * k * 1.15, C.accent, C.g8);
    }
  }

  function frame(now: number) {
    raf = 0;
    if (!sel[0].spr) return;
    const g = cx!;
    let more = false;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    const e = now - start;

    // the board: a soft shadow on the ground, a dark foot, a top slab with a fine rim
    g.globalAlpha = motion ? Math.min(1, e / 300) : 1;
    g.save();
    g.translate(ox, oy);
    g.lineJoin = "round";
    {
      const [x0, y0] = pt(A, N / 2, N / 2, -1.1);
      g.fillStyle = alpha(C.g10, 0.35);
      g.beginPath(); g.ellipse(x0, y0, A * N * 1.02, A * N * 0.48, 0, 0, 7); g.fill();
    }
    const o = 0.45;
    P.poly(g, [pt(A, -o, N + o, -0.25), pt(A, N + o, N + o, -0.25), pt(A, N + o, -o, -0.25), pt(A, N + o, -o, -0.75), pt(A, N + o, N + o, -0.75), pt(A, -o, N + o, -0.75)], C.g10);
    g.strokeStyle = C.g10; g.lineWidth = A * 0.3; g.stroke();
    P.poly(g, corner(o, -0.25), C.g9);
    g.strokeStyle = C.g9; g.lineWidth = A * 0.3; g.stroke();
    g.strokeStyle = alpha(C.paper, 0.12); g.lineWidth = 1;
    g.beginPath(); const rim = corner(o + 0.18, -0.25); g.moveTo(...rim[3]); g.lineTo(...rim[2]); g.lineTo(...rim[1]); g.stroke();
    g.restore();
    g.globalAlpha = 1;

    for (const s of sel) {
      const t = motion ? Math.min(1, Math.max(0, (e - s.d * 70) / 520)) : 1;
      if (t < 1) more = true;
      if (!t) continue;
      const b = s.lt - s.l;
      if (Math.abs(b) > 0.01) { s.l += b * (motion ? 0.2 : 1); more = true; } else s.l = s.lt;
      const k = ease(t), [x, y] = pt(A, s.i, s.j, 0), X = ox + x, Y = oy + y + (1 - k) * A * 2.2 - s.l * A * 0.42;
      g.globalAlpha = Math.min(1, t * 2);
      g.drawImage(s.spr!, X - s.sx, Y - s.sy, s.w, s.hh);
      if (s === hov && s.l > 0.05) {
        // the accent rim on the top face of the cell under the pointer
        g.strokeStyle = C.accent; g.lineWidth = 1.5; g.globalAlpha = Math.min(1, s.l * 1.5);
        g.beginPath();
        [pt(A, 0.035, 0.035, s.h), pt(A, 0.965, 0.035, s.h), pt(A, 0.965, 0.965, s.h), pt(A, 0.035, 0.965, s.h)].forEach(([px, py], n) =>
          n ? g.lineTo(X + px, Y + py) : g.moveTo(X + px, Y + py));
        g.closePath(); g.stroke();
      }
      g.globalAlpha = 1;
      if (s === target && e > 1400 && !hot()) {
        // the call: two rings spreading from the candidate's top face, half a beat apart
        if (motion && seen) more = true;
        for (const phase of motion ? [0, 0.5] : [0.35]) {
          const p = ((e / RIPPLE_MS + phase) % 1), r = 0.5 + p * 1.6;
          g.strokeStyle = C.accent;
          g.lineWidth = Math.max(2, A * 0.09);
          g.globalAlpha = (1 - p) ** 1.4;
          g.beginPath();
          [pt(A, 0.5 - r, 0.5 - r, s.h), pt(A, 0.5 + r, 0.5 - r, s.h), pt(A, 0.5 + r, 0.5 + r, s.h), pt(A, 0.5 - r, 0.5 + r, s.h)].forEach(([px, py], n) =>
            n ? g.lineTo(X + px, Y + py) : g.moveTo(X + px, Y + py));
          g.closePath(); g.stroke();
        }
        g.globalAlpha = 1;
      }
      if (s.l > 0.02) sprout(X, Y + A * 0.62 - s.h * A, s.l);
    }

    const f = Math.max(14, Math.min(17, A * 0.44));
    // the candidate's pill: a leader from the cell up to it; on hover it lifts and says what a click does
    if (!motion || e > 900) {
      const [x, y] = pt(A, target.i + 0.5, target.j + 0.5, target.h), X = ox + x, Y = oy + y - target.l * A * 0.42;
      const lift = target.l * A * 0.35;
      g.globalAlpha = motion ? Math.min(1, (e - 900) / 250) : 1;
      if (motion && e < 1200) more = true;
      const tip = Y - A * 2.6 - lift;
      g.strokeStyle = C.accent; g.lineWidth = 2;
      g.beginPath(); g.moveTo(X, Y - A * 0.1); g.lineTo(X, tip); g.stroke();
      g.fillStyle = C.accent;
      g.beginPath(); g.arc(X, Y - A * 0.1, 4, 0, 7); g.fill();
      const on = hot();
      Object.assign(pill, tag(on ? `${action}  →` : label, X, tip, f * 1.15, on ? C["accent-hover"] : C.accent, C.g9, 650, C.paper));
      g.globalAlpha = 1;
    }

    // what the pointer is on, for every other cell: a small paper tag over it
    if (hov && hov !== target && hov.l > 0.05) {
      const [x, y] = pt(A, hov.i + 0.5, hov.j + 0.5, hov.h), X = ox + x, Y = oy + y - hov.l * A * 0.42;
      g.globalAlpha = Math.min(1, hov.l * 1.4);
      tag(NAME[hov.t], X, Y - A * 1.35, f * 0.86, C.paper, C.g9, 600);
      g.globalAlpha = 1;
    }
    if (more) ask();
  }
  const ask = () => { if (!raf) raf = requestAnimationFrame(frame); };

  function measure() {
    const b = cv.getBoundingClientRect(), w = b.width, h = b.height;
    if (!w || !h) return;
    dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    // Fit the whole model: across, the board with its rim and shadow is 2N + 2.6 cells wide;
    // down, it runs from the tallest trees on the back slope (6.2 cells over the back corner)
    // to the foot of the board (N + 1.1 below it).
    const TOP = 6.2, SPAN = N + 1.1 + TOP;
    A = Math.min(w / (2 * N + 2.6), h / SPAN);
    ox = w / 2;
    oy = (h - SPAN * A) / 2 + TOP * A;
    const L = Math.ceil(2 * A + A * 0.8), T = A * 1.9;
    for (const s of sel) {
      const c = (s.spr ??= document.createElement("canvas")), H = Math.ceil(s.h * A + T + A * 1.5);
      c.width = Math.ceil(L * dpr); c.height = Math.ceil(H * dpr);
      s.sx = L / 2; s.sy = s.h * A + T; s.w = L; s.hh = H;
      const g = c.getContext("2d");
      if (!g) continue;
      g.scale(dpr, dpr);
      g.translate(s.sx, s.sy);
      P.cell(g, A, s);
    }
    ask();
  }

  /** The cell whose rest pose holds the point, nearest the viewer first. */
  function find(mx: number, my: number) {
    for (let k = sel.length - 1; k >= 0; k--) {
      const s = sel[k], x = mx - ox - (s.i - s.j) * A, y = my - oy - ((s.i + s.j) * A) / 2 + s.h * A;
      if (Math.abs(x) < A && y > Math.abs(x) / 2 && y < A - Math.abs(x) / 2 + s.h * A) return s;
    }
    return null;
  }
  function aim(s: Cell | null, overPill: boolean) {
    if (s === hov && overPill === onPill) return;
    // the pill belongs to the candidate: pointing at it lifts the candidate cell
    const want = overPill ? target : s;
    if (hov && hov !== want) hov.lt = 0;
    hov = want;
    onPill = overPill;
    if (want) want.lt = 1;
    cv.style.cursor = hot() && onPick ? "pointer" : want ? "crosshair" : "";
    ask();
  }
  const local = (e: PointerEvent) => {
    const b = cv.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as const;
  };
  const inPill = (x: number, y: number) => x >= pill.x && x <= pill.x + pill.w && y >= pill.y && y <= pill.y + pill.h + 8;
  const onMove = (e: PointerEvent) => {
    const [x, y] = local(e);
    aim(find(x, y), inPill(x, y));
  };
  const onClick = (e: MouseEvent) => {
    const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    if (onPick && (inPill(x, y) || find(x, y) === target)) onPick();
  };
  const onLeave = () => aim(null, false);

  cv.addEventListener("pointermove", onMove);
  cv.addEventListener("pointerdown", onMove);
  cv.addEventListener("pointerleave", onLeave);
  cv.addEventListener("click", onClick);
  const ro = new ResizeObserver(measure);
  ro.observe(cv);
  // the ripple only runs while the hero is on screen
  const io = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([en]) => {
    seen = en.isIntersecting;
    if (seen) ask();
  });
  io?.observe(cv);
  let alive = true;
  document.fonts?.ready.then(() => { if (alive) ask(); });

  return () => {
    alive = false;
    ro.disconnect();
    io?.disconnect();
    cv.removeEventListener("pointermove", onMove);
    cv.removeEventListener("pointerdown", onMove);
    cv.removeEventListener("pointerleave", onLeave);
    cv.removeEventListener("click", onClick);
    if (raf) cancelAnimationFrame(raf);
  };
}

/** The contour rings behind the hero copy, as SVG path data, in a 1440 × 860 box. */
export function contours(cx: number, cy: number, n: number, gap: number, seed: number) {
  const out: Array<{ d: string; major: boolean }> = [];
  for (let k = 1; k <= n; k++) {
    let d = "";
    for (let t = 0; t <= 72; t++) {
      const a = (t / 72) * Math.PI * 2;
      const r = k * gap * (1 + 0.16 * Math.sin(a * 2 + seed) + 0.09 * Math.sin(a * 3 + seed * 2 + k * 0.12) + 0.05 * Math.sin(a * 5 + k * 0.2));
      d += (t ? "L" : "M") + (cx + Math.cos(a) * r * 1.35).toFixed(1) + " " + (cy + Math.sin(a) * r).toFixed(1);
    }
    out.push({ d: d + "Z", major: k % 4 === 0 });
  }
  return out;
}
