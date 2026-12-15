"""InspectResponse (PRD 2.4.4). Field names match frontend/src/features/shap-inspector/types.ts."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

KelasLabel = Literal["Tidak Sesuai", "Kurang Sesuai", "Cukup Sesuai", "Sangat Sesuai"]


class InspectQuery(BaseModel):
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False, description="Lintang WGS84 (EPSG:4326)")
    lon: float = Field(ge=-180, le=180, allow_inf_nan=False, description="Bujur WGS84 (EPSG:4326)")


class Koordinat(BaseModel):
    lat: float
    lon: float
    utm_x: float
    utm_y: float
    row: int | None = Field(description="Baris piksel grid 32749; null di luar grid")
    col: int | None = Field(description="Kolom piksel grid 32749; null di luar grid")


class Admin(BaseModel):
    desa: str | None
    kecamatan: str | None


class ModelInfo(BaseModel):
    indeks: float = Field(description="0-1, dari band 1 lookup")
    kelas: Literal[1, 2, 3, 4]
    kelas_label: KelasLabel
    taman_eksisting: bool


class Kontribusi(BaseModel):
    fitur: str
    label: str
    shap: float
    nilai_titik: float | None = Field(description="Nilai piksel pusat (skala asli); null untuk kanal LC")
    nilai_jendela: float = Field(description="Rerata jendela 15x15 (LC = proporsi 0-1)")
    satuan: str
    arah: Literal["menaikkan", "menurunkan"]


class ShapInfo(BaseModel):
    base_value: float
    prediksi: float
    sum_shap: float
    additivity_gap: float
    kontribusi: list[Kontribusi]


class TutupanLahan(BaseModel):
    kode: int
    label: str | None


class Flags(BaseModel):
    tepi_wilayah: bool = Field(description="Jendela 15x15 memuat piksel NoData yang diimputasi mean")
    tepi_grid: bool = Field(description="Jendela memakai reflect padding (dekat tepi grid)")
    shap_perkiraan: bool = Field(False, description="Prediksi ulang berbeda dari CNN_Indeks (> 1e-4); "
                                                    "SHAP adalah perkiraan (PRD R-03)")


class InspectResponse(BaseModel):
    status: Literal["OK", "NODATA", "OUTSIDE_STUDY_AREA"]
    reason: str | None = None
    koordinat: Koordinat
    admin: Admin
    model: ModelInfo | None = None
    shap: ShapInfo | None = None
    tutupan_lahan_titik: TutupanLahan | None = Field(None, description="Kelas ESRI di piksel pusat")
    flags: Flags
    data_version: str
