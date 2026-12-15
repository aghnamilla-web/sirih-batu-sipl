// frontend/src/features/shap-inspector/types.ts
// Mirrors backend/app/schemas/inspect.py (PRD 2.4.4). Field names are the API's own.

export type InspectStatus = "OK" | "NODATA" | "OUTSIDE_STUDY_AREA";
export type KelasId = 1 | 2 | 3 | 4;
export type KelasLabel = "Tidak Sesuai" | "Kurang Sesuai" | "Cukup Sesuai" | "Sangat Sesuai";

export interface Kontribusi {
  fitur: string;                       // "Slope"
  label: string;                       // "Kemiringan Lereng"
  shap: number;                        // +0.214
  nilai_titik: number | null;          // centre pixel value (original scale); null for LC channels
  nilai_jendela: number;               // 15×15 window mean (LC = share 0–1)
  satuan: string;                      // "°", "m", "mdpl", "%"
  arah: "menaikkan" | "menurunkan";
}

export interface InspectResponse {
  status: InspectStatus;
  reason?: string | null;
  koordinat: { lat: number; lon: number; utm_x: number; utm_y: number; row: number | null; col: number | null };
  admin: { desa: string | null; kecamatan: string | null };
  model?: {
    indeks: number;                    // 0–1, band 1
    kelas: KelasId;
    kelas_label: KelasLabel;
    taman_eksisting: boolean;
  } | null;
  shap?: {
    base_value: number;
    prediksi: number;
    sum_shap: number;
    additivity_gap: number;
    kontribusi: Kontribusi[];          // sorted by |shap|, descending
  } | null;
  tutupan_lahan_titik?: { kode: number; label: string | null } | null;
  flags: {
    tepi_wilayah: boolean;
    tepi_grid: boolean;
    shap_perkiraan: boolean;           // PRD R-03: SHAP is an estimate
  };
  data_version: string;
}
