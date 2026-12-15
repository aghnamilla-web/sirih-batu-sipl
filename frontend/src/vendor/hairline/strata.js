/**
 * Strata: three map sheets stacked on a base board, the way a WebGIS stacks
 * raster layers. The top sheet carries a 30 m pixel grid with no cell lit:
 * the layer is there, its data is not. The pointer picks a sheet; the sheets
 * above it lift away, staggered outwards from it, and it takes the bright
 * edge. One dot on the grid is the rest mark. The slider is the lift.
 *
 * The pattern: discrete items at different heights. Tweens, a stagger by
 * distance, and a hit test on each sheet's rest plane, highest first, so a
 * sheet lifting out from under the pointer cannot flip the choice.
 */
const {
  Cam, clamp, extremes, facing, fit, prism, proj, rings, seg, unproj,
  tdone, tset, tval, tween, disposer, flatDot, mk, place, pointer, put, register, solid,
} = HL;

const X1 = 128, Y1 = 96, R = 7;
// back to front: the base board, the middle sheet, the top (raster) sheet
const SHEETS = [
  { z: 0, t: 6, pad: -6, b: 1.6 },
  { z: 22, t: 2.2, pad: 0, b: 1.2 },
  { z: 48, t: 2.2, pad: 0, b: 1.2 },
];
const GX = 9, GY = 7, GS = 12.5, MARK = 2 * GX + 6;

function mount({ stage, svg, read }, value) {
  const bag = disposer();
  let lift = value;

  // fitted with every sheet above the base lifted to the slider's far end
  const C = Cam(45, 0.5, 1.8);
  fit(C, [[-6, -6, -6], [X1 + 6, Y1 + 6, -6], [X1 + 6, -6, 0], [-6, Y1 + 6, 0], [0, 0, 48 + 2.2 + 26 * 1.3]], 200, 166);
  const P = proj(C), front = facing(C);

  const g = mk("g", {}, svg);
  // guides first: dashed drops from the top sheet's outer corners to the board, behind every plate
  const guides = mk("path", { class: "nf dash" }, g);

  const sheets = SHEETS.map((s) => {
    const [ring, inner] = rings(-s.pad, -s.pad, X1 + s.pad, Y1 + s.pad, R - s.pad / 2, s.b);
    return { ...s, ring, inner, el: solid(g), z0: tween(s.z), drawn: NaN };
  });
  const top = sheets[2];
  const [ex0, ex1] = extremes(P, top.ring);

  // the raster: GX × GY cell centres on the top sheet, all dim; one is the rest mark
  const grid = mk("g", {}, g), cells = [];
  for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
    const u = (X1 - (GX - 1) * GS) / 2 + i * GS, v = (Y1 - (GY - 1) * GS) / 2 + j * GS;
    cells.push({ u, v, el: flatDot(grid, C, 0.7, "dot off") });
  }
  const restDot = cells[MARK].el;
  restDot.setAttribute("class", "dot");

  function draw(now) {
    let moving = false;
    for (const s of sheets) {
      const z = tval(s.z0, now);
      if (!tdone(s.z0, now)) moving = true;
      if (z === s.drawn) continue;
      s.drawn = z;
      put(s.el, prism(P, front, s.ring, s.inner, z, z + s.t));
    }
    const zt = top.drawn + top.t, zb = sheets[0].drawn;
    guides.setAttribute("d", [ex0, ex1].map((q) => seg(P(q.u, q.v, zb), P(q.u, q.v, zt))).join(""));
    for (const c of cells) place(c.el, P(c.u, c.v, zt));
    return moving;
  }

  const B = register(stage, (_dt, now) => draw(now));
  bag.add(B.unregister);

  /** The highest sheet whose REST plane holds the point; -1 when none does. */
  function hit([sx, sy]) {
    for (let i = sheets.length - 1; i >= 0; i--) {
      const s = sheets[i], [x, y] = unproj(C, sx, sy, s.z + s.t);
      if (x >= -s.pad - 2 && x <= X1 + s.pad + 2 && y >= -s.pad - 2 && y <= Y1 + s.pad + 2) return i;
    }
    return -1;
  }

  let act = -1;
  const caption = (a) => (a < 0 ? "rest" : a === 0 ? "dasar · 0" : `lapisan ${a} · 0`);
  function aim(a, force) {
    if (a === act && !force) return;
    const now = performance.now(), from = a >= 0 ? a : Math.max(act, 0);
    act = a;
    sheets.forEach((s, i) => {
      const up = a < 0 ? 0 : i > a ? lift : i === a && i > 0 ? lift * 0.3 : 0;
      tset(s.z0, s.z + clamp(up, 0, 26 * 1.3), now, Math.abs(i - from) * 45);
      s.el.sil.classList.toggle("hi", i === a);
    });
    restDot.setAttribute("class", a < 0 ? "dot" : "dot off");
    read.textContent = caption(a);
    B.wake();
  }

  bag.add(pointer(stage, { move: (p) => aim(hit(p)), leave: () => aim(-1) }));
  bag.add(() => svg.replaceChildren());

  return {
    set: (v) => { lift = v; if (act >= 0) aim(act, true); },
    destroy: bag.dispose,
  };
}

hairline({
  name: "strata",
  means: "Three map sheets on a board, the top one a pixel grid with nothing lit: pick a sheet and the ones above lift off.",
  rules: [1, 2, 5, 6],
  range: [8, 18, 26],
  tour: [[200, 120], [200, 214], [200, 250], null],
  mount,
});
