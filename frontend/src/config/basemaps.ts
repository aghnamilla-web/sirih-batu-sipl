/** OpenFreeMap basemaps (PRD 4.3.2). "positron" is the default: a quiet, monochrome ground for the data. */
export type BasemapId = "positron" | "bright" | "dark";

export interface Basemap {
  id: BasemapId;
  label: string;
  short: string;
  style: string;
  thumbnail: string;
}

export const BASEMAPS: readonly Basemap[] = [
  { id: "positron", label: "Positron (terang)", short: "Positron", style: "https://tiles.openfreemap.org/styles/positron", thumbnail: "/images/basemap-positron.webp" },
  { id: "bright", label: "Bright (berwarna)", short: "Bright", style: "https://tiles.openfreemap.org/styles/bright", thumbnail: "/images/basemap-bright.webp" },
  { id: "dark", label: "Dark (gelap)", short: "Dark", style: "https://tiles.openfreemap.org/styles/dark", thumbnail: "/images/basemap-dark.webp" },
];

export const DEFAULT_BASEMAP: BasemapId = "positron";
export const BASEMAP_STORAGE_KEY = "sirih-batu:basemap";

export function isBasemapId(v: unknown): v is BasemapId {
  return typeof v === "string" && BASEMAPS.some((b) => b.id === v);
}

export function basemapById(id: BasemapId): Basemap {
  return BASEMAPS.find((b) => b.id === id) ?? BASEMAPS[0];
}
