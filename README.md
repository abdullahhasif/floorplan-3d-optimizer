# Atelier 3D — Floor Plan PDF-to-3D Walkthrough & Space Optimizer

End-to-end architectural floor plan analyzer that converts **2D Floor Plan PDFs or Images** into **interactive 3D glTF (`.glb`) walkthroughs**, calculates **true usable square footage per room** (subtracting door-swing clearance zones & wall margins), checks **real-time furniture fit & 24" walkway clearance**, and exports **Vertex AI Search `.jsonl`** records for Google Cloud **GenAI App Builder**.

- **Pre-Trained CubiCasa5k SegFormer-B2 ONNX Weights (`v1.0.0`):** [Download `cubicasa_segformer.onnx`](https://github.com/abdullahhasif/floorplan-3d-optimizer/releases/tag/v1.0.0)

---

## Architecture

1. **Phase 1 — PDF & Raster Loader (`backend/app/pdf_loader.py`)**
   - Renders vector PDFs via PyMuPDF (`fitz`) at high DPI, extracts embedded room text coordinates, and auto-crops margins.
2. **Phase 2 — CubiCasa5k Segmentation (`notebooks/cubicasa5k_segformer_training.ipynb` + `backend/app/detector.py`)**
   - Fine-tunes `SegFormer-B2` (`nvidia/mit-b2`, 11 classes: walls, doors, windows, 7 room categories) on Google Colab **A100 / L4 GPU** with `bfloat16` mixed precision and exports `cubicasa_segformer.onnx`.
   - Includes a zero-setup **Architectural CV + Gap-Analysis Detector** fallback so any standard 2D floor plan works immediately even before dropping in ONNX weights.
3. **Phase 3 — 2D Vectorization & Usable Sq Ft (`backend/app/vectorizer.py`)**
   - Extracts clean wall centerlines, snaps doors & windows onto host walls, builds Shapely room polygons, and subtracts door-swing clearance buffers to calculate true furnishable area.
4. **Phase 4 — 3D glTF (`.glb`) Extrusion (`backend/app/mesh_builder.py`)**
   - Splits walls in 1D around openings to extrude walk-through doorways (with headers, frames & ajar walnut door leaves), translucent glass windows (with sills, headers & mullions), and color-coded room floor slabs into binary `.glb`.
5. **Phase 5 & 6 — Interactive 3D Walkthrough, Furniture Space Optimizer & Vertex AI Export (`frontend/`)**
   - **3D Dollhouse Mode** with adjustable wall opacity & drag-and-drop 3D furniture.
   - **1st-Person Walkthrough Mode** (`WASD` / Arrows + mouse look) that lets you walk through doorways from room to room.
   - **2D Scale Calibration Ruler** to draw a line of known length (e.g., `3.0 ft` doorway) and regenerate exact dimensions.
   - **Live Collision & Clearance Engine** (`Green` = fits cleanly, `Amber` = `< 24"` tight walkway, `Red` = wall / door-swing collision) + **1-Click Auto-Fit**.
   - **Vertex AI Search `.jsonl` Export** to index structured room & furniture-fit metadata into Google Cloud **Vertex AI Agent Builder** (eligible for the **\$1,000 GenAI App Builder trial credit**).

---

## Quick Start (Local)

### 1. Start the FastAPI Backend (Port `8000`)
```powershell
cd e:\Antigravity_Projects\floorplan-3d-optimizer\backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Start the React + Three.js Frontend (Port `5173`)
```powershell
cd e:\Antigravity_Projects\floorplan-3d-optimizer\frontend
npm run dev
```
Open **http://localhost:5173** in your browser.

---

## Pre-Trained or Custom GPU-Trained CubiCasa5k Weights (`A100` / `L4`)

- **Quick Download (Pre-Trained):** Download `cubicasa_segformer.onnx` from the [**`v1.0.0` Release**](https://github.com/abdullahhasif/floorplan-3d-optimizer/releases/tag/v1.0.0) and place it inside `backend/weights/cubicasa_segformer.onnx`.
- **Train From Scratch on Colab:**
  1. Upload `notebooks/cubicasa5k_segformer_training.ipynb` to **Google Colab** and select an **A100 GPU** or **L4 GPU** runtime.
  2. Run all cells to train `SegFormer-B2` on CubiCasa5k and download `cubicasa_segformer.onnx`.
  3. Place the exported file at `backend/weights/cubicasa_segformer.onnx` — the backend activates `segformer_onnx` automatically.
