from __future__ import annotations

import io
import json
from pathlib import Path
from fastapi.testclient import TestClient
import trimesh

from app.main import SAMPLES_DIR, app
from app.sample_generator import SAMPLE_CATALOG


client = TestClient(app)


def test_health_endpoint():
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["active_detector"] in ("architectural_cv", "segformer_onnx")


def test_all_sample_pdfs_end_to_end():
    res = client.get("/api/samples")
    assert res.status_code == 200
    samples = res.json()
    assert len(samples) == len(SAMPLE_CATALOG)

    for sample in samples:
        sid = sample["id"]
        r = client.post(f"/api/samples/{sid}")
        assert r.status_code == 200, r.text
        data = r.json()

        assert len(data["walls"]) >= 6
        assert len(data["openings"]) >= 4
        assert any(o["kind"] == "door" for o in data["openings"])
        assert any(o["kind"] == "window" for o in data["openings"])
        assert len(data["rooms"]) >= 4
        assert data["total_area_sqft"] > 300
        assert 0 < data["total_usable_sqft"] <= data["total_area_sqft"]
        assert len(data["suggested_furniture"]) >= 2

        # Fetch and verify generated binary 3D glTF (.glb)
        glb_res = client.get(data["glb_url"])
        assert glb_res.status_code == 200
        assert glb_res.content[:4] == b"glTF"

        scene = trimesh.load(
            io.BytesIO(glb_res.content),
            file_type="glb",
        )
        assert isinstance(scene, trimesh.Scene)
        assert len(scene.geometry) >= 3


def test_pdf_upload_rescale_and_vertex_jsonl_export():
    pdf_path: Path = SAMPLES_DIR / "modern_1br_loft.pdf"
    assert pdf_path.exists()

    with pdf_path.open("rb") as f:
        res = client.post(
            "/api/analyze",
            files={"file": ("modern_1br_loft.pdf", f, "application/pdf")},
            data={"ceiling_height_ft": "10.0"},
        )
    assert res.status_code == 200, res.text
    analysis = res.json()
    plan_id = analysis["plan_id"]
    orig_ppf = analysis["pixels_per_foot"]
    orig_area = analysis["total_area_sqft"]

    # Recalibrate scale (halving px/ft quadruples 2D area)
    rescale_res = client.post(
        f"/api/plans/{plan_id}/rescale",
        json={"pixels_per_foot": orig_ppf * 0.8, "ceiling_height_ft": 10.0},
    )
    assert rescale_res.status_code == 200
    updated = rescale_res.json()
    assert updated["total_area_sqft"] > orig_area

    # Export Vertex AI Search / GenAI App Builder NDJSON (.jsonl)
    jsonl_res = client.get(f"/api/plans/{plan_id}/vertex-jsonl")
    assert jsonl_res.status_code == 200
    parsed = json.loads(jsonl_res.text.strip())
    assert parsed["id"] == plan_id
    assert "total_usable_sqft" in parsed["structData"]
    assert len(parsed["structData"]["rooms"]) >= 4
