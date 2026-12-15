/**
 * Loads a Hairline figure (kernel + figure source, both unchanged) and mounts
 * it on a host element. kernel.js defines `var HL`; a figure file reads `HL`
 * and ends by calling `hairline({...})`. Both run in one function scope here,
 * with `hairline` bound to a collector, so neither file is edited.
 *
 * Palette: the kernel reads --hairline-{plate,hi,edge,mid,lo}, which
 * design-tokens.css sets from the brand tokens.
 */
import kernelSrc from "./kernel.js?raw";
import strataSrc from "./strata.js?raw";

interface Read { textContent: string | null }
interface Handle { set(value: number): void; destroy(): void }
export interface FigureDef {
  name: string;
  means: string;
  range: [number, number, number];
  mount(ctx: { stage: HTMLElement; svg: SVGSVGElement; read: Read }, value: number): Handle;
}
interface Kernel {
  inject(root: Document): void;
  mk(tag: string, attrs: Record<string, string>, parent: Element): SVGSVGElement;
}

const SOURCES = { strata: strataSrc } as const;
export type FigureName = keyof typeof SOURCES;

const cache = new Map<FigureName, { HL: Kernel; def: FigureDef }>();

function load(name: FigureName) {
  const hit = cache.get(name);
  if (hit) return hit;
  let def: FigureDef | null = null;
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const HL = new Function("hairline", `${kernelSrc}\n;${SOURCES[name]}\n;return HL;`)((d: FigureDef) => {
    def = d;
  }) as Kernel;
  if (!def) throw new Error(`hairline: figure "${name}" did not register`);
  const entry = { HL, def: def as FigureDef };
  cache.set(name, entry);
  return entry;
}

/** Mounts the figure in `host` at the middle of its range. Returns the tear-down. */
export function mountFigure(host: HTMLElement, name: FigureName, onRead?: (text: string) => void): () => void {
  const { HL, def } = load(name);
  HL.inject(document);
  host.setAttribute("data-hairline", def.name);
  const svg = HL.mk("svg", { viewBox: "0 0 400 320", "aria-hidden": "true" }, host);
  let text: string | null = null;
  const read: Read = {
    get textContent() { return text; },
    set textContent(v) { text = v == null ? "" : String(v); onRead?.(text); },
  };
  const handle = def.mount({ stage: host, svg, read }, def.range[1]);
  return () => {
    handle.destroy();
    svg.remove();
  };
}

export function figureMeaning(name: FigureName): string {
  return load(name).def.means;
}
