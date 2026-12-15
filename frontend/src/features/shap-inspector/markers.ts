/**
 * Marker elements (IN-01, IN-11). Colours come from the marker tokens through classes, never from code.
 * - the inspect marker: a 10 px dot with a 2 px ring; grey when the pixel has no data (EC-03)
 * - pinned points: numbered 1–3
 */
export function inspectMarkerEl(): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "sb-marker";
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", "Titik yang diinspeksi");
  return el;
}

export function setMarkerNoData(el: HTMLElement, nodata: boolean) {
  el.classList.toggle("sb-marker--nodata", nodata);
  el.setAttribute("aria-label", nodata ? "Titik yang diinspeksi, tanpa data model" : "Titik yang diinspeksi");
}

export function pinMarkerEl(n: number): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "sb-pin";
  el.textContent = String(n);
  el.setAttribute("role", "img");
  el.setAttribute("aria-label", `Titik pin ${n}`);
  return el;
}
