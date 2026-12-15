"""PRD 4.5 point 10: the COG downloads on the Metodologi page."""
from __future__ import annotations


def test_download_cog(client):
    r = client.get("/api/v1/download/cnn-kelas.tif")
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/tiff"
    assert "attachment" in r.headers["content-disposition"]
    assert "sirih-batu_cnn-kelas_" in r.headers["content-disposition"]
    assert r.content[:4] in (b"II*\x00", b"MM\x00*")  # a TIFF


def test_download_unknown_layer_is_404(client):
    r = client.get("/api/v1/download/tidak-ada.tif")
    assert r.status_code == 404
    assert r.json()["code"] == "LAYER_NOT_FOUND"


def test_download_never_takes_a_path(client):
    for bad in ("..%2Fmanifest.json.tif", "admin-desa.tif"):  # traversal, and a vector layer (not a raster COG)
        assert client.get(f"/api/v1/download/{bad}").status_code == 404
