/**
 * PNG of the waterfall (IN-13) at 2×, with the icon as a watermark and the point's coordinates.
 * Drawn on a canvas from the same geometry as the SVG, so the page's web fonts are used
 * (an SVG drawn into a canvas as an image cannot reach them).
 */
import iconUrl from "@/assets/brand/icon-light.svg?url";
import { cssVar } from "@/features/map-explorer/mapLayers";
import { formatCoord, formatNumber, formatShap } from "@/lib/format";
import { downloadBlob } from "./exportCsv";
import { physicalLine } from "./physical";
import type { InspectResponse } from "./types";
import { WF, waterfallModel } from "./waterfallModel";

const SCALE = 2;
const PAD = 20;
const HEAD = 52;
const FOOT = 40;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

export async function renderWaterfallPng(data: InspectResponse): Promise<Blob> {
  if (!data.shap) throw new Error("Tidak ada SHAP untuk titik ini.");
  await document.fonts?.ready;
  const m = waterfallModel(data.shap);
  const w = WF.width + PAD * 2;
  const h = HEAD + m.height + FOOT;

  const canvas = document.createElement("canvas");
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak tersedia.");
  ctx.scale(SCALE, SCALE);

  const ink = cssVar("--color-text-primary");
  const muted = cssVar("--color-text-secondary");
  const body = cssVar("--font-body");
  const mono = cssVar("--font-mono");

  ctx.fillStyle = cssVar("--color-surface-card");
  ctx.fillRect(0, 0, w, h);

  // header: what and where
  ctx.fillStyle = ink;
  ctx.font = `700 15px ${cssVar("--font-heading")}`;
  ctx.fillText("Faktor penjelas (SHAP)", PAD, PAD + 8);
  ctx.fillStyle = muted;
  ctx.font = `500 11px ${mono}`;
  const place = [data.admin.desa ? `Desa ${data.admin.desa}` : null, data.admin.kecamatan ? `Kec. ${data.admin.kecamatan}` : null].filter(Boolean).join(", ");
  ctx.fillText(`${formatCoord(data.koordinat.lat, data.koordinat.lon, 5)}   ${place}`, PAD, PAD + 26);

  ctx.save();
  ctx.translate(PAD, HEAD);
  const bx = m.x(m.base);
  const px = m.x(m.prediksi);

  ctx.strokeStyle = cssVar("--shap-base");
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(bx, WF.headH - 4);
  ctx.lineTo(bx, m.height - WF.footH + 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.font = `500 11px ${mono}`;
  ctx.fillStyle = muted;
  ctx.textAlign = "center";
  ctx.fillText(`base ${formatNumber(m.base, 3)}`, bx, 12);

  m.rows.forEach((r, i) => {
    const mid = r.y + 10;
    ctx.textAlign = "left";
    ctx.fillStyle = ink;
    ctx.font = `500 12px ${body}`;
    ctx.fillText(r.k.label, 0, mid + 4);

    ctx.fillStyle = cssVar(r.k.shap >= 0 ? "--shap-positive" : "--shap-negative");
    ctx.beginPath();
    ctx.roundRect(r.x0, mid - WF.barH / 2, r.x1 - r.x0, WF.barH, 2);
    ctx.fill();

    const next = m.rows[i + 1];
    if (next) {
      ctx.strokeStyle = cssVar("--hairline-edge");
      ctx.beginPath();
      ctx.moveTo(m.x(r.to), mid + WF.barH / 2);
      ctx.lineTo(m.x(r.to), next.y + 10 - WF.barH / 2);
      ctx.stroke();
    }

    ctx.textAlign = "right";
    ctx.fillStyle = ink;
    ctx.font = `500 12px ${mono}`;
    ctx.fillText(formatShap(r.k.shap), WF.width, mid + 4);

    ctx.textAlign = "left";
    ctx.fillStyle = muted;
    ctx.font = `400 11px ${mono}`;
    ctx.fillText(physicalLine(r.k), 0, r.y + 30);
  });

  const last = m.rows[m.rows.length - 1];
  ctx.strokeStyle = ink;
  ctx.beginPath();
  ctx.moveTo(px, last.y + 10 + WF.barH / 2);
  ctx.lineTo(px, m.height - 14);
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = ink;
  ctx.font = `600 11px ${mono}`;
  ctx.fillText(`prediksi ${formatNumber(m.prediksi, 3)}`, Math.min(Math.max(px, m.barLeft + 40), m.barRight), m.height - 2);
  ctx.restore();

  // watermark: the icon and the name, bottom right
  try {
    const icon = await loadImage(iconUrl);
    ctx.globalAlpha = 0.85;
    ctx.drawImage(icon, w - PAD - 18, h - 30, 18, 18);
    ctx.globalAlpha = 1;
  } catch {
    /* the chart is still useful without the mark */
  }
  ctx.textAlign = "right";
  ctx.fillStyle = muted;
  ctx.font = `600 11px ${body}`;
  ctx.fillText("SIRIH-BATU", w - PAD - 24, h - 17);
  ctx.textAlign = "left";
  ctx.font = `400 11px ${mono}`;
  ctx.fillText(`versi data ${data.data_version}`, PAD, h - 17);

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG gagal dibuat."))), "image/png"));
}

export async function downloadWaterfallPng(data: InspectResponse) {
  const blob = await renderWaterfallPng(data);
  const { lat, lon } = data.koordinat;
  downloadBlob(blob, `sirih-batu-shap_${lat.toFixed(5)}_${lon.toFixed(5)}.png`);
}
