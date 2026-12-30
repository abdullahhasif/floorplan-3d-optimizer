from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Literal
import cv2
import numpy as np
import onnxruntime as ort

from .pdf_loader import TextLabelHint

# 11-class schema shared with notebooks/cubicasa5k_segformer_training.ipynb
CLASS_NAMES = [
    "background",   # 0
    "wall",         # 1
    "door",         # 2
    "window",       # 3
    "living_room",  # 4
    "bedroom",      # 5
    "kitchen",      # 6
    "bathroom",     # 7
    "hallway",      # 8
    "storage",      # 9
    "balcony",      # 10
]

IMAGENET_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
IMAGENET_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


@dataclass
class DetectionMasks:
    backend: Literal["segformer_onnx", "architectural_cv"]
    wall_mask: np.ndarray     # uint8 (0 or 255)
    door_mask: np.ndarray     # uint8 (0 or 255)
    window_mask: np.ndarray   # uint8 (0 or 255)
    room_class_map: np.ndarray  # uint8 (0 or 4..10)


class FloorPlanDetector:
    """
    Phase 2 Detector:
    - Automatically runs `backend/weights/cubicasa_segformer.onnx` (trained via the Colab A100/L4 notebook)
      when present.
    - Seamlessly falls back to a precision morphological + gap-analysis architectural CV engine so
      PDF/image floor plans work immediately out of the box.
    """

    def __init__(self, weights_dir: Path):
        self.weights_path = weights_dir / "cubicasa_segformer.onnx"
        self.ort_session: ort.InferenceSession | None = None
        self._try_load_onnx()

    def _try_load_onnx(self) -> None:
        if self.weights_path.exists():
            providers = ["CPUExecutionProvider"]
            available = ort.get_available_providers()
            if "CUDAExecutionProvider" in available:
                providers.insert(0, "CUDAExecutionProvider")
            self.ort_session = ort.InferenceSession(str(self.weights_path), providers=providers)

    def detect(self, rgb_image: np.ndarray, text_hints: list[TextLabelHint] | None = None) -> DetectionMasks:
        self._try_load_onnx()
        if self.ort_session is not None:
            return self._detect_onnx(rgb_image)
        return self._detect_architectural_cv(rgb_image, text_hints or [])

    def _detect_onnx(self, rgb_image: np.ndarray) -> DetectionMasks:
        assert self.ort_session is not None
        h, w = rgb_image.shape[:2]
        target = 512
        scale = target / float(max(h, w))
        nw, nh = int(round(w * scale)), int(round(h * scale))
        resized = cv2.resize(rgb_image, (nw, nh), interpolation=cv2.INTER_LINEAR)

        canvas = np.full((target, target, 3), 255, dtype=np.uint8)
        canvas[:nh, :nw] = resized

        norm = (canvas.astype(np.float32) / 255.0 - IMAGENET_MEAN) / IMAGENET_STD
        tensor = np.transpose(norm, (2, 0, 1))[None, ...]  # [1, 3, 512, 512]

        logits = self.ort_session.run(["logits"], {"pixel_values": tensor})[0][0]  # [11, 512, 512]
        pred = np.argmax(logits, axis=0).astype(np.uint8)[:nh, :nw]
        pred_full = cv2.resize(pred, (w, h), interpolation=cv2.INTER_NEAREST)

        wall_mask = np.where(pred_full == 1, 255, 0).astype(np.uint8)
        door_mask = np.where(pred_full == 2, 255, 0).astype(np.uint8)
        window_mask = np.where(pred_full == 3, 255, 0).astype(np.uint8)
        room_map = np.where(pred_full >= 4, pred_full, 0).astype(np.uint8)

        return DetectionMasks(
            backend="segformer_onnx",
            wall_mask=wall_mask,
            door_mask=door_mask,
            window_mask=window_mask,
            room_class_map=room_map,
        )

    def _detect_architectural_cv(
        self, rgb_image: np.ndarray, text_hints: list[TextLabelHint]
    ) -> DetectionMasks:
        """
        High-precision morphological floor plan segmentation for standard 2D architectural drawings:
        1. Extracts structural thick walls (filtering out thin text, gridlines, and door swing arcs).
        2. Detects colored or double-line window markers and collinear wall openings (doors & windows).
        3. Seals openings to extract exact watertight room regions via connected components.
        4. Classifies room types using embedded PDF text hints + geometric room heuristics.
        """
        h, w = rgb_image.shape[:2]
        gray = cv2.cvtColor(rgb_image, cv2.COLOR_RGB2GRAY)

        r = rgb_image[:, :, 0].astype(np.int16)
        g = rgb_image[:, :, 1].astype(np.int16)
        b = rgb_image[:, :, 2].astype(np.int16)

        # 1. Color cues (many architectural drawings tint windows cyan/blue and doors amber/brown)
        blue_window_cue = ((b - r > 28) & (b > 110) & (gray < 235)).astype(np.uint8) * 255
        amber_door_cue = ((r - b > 35) & (r > 120) & (g > 70) & (gray < 230)).astype(np.uint8) * 255

        # 2. Structural wall mask: thick dark strokes
        dark_binary = (gray < 105).astype(np.uint8) * 255
        # Remove color cues from dark wall candidates
        dark_binary = cv2.bitwise_and(dark_binary, cv2.bitwise_not(blue_window_cue))

        # Adaptive minimum thickness based on image resolution so thin text & swing arcs vanish
        min_wall_px = max(4, int(round(min(h, w) * 0.006)))
        k_open = cv2.getStructuringElement(cv2.MORPH_RECT, (min_wall_px, min_wall_px))
        thick_walls = cv2.morphologyEx(dark_binary, cv2.MORPH_OPEN, k_open)

        # Filter out tiny isolated dark blobs (e.g., bold letters or icons)
        num_w, w_labels, w_stats, _ = cv2.connectedComponentsWithStats(thick_walls, connectivity=8)
        clean_walls = np.zeros_like(thick_walls)
        min_wall_area = max(90, min_wall_px * min_wall_px * 3)
        for idx in range(1, num_w):
            area = w_stats[idx, cv2.CC_STAT_AREA]
            bw = w_stats[idx, cv2.CC_STAT_WIDTH]
            bh = w_stats[idx, cv2.CC_STAT_HEIGHT]
            if area >= min_wall_area and max(bw, bh) >= min_wall_px * 2.5:
                clean_walls[w_labels == idx] = 255

        # 3. Directional collinear gap bridging (supports corner doorways without bridging across rooms!)
        wall_bar_px = max(min_wall_px * 3, 16)
        horiz_walls = cv2.morphologyEx(
            clean_walls,
            cv2.MORPH_OPEN,
            cv2.getStructuringElement(cv2.MORPH_RECT, (wall_bar_px, max(3, min_wall_px - 1))),
        )
        vert_walls = cv2.morphologyEx(
            clean_walls,
            cv2.MORPH_OPEN,
            cv2.getStructuringElement(cv2.MORPH_RECT, (max(3, min_wall_px - 1), wall_bar_px)),
        )

        max_opening_px = max(36, int(round(min(h, w) * 0.14)))
        pad_px = max_opening_px + 4
        padded_walls = np.pad(clean_walls, pad_px, mode="constant", constant_values=0)

        kh = cv2.getStructuringElement(cv2.MORPH_RECT, (max_opening_px, 1))
        kv = cv2.getStructuringElement(cv2.MORPH_RECT, (1, max_opening_px))

        raw_bridge_h = cv2.subtract(
            cv2.morphologyEx(padded_walls, cv2.MORPH_CLOSE, kh), padded_walls
        )[pad_px:-pad_px, pad_px:-pad_px]
        raw_bridge_v = cv2.subtract(
            cv2.morphologyEx(padded_walls, cv2.MORPH_CLOSE, kv), padded_walls
        )[pad_px:-pad_px, pad_px:-pad_px]

        # Require at least one collinear wall bar along the bridged axis so parallel walls across a room never bridge
        horiz_band = cv2.dilate(
            horiz_walls, cv2.getStructuringElement(cv2.MORPH_RECT, (max_opening_px + 6, 3))
        )
        vert_band = cv2.dilate(
            vert_walls, cv2.getStructuringElement(cv2.MORPH_RECT, (3, max_opening_px + 6))
        )
        bridged_gaps = cv2.bitwise_or(
            cv2.bitwise_and(raw_bridge_h, horiz_band),
            cv2.bitwise_and(raw_bridge_v, vert_band),
        )
        k_gap_clean = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
        bridged_gaps = cv2.morphologyEx(bridged_gaps, cv2.MORPH_OPEN, k_gap_clean)

        # Always preserve explicit architectural color cues (blue/cyan windows, amber doors) cleanly
        color_openings = cv2.bitwise_or(blue_window_cue, amber_door_cue)
        all_openings_raw = cv2.bitwise_or(bridged_gaps, color_openings)

        # Seal building envelope (walls + openings) to isolate interior rooms
        sealed_barriers = cv2.bitwise_or(
            clean_walls, cv2.dilate(all_openings_raw, k_gap_clean, iterations=1)
        )
        sealed_barriers = cv2.dilate(sealed_barriers, k_gap_clean, iterations=1)

        free_space = cv2.bitwise_not(sealed_barriers)
        padded = np.pad(free_space, 1, mode="constant", constant_values=255)
        ff_mask = np.zeros((padded.shape[0] + 2, padded.shape[1] + 2), dtype=np.uint8)
        exterior = padded.copy()
        cv2.floodFill(exterior, ff_mask, (0, 0), 128)
        exterior_mask = (exterior[1:-1, 1:-1] == 128).astype(np.uint8) * 255
        interior_rooms_mask = ((free_space == 255) & (exterior_mask == 0)).astype(np.uint8) * 255

        # 4. Classify each opening into Door vs Window:
        # First assign explicit color-cued windows & doors directly so they never fuse with monochrome bridges
        door_mask = amber_door_cue.copy()
        window_mask = blue_window_cue.copy()

        thin_strokes = cv2.subtract((gray < 185).astype(np.uint8) * 255, clean_walls)
        ext_dilated = cv2.dilate(exterior_mask, cv2.getStructuringElement(cv2.MORPH_RECT, (11, 11)))
        already_cued = cv2.dilate(color_openings, k_gap_clean, iterations=2)
        mono_only_gaps = cv2.subtract(bridged_gaps, already_cued)

        num_o, o_labels, o_stats, _ = cv2.connectedComponentsWithStats(mono_only_gaps, connectivity=8)
        for idx in range(1, num_o):
            area = o_stats[idx, cv2.CC_STAT_AREA]
            ow = o_stats[idx, cv2.CC_STAT_WIDTH]
            oh = o_stats[idx, cv2.CC_STAT_HEIGHT]
            span = max(ow, oh)
            thickness = min(ow, oh)
            if area < 30 or span < 12 or span > max_opening_px * 1.25 or thickness > min_wall_px * 6:
                continue

            comp = (o_labels == idx)
            touches_exterior = np.count_nonzero(ext_dilated[comp]) > 0
            thin_ratio = np.count_nonzero(thin_strokes[comp]) / float(max(area, 1))

            if touches_exterior and thin_ratio >= 0.16:
                window_mask[comp] = 255
            else:
                door_mask[comp] = 255

        # 5. Connected components on interior rooms + semantic room classification
        room_class_map = np.zeros((h, w), dtype=np.uint8)
        num_r, r_labels, r_stats, r_centroids = cv2.connectedComponentsWithStats(
            interior_rooms_mask, connectivity=4
        )

        valid_rooms: list[tuple[int, int]] = []
        min_room_area = max(400, int(h * w * 0.008))
        for ridx in range(1, num_r):
            area = int(r_stats[ridx, cv2.CC_STAT_AREA])
            if area >= min_room_area:
                valid_rooms.append((ridx, area))

        # Sort largest to smallest for clean fallback heuristics
        valid_rooms.sort(key=lambda item: item[1], reverse=True)
        total_interior_area = max(sum(a for _, a in valid_rooms), 1)

        assigned_living = False
        assigned_kitchen = False
        for rank, (ridx, area) in enumerate(valid_rooms):
            comp = (r_labels == ridx)
            # Slightly dilate room mask so it meets wall inner faces cleanly
            cid = self._match_room_category_from_hints(comp, text_hints)
            if cid is None:
                rw = r_stats[ridx, cv2.CC_STAT_WIDTH]
                rh = r_stats[ridx, cv2.CC_STAT_HEIGHT]
                aspect = max(rw, rh) / float(max(min(rw, rh), 1))
                share = area / float(total_interior_area)
                if not assigned_living and rank == 0:
                    cid = 4  # living_room
                    assigned_living = True
                elif aspect >= 2.6 and share < 0.18:
                    cid = 8  # hallway
                elif share < 0.085:
                    cid = 7  # bathroom
                elif not assigned_kitchen and 0.085 <= share <= 0.22:
                    cid = 6  # kitchen
                    assigned_kitchen = True
                else:
                    cid = 5  # bedroom
            else:
                if cid == 4:
                    assigned_living = True
                elif cid == 6:
                    assigned_kitchen = True

            room_class_map[comp] = cid

        return DetectionMasks(
            backend="architectural_cv",
            wall_mask=clean_walls,
            door_mask=door_mask,
            window_mask=window_mask,
            room_class_map=room_class_map,
        )

    @staticmethod
    def _match_room_category_from_hints(
        comp_mask: np.ndarray, text_hints: list[TextLabelHint]
    ) -> int | None:
        h, w = comp_mask.shape
        keyword_map: list[tuple[tuple[str, ...], int]] = [
            (("living", "lounge", "family", "great room", "studio"), 4),
            (("bed", "master", "primary", "guest", "nursery"), 5),
            (("kitchen", "dining", "pantry"), 6),
            (("bath", "wc", "toilet", "powder", "restroom", "ensuite"), 7),
            (("hall", "foyer", "entry", "corridor", "lobby"), 8),
            (("closet", "storage", "laundry", "utility", "wardrobe", "walk-in"), 9),
            (("balcony", "patio", "terrace", "deck", "porch"), 10),
        ]
        for hint in text_hints:
            ix, iy = int(round(hint.x_px)), int(round(hint.y_px))
            if 0 <= ix < w and 0 <= iy < h and comp_mask[iy, ix]:
                low = hint.text.lower()
                for keys, cid in keyword_map:
                    if any(k in low for k in keys):
                        return cid
        return None
