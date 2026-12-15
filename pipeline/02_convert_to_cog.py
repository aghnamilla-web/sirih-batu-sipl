"""02 — Convert the 9 rasters to COG (EPSG:3857) and the admin GeoJSON to web-ready EPSG:4326.

Outputs:
  data/processed/cog/{layer_id}.tif
  data/processed/vector/{admin_kecamatan,admin_desa,kota_boundary}.geojson
  data/processed/reports/layer_stats.json   (min/max/p2/p98 on the source grid, bounds, COG checks)
Gates (exit 1): rio-cogeo validation fails, or a GeoJSON file is 300 KB or larger.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import geopandas as gpd  # noqa: E402
import numpy as np  # noqa: E402
import rasterio  # noqa: E402
import shapely  # noqa: E402
from rasterio.crs import CRS  # noqa: E402
from rasterio.warp import Resampling, calculate_default_transform, reproject, transform_bounds  # noqa: E402

import config  # noqa: E402
from lib import features, grid  # noqa: E402
from lib import io as pio  # noqa: E402

WEB = CRS.from_string(config.WEB_CRS)


# --------------------------------------------------------------------------- rasters
def source_array(spec: dict, slope_info: dict) -> tuple[np.ndarray, float]:
    """Return the layer on the reference grid with the explicit NoData value."""
    policy = spec.get("align", "index-aligned")
    arr, nodata = grid.read_on_reference(config.RAW / spec["source"], policy)
    if spec["data_type"] == "categorical":
        out = arr.astype(np.uint8)
        if nodata is not None and nodata != config.NODATA_CATEGORICAL:
            out[arr == nodata] = config.NODATA_CATEGORICAL
        return out, config.NODATA_CATEGORICAL
    vals = grid.to_nan(arr, nodata)
    if spec.get("value_transform") == "tan-scaled-to-degrees":
        elev = grid.to_nan(*grid.read_on_reference(config.RAW / "x" / "Elevasi.tif"))
        vals, info = features.slope_to_degrees(vals, elev)
        slope_info.update(info)
    out = np.where(np.isnan(vals), config.NODATA_FLOAT, vals).astype(np.float32)
    return out, config.NODATA_FLOAT


def source_stats(spec: dict, arr: np.ndarray, nodata: float) -> dict:
    valid = arr[arr != nodata]
    if spec["data_type"] == "categorical":
        vals, counts = np.unique(valid, return_counts=True)
        return {"valid_pixels": int(valid.size),
                "value_counts": {int(v): int(c) for v, c in zip(vals, counts)}}
    p2, p98 = np.percentile(valid, [2, 98])
    st = {"valid_pixels": int(valid.size), "min": float(valid.min()), "max": float(valid.max()),
          "mean": float(valid.mean()), "p2": float(p2), "p98": float(p98)}
    if spec.get("render", {}).get("type") == "quantile":
        n = spec["render"]["n_classes"]
        st["quantile_breaks"] = [float(v) for v in np.quantile(valid, np.linspace(0, 1, n + 1))]
    return st


def to_web_mercator(arr: np.ndarray, nodata: float, resampling: str):
    h, w = arr.shape
    left, top = grid.REFERENCE_TRANSFORM.c, grid.REFERENCE_TRANSFORM.f
    right, bottom = left + w * config.GRID_RES, top - h * config.GRID_RES
    dst_tr, dw, dh = calculate_default_transform(grid.REFERENCE_CRS, WEB, w, h, left, bottom, right, top)
    dst = np.full((dh, dw), nodata, dtype=arr.dtype)
    reproject(
        arr, dst,
        src_transform=grid.REFERENCE_TRANSFORM, src_crs=grid.REFERENCE_CRS, src_nodata=nodata,
        dst_transform=dst_tr, dst_crs=WEB, dst_nodata=nodata,
        resampling=Resampling[resampling],
    )
    return dst, dst_tr


def convert_rasters() -> tuple[dict, list[str]]:
    stats, errors = {}, []
    for spec in config.RASTER_LAYERS:
        slope_info: dict = {}
        arr, nodata = source_array(spec, slope_info)
        st = source_stats(spec, arr, nodata)
        web, web_tr = to_web_mercator(arr, nodata, spec["resampling"])
        out = config.COG_DIR / f"{spec['id']}.tif"
        pio.write_cog(out, web, web_tr, WEB, nodata,
                      predictor=2 if spec["dtype"] == "float32" else 1,
                      overview_resampling=spec["overview_resampling"],
                      band_descriptions=[spec["id"]])
        check = pio.validate_cog(out)
        with rasterio.open(out) as ds:
            b = transform_bounds(ds.crs, config.GEO_CRS, *ds.bounds, densify_pts=21)
            web_info = {"width": ds.width, "height": ds.height, "res_m": [abs(ds.transform.a), abs(ds.transform.e)]}
        entry = {
            "id": spec["id"], "file": out.relative_to(config.PROCESSED).as_posix(), "bytes": out.stat().st_size,
            "source": spec["source"], "dtype": spec["dtype"], "nodata": nodata, "resampling": spec["resampling"],
            "source_grid_stats": st, "bounds_4326": [round(v, 6) for v in b], "web": web_info, "cog": check,
        }
        if spec.get("align"):
            entry["alignment_policy"] = spec["align"]
        if slope_info:
            entry["value_transform"] = slope_info
        stats[spec["id"]] = entry
        flag = "ok" if check["valid"] else "INVALID"
        print(f"  cog/{spec['id']}.tif  {out.stat().st_size / 1024:8.1f} KB  overviews={check['overviews']}  {flag}")
        if not check["valid"]:
            errors.append(f"{spec['id']}: COG validation failed {check['errors']}")
    return stats, errors


# --------------------------------------------------------------------------- vectors
slugify = pio.slugify


def _round_coords(obj, nd: int):
    if isinstance(obj, (list, tuple)):
        if obj and isinstance(obj[0], (int, float)):
            return [round(float(v), nd) for v in obj[:2]]
        return [_round_coords(o, nd) for o in obj]
    return obj


def write_geojson(path: Path, records: list[tuple[dict, object]]) -> int:
    feats = []
    for props, geom in records:
        gj = shapely.geometry.mapping(geom)
        feats.append({"type": "Feature", "properties": props,
                      "geometry": {"type": gj["type"], "coordinates": _round_coords(gj["coordinates"],
                                                                                    config.VECTOR_DECIMALS)}})
    fc = {"type": "FeatureCollection", "features": feats}
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return path.stat().st_size


def load_admin(path: Path) -> gpd.GeoDataFrame:
    gdf = gpd.read_file(path)
    if gdf.crs is None:
        gdf = gdf.set_crs(config.GRID_CRS)
    gdf = gdf.to_crs(config.GRID_CRS)
    geoms = shapely.force_2d(gdf.geometry.values)
    geoms = np.array([g if g.is_valid else shapely.make_valid(g) for g in geoms], dtype=object)
    return gdf.set_geometry(gpd.GeoSeries(geoms, crs=config.GRID_CRS))


def simplify_coverage(geoms: np.ndarray) -> tuple[np.ndarray, str]:
    """Simplify while keeping shared borders identical (topology between polygons)."""
    try:
        out = shapely.coverage_simplify(geoms, tolerance=config.VECTOR_SIMPLIFY_M, simplify_boundary=True)
        if all(g.is_valid and not g.is_empty for g in out):
            return out, "shapely.coverage_simplify (shared borders kept)"
    except Exception:  # noqa: BLE001 - fall back to per-polygon topology-preserving simplify
        pass
    return shapely.simplify(geoms, config.VECTOR_SIMPLIFY_M, preserve_topology=True), \
        "shapely.simplify(preserve_topology=True)"


def to_web_geoms(geoms) -> list:
    s = gpd.GeoSeries(list(geoms), crs=config.GRID_CRS).to_crs(config.GEO_CRS)
    out = shapely.set_precision(s.values, 10 ** -config.VECTOR_DECIMALS)
    out = shapely.orient_polygons(out, exterior_cw=False)  # RFC 7946 winding
    return list(out)


def convert_vectors() -> tuple[dict, list[str]]:
    info, errors = {}, []
    kec = load_admin(config.ADMIN_KECAMATAN)
    desa = load_admin(config.ADMIN_DESA)

    kec_simpl, method_k = simplify_coverage(kec.geometry.values)
    desa_simpl, method_d = simplify_coverage(desa.geometry.values)

    kec_records = []
    for (_, row), g in zip(kec.iterrows(), to_web_geoms(kec_simpl)):
        kec_records.append(({"id": slugify(row["WADMKC"]), "WADMKC": row["WADMKC"],
                             "LUAS": round(float(row["LUAS"]), 2)}, g))
    desa_records = []
    for (_, row), g in zip(desa.iterrows(), to_web_geoms(desa_simpl)):
        desa_records.append(({"id": slugify(row["NAMOBJ"]), "NAMOBJ": row["NAMOBJ"], "WADMKC": row["WADMKC"],
                              "kecamatan_id": slugify(row["WADMKC"]), "LUAS": round(float(row["LUAS"]), 2)}, g))
    kota_geom = shapely.union_all(kec_simpl)
    kota_records = [({"id": "kota-batu", "nama": "Kota Batu",
                      "LUAS": round(float(kec["LUAS"].sum()), 2)}, to_web_geoms([kota_geom])[0])]

    for name, records, method, src in (
        ("admin_kecamatan", kec_records, method_k, config.ADMIN_KECAMATAN),
        ("admin_desa", desa_records, method_d, config.ADMIN_DESA),
        ("kota_boundary", kota_records, "dissolve of simplified kecamatan", config.ADMIN_KECAMATAN),
    ):
        out = config.VECTOR_DIR / f"{name}.geojson"
        size = write_geojson(out, records)
        geoms = [g for _, g in records]
        ok_valid = all(g.is_valid for g in geoms)
        n_vertices = int(sum(shapely.get_num_coordinates(g) for g in geoms))
        b = shapely.total_bounds(geoms)
        info[name] = {"file": out.relative_to(config.PROCESSED).as_posix(), "bytes": size,
                      "features": len(records), "vertices": n_vertices, "valid": ok_valid,
                      "simplify": method, "tolerance_m": config.VECTOR_SIMPLIFY_M,
                      "source_bytes": src.stat().st_size, "crs": config.GEO_CRS,
                      "bounds_4326": [round(float(v), 6) for v in b]}
        flag = "ok" if size < config.GEOJSON_MAX_BYTES and ok_valid else "FAIL"
        print(f"  vector/{name}.geojson  {size / 1024:8.1f} KB  features={len(records)}  {flag}")
        if size >= config.GEOJSON_MAX_BYTES:
            errors.append(f"{name}.geojson is {size} B (limit {config.GEOJSON_MAX_BYTES} B)")
        if not ok_valid:
            errors.append(f"{name}.geojson has invalid geometries")
    return info, errors


def main() -> int:
    print("[02] rasters -> COG EPSG:3857")
    rstats, rerr = convert_rasters()
    print("[02] vectors -> GeoJSON EPSG:4326")
    vinfo, verr = convert_vectors()
    # no run timestamp: processed files are byte-identical between runs (NF-06); manifest.json keeps the time
    report = {"rasters": rstats, "vectors": vinfo, "errors": rerr + verr}
    pio.write_json(config.REPORTS_DIR / "layer_stats.json", report)
    errors = rerr + verr
    for e in errors:
        print(f"  ERROR {e}")
    print(f"[02] gate: {'FAIL' if errors else 'PASS'}")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
