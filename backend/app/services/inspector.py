"""Build an InspectResponse for one click (PRD 2.4.3 sequence, 6.1 edge cases EC-01..EC-06, EC-11)."""
from __future__ import annotations

from app.core.datasets import INSPECT_BANDS, LC_CLOUD, DatasetRegistry
from app.schemas.inspect import (Admin, Flags, InspectResponse, Koordinat, Kontribusi, ModelInfo, ShapInfo,
                                 TutupanLahan)

KELAS_LABEL = {1: "Tidak Sesuai", 2: "Kurang Sesuai", 3: "Cukup Sesuai", 4: "Sangat Sesuai"}
CLASS_THRESHOLDS = (0.25, 0.50, 0.75)  # fallback only; kelas is read from the CNN_Kelas band
LC_LABELS = {1: "Air", 2: "Pohon", 4: "Vegetasi tergenang", 5: "Pertanian", 7: "Area terbangun",
             8: "Lahan terbuka", 9: "Salju/es", 10: "Awan", 11: "Padang rumput/semak"}
BIT_PREDIKSI_BERBEDA = 4


def _r(v: float, n: int = 6) -> float:
    return round(float(v), n)


def _kelas_from_index(v: float) -> int:
    return 1 + sum(v >= t for t in CLASS_THRESHOLDS)


def nodata_reason(reg: DatasetRegistry, row: int, col: int) -> str:
    """Name the cause of a NoData pixel (EC-03): LandCover cloud, missing LandCover or empty X data."""
    nd = reg.nodata
    v = reg.values[:, row, col]
    lc = v[INSPECT_BANDS.index("landcover_code")]
    if lc == LC_CLOUD:
        return "Piksel tertutup awan pada data tutupan lahan"
    labels = {f["code"]: f["label"] for f in reg.features}
    missing = [labels.get(name, name) for name, x in zip(INSPECT_BANDS[:5], v[:5]) if x == nd]
    if lc == nd:
        missing.append("Tutupan Lahan")
    if missing:
        return "Data variabel kosong di titik ini: " + ", ".join(missing)
    return "Piksel berada di luar area valid model"


def inspect_point(reg: DatasetRegistry, lat: float, lon: float) -> InspectResponse:
    loc = reg.sampler.locate(lat, lon)
    koord = Koordinat(lat=lat, lon=lon, utm_x=round(loc.utm_x, 1), utm_y=round(loc.utm_y, 1),
                      row=loc.row if loc.inside_grid else None, col=loc.col if loc.inside_grid else None)
    no_flags = Flags(tepi_wilayah=False, tepi_grid=False)

    # EC-01 / EC-02: outside the grid extent or outside the Kota Batu polygon.
    if not loc.inside_grid or not reg.admin.in_city(lat, lon):
        return InspectResponse(status="OUTSIDE_STUDY_AREA", reason="Titik berada di luar wilayah kajian Kota Batu",
                               koordinat=koord, admin=Admin(desa=None, kecamatan=None), flags=no_flags,
                               data_version=reg.data_version)

    r, c = loc.row, loc.col
    admin = Admin(**reg.admin.lookup(lat, lon))
    nd = reg.nodata
    lk = reg.lookup[:, r, c]
    vals = reg.values[:, r, c]
    lc_code = vals[INSPECT_BANDS.index("landcover_code")]
    tutupan = (TutupanLahan(kode=int(lc_code), label=LC_LABELS.get(int(lc_code)))
               if lc_code != nd else None)
    flags = Flags(tepi_wilayah=bool(reg.tepi_wilayah[r, c]), tepi_grid=bool(reg.tepi_grid[r, c]),
                  shap_perkiraan=bool(reg.quality_flags[r, c] != 255
                                      and reg.quality_flags[r, c] & BIT_PREDIKSI_BERBEDA))

    # EC-03: NoData pixel inside the polygon.
    if lk[0] == nd:
        return InspectResponse(status="NODATA", reason=nodata_reason(reg, r, c), koordinat=koord, admin=admin,
                               tutupan_lahan_titik=tutupan, flags=flags, data_version=reg.data_version)

    indeks = float(lk[0])
    kelas_v = vals[INSPECT_BANDS.index("kelas")]
    kelas = int(kelas_v) if kelas_v != nd and 1 <= kelas_v <= 4 else _kelas_from_index(indeks)
    taman = bool(vals[INSPECT_BANDS.index("taman_eksisting")] == 1)
    model = ModelInfo(indeks=_r(indeks), kelas=kelas, kelas_label=KELAS_LABEL[kelas], taman_eksisting=taman)

    names = reg.feature_names
    n = len(names)
    shap_vals = lk[1:1 + n]
    shap = None
    if not (shap_vals == nd).any():
        win = lk[1 + n:1 + 2 * n]
        kontribusi = []
        for j, f in enumerate(reg.features):
            centre = float(vals[j]) if j < 5 and vals[j] != nd else None
            kontribusi.append(Kontribusi(
                fitur=f["code"], label=f["label"], shap=_r(shap_vals[j]),
                nilai_titik=None if centre is None else _r(centre, 4),
                nilai_jendela=_r(win[j], 4), satuan=f["unit"],
                arah="menaikkan" if shap_vals[j] >= 0 else "menurunkan"))
        kontribusi.sort(key=lambda k: (-abs(k.shap), k.fitur))
        s = float(shap_vals.astype("float64").sum())
        shap = ShapInfo(base_value=_r(reg.base_value), prediksi=_r(indeks), sum_shap=_r(s),
                        additivity_gap=_r(abs(reg.base_value + s - indeks)), kontribusi=kontribusi)

    return InspectResponse(status="OK", koordinat=koord, admin=admin, model=model, shap=shap,
                           tutupan_lahan_titik=tutupan, flags=flags, data_version=reg.data_version)
