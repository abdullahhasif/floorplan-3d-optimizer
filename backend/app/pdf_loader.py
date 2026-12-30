from __future__ import annotations

from dataclasses import dataclass, field
import io
import cv2
import pymupdf as fitz
import numpy as np
from PIL import Image


@dataclass
class TextLabelHint:
    text: str
    x_px: float
    y_px: float


@dataclass
class LoadedFloorPlan:
    rgb_image: np.ndarray  # H x W x 3 uint8 RGB
    text_hints: list[TextLabelHint] = field(default_factory=list)
    detected_scale_px_per_ft: float | None = None


def load_floorplan_bytes(file_bytes: bytes, filename: str, max_dim: int = 1200) -> LoadedFloorPlan:
    """
    Phase 1: Converts an uploaded PDF or raster image (PNG/JPG/WEBP) into a clean,
    cropped, normalized RGB numpy array, while extracting any embedded PDF text labels.
    """
    lower = filename.lower()
    text_hints: list[TextLabelHint] = []

    if lower.endswith(".pdf") or file_bytes[:4] == b"%PDF":
        doc = fitz.open(stream=file_bytes, filetype="pdf")
        if len(doc) == 0:
            raise ValueError("Uploaded PDF contains no pages.")
        page = doc[0]
        rect = page.rect
        # Render crisp high-DPI raster
        zoom = min(max_dim / max(rect.width, rect.height, 1.0) * 1.35, 3.0)
        zoom = max(zoom, 1.5)
        mat = fitz.Matrix(zoom, zoom)
        pix = page.get_pixmap(matrix=mat, alpha=False)
        img = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3).copy()

        # Extract individual text lines (not merged multi-room blocks) for exact room naming
        text_dict = page.get_text("dict")
        for b in text_dict.get("blocks", []):
            for line in b.get("lines", []):
                txt = "".join(span.get("text", "") for span in line.get("spans", [])).strip()
                txt = " ".join(txt.split())
                if txt and "bbox" in line:
                    x0, y0, x1, y1 = line["bbox"]
                    cx = ((x0 + x1) * 0.5) * zoom
                    cy = ((y0 + y1) * 0.5) * zoom
                    text_hints.append(TextLabelHint(text=txt, x_px=float(cx), y_px=float(cy)))
        doc.close()
    else:
        pil_img = Image.open(io.BytesIO(file_bytes)).convert("RGB")
        img = np.array(pil_img, dtype=np.uint8)

    # Auto-crop excessive white margins while preserving a clean 32px border
    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    non_white = gray < 245
    coords = np.argwhere(non_white)
    if len(coords) > 100:
        y0, x0 = coords.min(axis=0)
        y1, x1 = coords.max(axis=0)
        pad = 32
        ny0 = max(int(y0) - pad, 0)
        nx0 = max(int(x0) - pad, 0)
        ny1 = min(int(y1) + pad, img.shape[0])
        nx1 = min(int(x1) + pad, img.shape[1])
        img = img[ny0:ny1, nx0:nx1]
        shifted_hints: list[TextLabelHint] = []
        for h in text_hints:
            sx, sy = h.x_px - nx0, h.y_px - ny0
            if 0 <= sx < img.shape[1] and 0 <= sy < img.shape[0]:
                shifted_hints.append(TextLabelHint(text=h.text, x_px=sx, y_px=sy))
        text_hints = shifted_hints

    # Resize to manageable max dimension if oversized
    h, w = img.shape[:2]
    if max(h, w) > max_dim:
        scale = max_dim / float(max(h, w))
        new_w = max(int(round(w * scale)), 64)
        new_h = max(int(round(h * scale)), 64)
        img = cv2.resize(img, (new_w, new_h), interpolation=cv2.INTER_AREA)
        text_hints = [
            TextLabelHint(text=th.text, x_px=th.x_px * scale, y_px=th.y_px * scale)
            for th in text_hints
        ]

    return LoadedFloorPlan(rgb_image=img, text_hints=text_hints)
