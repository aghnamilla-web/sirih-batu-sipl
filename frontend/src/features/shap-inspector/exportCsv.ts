/**
 * CSV of the pinned points (IN-12): UTF-8 with a BOM and ";" between fields, so Excel with an Indonesian
 * locale opens it in columns. Numbers carry a decimal comma for the same reason.
 * One row per point: coordinates, desa, kecamatan, indeks, kelas, then SHAP and the physical value of each feature.
 */
import type { InspectResponse, Kontribusi } from "./types";
import { isLandCover } from "./physical";

const SEP = ";";
const EOL = "\r\n";
export const CSV_BOM = "﻿";

const num = (v: number | null | undefined, digits = 6) =>
  typeof v === "number" && Number.isFinite(v) ? String(Number(v.toFixed(digits))).replace(".", ",") : "";

const cell = (v: string) => (/[;"\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** the physical value written for a feature: point value, or the window share (0–1) for land cover */
const physical = (k: Kontribusi) => (isLandCover(k) ? k.nilai_jendela : k.nilai_titik);
const physicalUnit = (k: Kontribusi) => (isLandCover(k) ? "porsi jendela 0-1" : k.satuan);

export interface CsvPoint {
  no: number;
  data: InspectResponse;
}

export function buildCsv(points: CsvPoint[]): string {
  // feature columns in the order they first appear, so every row lines up
  const features: Kontribusi[] = [];
  for (const p of points) for (const k of p.data.shap?.kontribusi ?? []) if (!features.some((f) => f.fitur === k.fitur)) features.push(k);

  const head = [
    "no", "lat", "lon", "utm_x", "utm_y", "desa", "kecamatan", "status", "indeks", "kelas", "kelas_label", "taman_eksisting",
    ...features.map((f) => `shap_${f.fitur}`),
    ...features.map((f) => `nilai_${f.fitur} (${physicalUnit(f)})`),
  ];

  const rows = points.map(({ no, data }) => {
    const by = (fitur: string) => data.shap?.kontribusi.find((k) => k.fitur === fitur);
    return [
      String(no),
      num(data.koordinat.lat), num(data.koordinat.lon), num(data.koordinat.utm_x, 1), num(data.koordinat.utm_y, 1),
      data.admin.desa ?? "", data.admin.kecamatan ?? "", data.status,
      num(data.model?.indeks, 5), data.model ? String(data.model.kelas) : "", data.model?.kelas_label ?? "",
      data.model ? (data.model.taman_eksisting ? "ya" : "tidak") : "",
      ...features.map((f) => num(by(f.fitur)?.shap)),
      ...features.map((f) => {
        const k = by(f.fitur);
        return k ? num(physical(k), 4) : "";
      }),
    ];
  });

  return CSV_BOM + [head, ...rows].map((r) => r.map(cell).join(SEP)).join(EOL) + EOL;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(points: CsvPoint[]) {
  downloadBlob(new Blob([buildCsv(points)], { type: "text/csv;charset=utf-8" }), "sirih-batu-inspeksi.csv");
}
