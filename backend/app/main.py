from __future__ import annotations

import json
from pathlib import Path
import uuid
import cv2
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from fastapi.staticfiles import StaticFiles

from .detector import DetectionMasks, FloorPlanDetector
from .mesh_builder import build_floorplan_glb
from .models import FloorPlanAnalysis, ScaleUpdateRequest
from .optimizer import generate_smart_furniture_layout
from .pdf_loader import LoadedFloorPlan, load_floorplan_bytes
from .sample_generator import SAMPLE_CATALOG, ensure_sample_pdfs
from .vectorizer import estimate_default_scale, vectorize_floorplan

BASE_DIR = Path(__file__).resolve().parent.parent
WEIGHTS_DIR = BASE_DIR / "weights"
SAMPLES_DIR = BASE_DIR / "samples"
GENERATED_DIR = BASE_DIR / "generated"

WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
GENERATED_DIR.mkdir(parents=True, exist_ok=True)

detector = FloorPlanDetector(WEIGHTS_DIR)
sample_paths = ensure_sample_pdfs(SAMPLES_DIR)

# In-memory cache of active session floor plans for instant scale/ceiling recalibration
PLAN_CACHE: dict[str, tuple[str, LoadedFloorPlan, DetectionMasks, FloorPlanAnalysis]] = {}

app = FastAPI(
    title="FloorPlan PDF-to-3D Walkthrough & Space Optimizer API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/generated", StaticFiles(directory=str(GENERATED_DIR)), name="generated")


def _run_full_pipeline(
    plan_id: str,
    title: str,
    loaded: LoadedFloorPlan,
    masks: DetectionMasks | None = None,
    pixels_per_foot: float | None = None,
    ceiling_height_ft: float = 9.0,
) -> FloorPlanAnalysis:
    plan_dir = GENERATED_DIR / plan_id
    plan_dir.mkdir(parents=True, exist_ok=True)

    img_h, img_w = loaded.rgb_image.shape[:2]
    img_path = plan_dir / "plan.png"
    if not img_path.exists():
        cv2.imwrite(str(img_path), cv2.cvtColor(loaded.rgb_image, cv2.COLOR_RGB2BGR))

    if masks is None:
        masks = detector.detect(loaded.rgb_image, loaded.text_hints)

    ppf = pixels_per_foot or estimate_default_scale(img_w, img_h, masks)
    walls, openings, rooms = vectorize_floorplan(
        masks=masks,
        width_px=img_w,
        height_px=img_h,
        pixels_per_foot=ppf,
        text_hints=loaded.text_hints,
    )

    glb_filename = f"model_{uuid.uuid4().hex[:6]}.glb"
    glb_path = plan_dir / glb_filename
    build_floorplan_glb(
        walls=walls,
        openings=openings,
        rooms=rooms,
        ceiling_height_ft=ceiling_height_ft,
        output_path=glb_path,
    )

    suggested_furniture = generate_smart_furniture_layout(rooms=rooms, openings=openings)

    total_area = round(sum(r.area_sqft for r in rooms), 1)
    total_usable = round(sum(r.usable_sqft for r in rooms), 1)

    analysis = FloorPlanAnalysis(
        plan_id=plan_id,
        title=title,
        detector_backend=masks.backend,
        image_url=f"/generated/{plan_id}/plan.png",
        glb_url=f"/generated/{plan_id}/{glb_filename}",
        image_width_px=img_w,
        image_height_px=img_h,
        pixels_per_foot=round(ppf, 2),
        ceiling_height_ft=round(ceiling_height_ft, 2),
        footprint_width_ft=round(img_w / ppf, 1),
        footprint_depth_ft=round(img_h / ppf, 1),
        total_area_sqft=total_area,
        total_usable_sqft=total_usable,
        walls=walls,
        openings=openings,
        rooms=rooms,
        suggested_furniture=suggested_furniture,
    )
    PLAN_CACHE[plan_id] = (title, loaded, masks, analysis)
    return analysis


@app.get("/api/health")
def health_check() -> dict[str, object]:
    onnx_ready = (WEIGHTS_DIR / "cubicasa_segformer.onnx").exists()
    return {
        "status": "ok",
        "onnx_weights_loaded": onnx_ready,
        "active_detector": "segformer_onnx" if onnx_ready else "architectural_cv",
    }


@app.get("/api/samples")
def list_samples() -> list[dict[str, str]]:
    return SAMPLE_CATALOG


@app.post("/api/samples/{sample_id}", response_model=FloorPlanAnalysis)
def load_sample_floorplan(sample_id: str) -> FloorPlanAnalysis:
    if sample_id not in sample_paths:
        raise HTTPException(status_code=404, detail=f"Unknown sample_id: {sample_id}")
    meta = next(s for s in SAMPLE_CATALOG if s["id"] == sample_id)
    pdf_bytes = sample_paths[sample_id].read_bytes()
    loaded = load_floorplan_bytes(pdf_bytes, meta["filename"])
    plan_id = f"{sample_id}_{uuid.uuid4().hex[:6]}"
    return _run_full_pipeline(plan_id=plan_id, title=meta["title"], loaded=loaded)


@app.post("/api/analyze", response_model=FloorPlanAnalysis)
async def analyze_uploaded_floorplan(
    file: UploadFile = File(...),
    pixels_per_foot: float | None = Form(default=None),
    ceiling_height_ft: float = Form(default=9.0),
) -> FloorPlanAnalysis:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    fname = file.filename or "uploaded_plan.png"
    try:
        loaded = load_floorplan_bytes(raw, fname)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not decode PDF/image: {exc}") from exc

    plan_id = f"plan_{uuid.uuid4().hex[:8]}"
    clean_title = Path(fname).stem.replace("_", " ").replace("-", " ").title()
    return _run_full_pipeline(
        plan_id=plan_id,
        title=clean_title,
        loaded=loaded,
        pixels_per_foot=pixels_per_foot,
        ceiling_height_ft=ceiling_height_ft,
    )


@app.post("/api/plans/{plan_id}/rescale", response_model=FloorPlanAnalysis)
def rescale_floorplan(plan_id: str, req: ScaleUpdateRequest) -> FloorPlanAnalysis:
    if plan_id not in PLAN_CACHE:
        raise HTTPException(status_code=404, detail="Floor plan session not found.")
    title, loaded, masks, _ = PLAN_CACHE[plan_id]
    return _run_full_pipeline(
        plan_id=plan_id,
        title=title,
        loaded=loaded,
        masks=masks,
        pixels_per_foot=req.pixels_per_foot,
        ceiling_height_ft=req.ceiling_height_ft,
    )


@app.get("/api/plans/{plan_id}/vertex-jsonl", response_class=PlainTextResponse)
def export_vertex_ai_search_jsonl(plan_id: str) -> PlainTextResponse:
    """
    Exports structured room dimensions, usable sq ft, and fitted furniture metadata
    as NDJSON (.jsonl) ready to import directly into Google Cloud Vertex AI Search
    (using the $1,000 GenAI App Builder trial credit).
    """
    if plan_id not in PLAN_CACHE:
        raise HTTPException(status_code=404, detail="Floor plan session not found.")
    _, _, _, analysis = PLAN_CACHE[plan_id]

    record = {
        "id": analysis.plan_id,
        "structData": {
            "title": analysis.title,
            "total_area_sqft": analysis.total_area_sqft,
            "total_usable_sqft": analysis.total_usable_sqft,
            "ceiling_height_ft": analysis.ceiling_height_ft,
            "room_count": len(analysis.rooms),
            "bedrooms": sum(1 for r in analysis.rooms if r.category == "bedroom"),
            "bathrooms": sum(1 for r in analysis.rooms if r.category == "bathroom"),
            "door_count": sum(1 for o in analysis.openings if o.kind == "door"),
            "window_count": sum(1 for o in analysis.openings if o.kind == "window"),
            "rooms": [
                {
                    "name": r.name,
                    "category": r.category,
                    "area_sqft": r.area_sqft,
                    "usable_sqft": r.usable_sqft,
                    "dimensions_ft": f"{r.width_ft} x {r.depth_ft}",
                }
                for r in analysis.rooms
            ],
            "verified_furniture_fit": [f.name for f in analysis.suggested_furniture],
            "summary": (
                f"{analysis.title} offering {analysis.total_usable_sqft} usable sq ft "
                f"({analysis.total_area_sqft} gross sq ft) across {len(analysis.rooms)} rooms, "
                f"verified to fit: {', '.join(f.name for f in analysis.suggested_furniture) or 'custom layout'}."
            ),
        },
    }
    return PlainTextResponse(
        content=json.dumps(record) + "\n",
        media_type="application/x-ndjson",
        headers={"Content-Disposition": f'attachment; filename="{analysis.plan_id}_vertex_search.jsonl"'},
    )
