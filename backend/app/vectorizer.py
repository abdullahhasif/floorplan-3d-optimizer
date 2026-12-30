from __future__ import annotations

import math
import re
import cv2
import numpy as np
from shapely.geometry import LineString, Point, Polygon

from .detector import DetectionMasks
from .models import OpeningItem, Point2D, RoomCategory, RoomPolygon, WallSegment
from .pdf_loader import TextLabelHint

ROOM_CATEGORY_META: dict[int, tuple[RoomCategory, str, str]] = {
    4: ("living_room", "Living Room", "#6366f1"),
    5: ("bedroom", "Bedroom", "#14b8a6"),
    6: ("kitchen", "Kitchen", "#f59e0b"),
    7: ("bathroom", "Bathroom", "#38bdf8"),
    8: ("hallway", "Hallway", "#94a3b8"),
    9: ("storage", "Storage / Closet", "#a855f7"),
    10: ("balcony", "Balcony", "#22c55e"),
}


def px_to_ft(px: float, py: float, width_px: int, height_px: int, pixels_per_foot: float) -> Point2D:
    return Point2D(
        x=round((px - width_px * 0.5) / pixels_per_foot, 3),
        y=round((py - height_px * 0.5) / pixels_per_foot, 3),
    )


def estimate_default_scale(width_px: int, height_px: int, masks: DetectionMasks) -> float:
    """
    Estimates a sensible initial `pixels_per_foot` using detected door spans (standard interior door ~3.0 ft).
    Falls back to assuming main footprint spans ~38 ft.
    """
    door_spans: list[float] = []
    num_d, _, stats, _ = cv2.connectedComponentsWithStats(masks.door_mask, connectivity=8)
    for idx in range(1, num_d):
        dw = stats[idx, cv2.CC_STAT_WIDTH]
        dh = stats[idx, cv2.CC_STAT_HEIGHT]
        span = float(max(dw, dh))
        if 14.0 <= span <= 140.0:
            door_spans.append(span)

    if door_spans:
        median_door_px = float(np.median(door_spans))
        return round(float(np.clip(median_door_px / 3.0, 8.0, 80.0)), 2)

    wall_pts = np.argwhere(masks.wall_mask > 0)
    if len(wall_pts) > 50:
        y0, x0 = wall_pts.min(axis=0)
        y1, x1 = wall_pts.max(axis=0)
        span_px = float(max(x1 - x0, y1 - y0))
        return round(float(np.clip(span_px / 38.0, 8.0, 80.0)), 2)

    return round(max(width_px, height_px) / 42.0, 2)


def vectorize_floorplan(
    masks: DetectionMasks,
    width_px: int,
    height_px: int,
    pixels_per_foot: float,
    text_hints: list[TextLabelHint] | None = None,
) -> tuple[list[WallSegment], list[OpeningItem], list[RoomPolygon]]:
    """
    Phase 3: Converts pixel masks into clean centerline wall vectors, snapped door/window
    openings, and Shapely room polygons with usable square footage calculations.
    """
    text_hints = text_hints or []

    # Bridge openings temporarily so continuous wall axes decompose cleanly into straight bars
    combined_wall = cv2.bitwise_or(
        masks.wall_mask,
        cv2.bitwise_or(masks.door_mask, masks.window_mask),
    )

    walls = _extract_orthogonal_and_angled_walls(
        combined_wall, masks.wall_mask, width_px, height_px, pixels_per_foot
    )
    openings = _extract_and_snap_openings(
        masks.door_mask, masks.window_mask, walls, width_px, height_px, pixels_per_foot
    )
    rooms = _extract_room_polygons(
        masks.room_class_map, openings, text_hints, width_px, height_px, pixels_per_foot
    )
    return walls, openings, rooms


def _extract_orthogonal_and_angled_walls(
    combined_wall: np.ndarray,
    raw_wall: np.ndarray,
    width_px: int,
    height_px: int,
    pixels_per_foot: float,
) -> list[WallSegment]:
    # Estimate typical wall thickness in pixels via distance transform
    dist = cv2.distanceTransform((raw_wall > 0).astype(np.uint8), cv2.DIST_L2, 3)
    nonzero_d = dist[dist > 1.0]
    est_thickness_px = float(np.clip(np.percentile(nonzero_d, 85) * 2.0, 5.0, 28.0)) if len(nonzero_d) > 0 else 8.0

    bar_len = max(int(round(est_thickness_px * 2.2)), 14)

    # Separate horizontal and vertical wall runs cleanly using directional morphological opening
    kh = cv2.getStructuringElement(cv2.MORPH_RECT, (bar_len, 3))
    kv = cv2.getStructuringElement(cv2.MORPH_RECT, (3, bar_len))
    horiz_mask = cv2.morphologyEx(combined_wall, cv2.MORPH_OPEN, kh)
    vert_mask = cv2.morphologyEx(combined_wall, cv2.MORPH_OPEN, kv)

    segments: list[WallSegment] = []
    wall_counter = 1

    # Extract horizontal wall centerlines
    num_h, _, h_stats, _ = cv2.connectedComponentsWithStats(horiz_mask, connectivity=8)
    for idx in range(1, num_h):
        x = float(h_stats[idx, cv2.CC_STAT_LEFT])
        y = float(h_stats[idx, cv2.CC_STAT_TOP])
        w = float(h_stats[idx, cv2.CC_STAT_WIDTH])
        h = float(h_stats[idx, cv2.CC_STAT_HEIGHT])
        if w < bar_len * 0.8:
            continue
        cy = y + h * 0.5
        thick_px = float(np.clip(h, 4.0, est_thickness_px * 1.6))
        s_ft = px_to_ft(x, cy, width_px, height_px, pixels_per_foot)
        e_ft = px_to_ft(x + w, cy, width_px, height_px, pixels_per_foot)
        len_ft = round(math.hypot(e_ft.x - s_ft.x, e_ft.y - s_ft.y), 2)
        if len_ft >= 0.75:
            segments.append(
                WallSegment(
                    id=f"wall_{wall_counter}",
                    start_px=Point2D(x=round(x, 1), y=round(cy, 1)),
                    end_px=Point2D(x=round(x + w, 1), y=round(cy, 1)),
                    start_ft=s_ft,
                    end_ft=e_ft,
                    thickness_px=round(thick_px, 1),
                    thickness_ft=round(max(thick_px / pixels_per_foot, 0.35), 3),
                    length_ft=len_ft,
                )
            )
            wall_counter += 1

    # Extract vertical wall centerlines
    num_v, _, v_stats, _ = cv2.connectedComponentsWithStats(vert_mask, connectivity=8)
    for idx in range(1, num_v):
        x = float(v_stats[idx, cv2.CC_STAT_LEFT])
        y = float(v_stats[idx, cv2.CC_STAT_TOP])
        w = float(v_stats[idx, cv2.CC_STAT_WIDTH])
        h = float(v_stats[idx, cv2.CC_STAT_HEIGHT])
        if h < bar_len * 0.8:
            continue
        cx = x + w * 0.5
        thick_px = float(np.clip(w, 4.0, est_thickness_px * 1.6))
        s_ft = px_to_ft(cx, y, width_px, height_px, pixels_per_foot)
        e_ft = px_to_ft(cx, y + h, width_px, height_px, pixels_per_foot)
        len_ft = round(math.hypot(e_ft.x - s_ft.x, e_ft.y - s_ft.y), 2)
        if len_ft >= 0.75:
            segments.append(
                WallSegment(
                    id=f"wall_{wall_counter}",
                    start_px=Point2D(x=round(cx, 1), y=round(y, 1)),
                    end_px=Point2D(x=round(cx, 1), y=round(y + h, 1)),
                    start_ft=s_ft,
                    end_ft=e_ft,
                    thickness_px=round(thick_px, 1),
                    thickness_ft=round(max(thick_px / pixels_per_foot, 0.35), 3),
                    length_ft=len_ft,
                )
            )
            wall_counter += 1

    # Any diagonal wall residuals not captured by H/V decomposition
    covered = cv2.dilate(
        cv2.bitwise_or(horiz_mask, vert_mask),
        cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7)),
    )
    residual = cv2.subtract(combined_wall, covered)
    contours, _ = cv2.findContours(residual, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for cnt in contours:
        if cv2.contourArea(cnt) < bar_len * 4:
            continue
        rect = cv2.minAreaRect(cnt)
        (rcx, rcy), (rw, rh), angle_deg = rect
        length_px = max(rw, rh)
        thick_px = float(np.clip(min(rw, rh), 4.0, est_thickness_px * 1.5))
        if length_px < bar_len:
            continue
        theta = math.radians(angle_deg if rw >= rh else angle_deg + 90.0)
        dx = math.cos(theta) * length_px * 0.5
        dy = math.sin(theta) * length_px * 0.5
        sx, sy = rcx - dx, rcy - dy
        ex, ey = rcx + dx, rcy + dy
        s_ft = px_to_ft(sx, sy, width_px, height_px, pixels_per_foot)
        e_ft = px_to_ft(ex, ey, width_px, height_px, pixels_per_foot)
        len_ft = round(math.hypot(e_ft.x - s_ft.x, e_ft.y - s_ft.y), 2)
        if len_ft >= 1.0:
            segments.append(
                WallSegment(
                    id=f"wall_{wall_counter}",
                    start_px=Point2D(x=round(sx, 1), y=round(sy, 1)),
                    end_px=Point2D(x=round(ex, 1), y=round(ey, 1)),
                    start_ft=s_ft,
                    end_ft=e_ft,
                    thickness_px=round(thick_px, 1),
                    thickness_ft=round(max(thick_px / pixels_per_foot, 0.35), 3),
                    length_ft=len_ft,
                )
            )
            wall_counter += 1

    return segments


def _extract_and_snap_openings(
    door_mask: np.ndarray,
    window_mask: np.ndarray,
    walls: list[WallSegment],
    width_px: int,
    height_px: int,
    pixels_per_foot: float,
) -> list[OpeningItem]:
    wall_lines: list[tuple[WallSegment, LineString, float]] = []
    for w in walls:
        ls = LineString([(w.start_px.x, w.start_px.y), (w.end_px.x, w.end_px.y)])
        ang = math.atan2(w.end_px.y - w.start_px.y, w.end_px.x - w.start_px.x)
        wall_lines.append((w, ls, ang))

    items: list[OpeningItem] = []
    counter = 1
    for kind, mask in (("door", door_mask), ("window", window_mask)):
        num_c, _, stats, centroids = cv2.connectedComponentsWithStats(mask, connectivity=8)
        for idx in range(1, num_c):
            area = stats[idx, cv2.CC_STAT_AREA]
            bw = float(stats[idx, cv2.CC_STAT_WIDTH])
            bh = float(stats[idx, cv2.CC_STAT_HEIGHT])
            span_px = max(bw, bh)
            if area < 25 or span_px < 10:
                continue

            cx, cy = float(centroids[idx][0]), float(centroids[idx][1])
            pt = Point(cx, cy)

            best_wall: WallSegment | None = None
            best_proj: Point | None = None
            best_ang = 0.0 if bw >= bh else math.pi * 0.5
            best_dist = 1e9

            for w, ls, ang in wall_lines:
                d = ls.distance(pt)
                if d < best_dist:
                    best_dist = d
                    best_wall = w
                    best_proj = ls.interpolate(ls.project(pt))
                    best_ang = ang

            if best_wall is not None and best_proj is not None and best_dist <= max(best_wall.thickness_px * 2.5, 24.0):
                cx, cy = float(best_proj.x), float(best_proj.y)
                wall_id = best_wall.id
            else:
                wall_id = None

            width_ft = round(float(np.clip(span_px / pixels_per_foot, 1.8, 10.0)), 2)
            c_ft = px_to_ft(cx, cy, width_px, height_px, pixels_per_foot)

            items.append(
                OpeningItem(
                    id=f"{kind}_{counter}",
                    kind=kind,  # type: ignore[arg-type]
                    wall_id=wall_id,
                    center_px=Point2D(x=round(cx, 1), y=round(cy, 1)),
                    center_ft=c_ft,
                    width_px=round(span_px, 1),
                    width_ft=width_ft,
                    angle_rad=round(best_ang, 4),
                    sill_height_ft=0.0 if kind == "door" else 3.0,
                    head_height_ft=7.0,
                    swing_Clearance_ft=width_ft if kind == "door" else 0.0,
                )
            )
            counter += 1

    return items


def _extract_room_polygons(
    room_class_map: np.ndarray,
    openings: list[OpeningItem],
    text_hints: list[TextLabelHint],
    width_px: int,
    height_px: int,
    pixels_per_foot: float,
) -> list[RoomPolygon]:
    rooms: list[RoomPolygon] = []
    category_counts: dict[RoomCategory, int] = {}
    room_idx = 1

    # Door swing clearance circles in feet (subtracted from gross room area to compute true usable sq ft)
    door_zones = [
        Point(op.center_ft.x, op.center_ft.y).buffer(max(op.width_ft * 0.85, 2.5), quad_segs=12)
        for op in openings
        if op.kind == "door"
    ]

    binary_rooms = (room_class_map >= 4).astype(np.uint8) * 255
    num_r, r_labels, r_stats, _ = cv2.connectedComponentsWithStats(binary_rooms, connectivity=4)

    for idx in range(1, num_r):
        if r_stats[idx, cv2.CC_STAT_AREA] < 300:
            continue
        comp_u8 = ((r_labels == idx).astype(np.uint8)) * 255
        # Determine dominant class ID inside this room component
        vals = room_class_map[r_labels == idx]
        cid = int(np.bincount(vals).argmax())
        cat, default_label, color_hex = ROOM_CATEGORY_META.get(
            cid, ("bedroom", "Room", "#14b8a6")
        )

        # Smooth slightly and extract simplified polygon contour
        contours, _ = cv2.findContours(comp_u8, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        if not contours:
            continue
        cnt = max(contours, key=cv2.contourArea)
        peri = cv2.arcLength(cnt, True)
        approx = cv2.approxPolyDP(cnt, max(2.5, 0.008 * peri), True)
        if len(approx) < 3:
            continue

        pts_px = [Point2D(x=round(float(p[0][0]), 1), y=round(float(p[0][1]), 1)) for p in approx]
        pts_ft = [px_to_ft(p.x, p.y, width_px, height_px, pixels_per_foot) for p in pts_px]

        poly_ft = Polygon([(p.x, p.y) for p in pts_ft])
        if not poly_ft.is_valid:
            poly_ft = poly_ft.buffer(0)
        if poly_ft.is_empty or poly_ft.area < 6.0:
            continue
        if poly_ft.geom_type == "MultiPolygon":
            poly_ft = max(poly_ft.geoms, key=lambda g: g.area)

        gross_sqft = round(float(poly_ft.area), 1)

        # Usable square footage = gross room polygon minus overlapping door swing clearance zones & 4" baseboard margin
        usable_poly = poly_ft.buffer(-0.25)
        if usable_poly.is_empty:
            usable_poly = poly_ft
        for dz in door_zones:
            if usable_poly.intersects(dz):
                usable_poly = usable_poly.difference(dz)
        usable_sqft = round(max(float(usable_poly.area), gross_sqft * 0.62), 1)

        minx, minz, maxx, maxz = poly_ft.bounds
        cent_ft = poly_ft.representative_point()
        cent_px = Point2D(
            x=round(cent_ft.x * pixels_per_foot + width_px * 0.5, 1),
            y=round(cent_ft.y * pixels_per_foot + height_px * 0.5, 1),
        )

        # Check if an explicit PDF room title lies inside this room; also refine room category from title
        custom_name = _find_custom_room_title(comp_u8, text_hints)
        if custom_name:
            display_name = custom_name
            inferred_cid = _infer_category_from_title(custom_name)
            if inferred_cid is not None:
                cat, _, color_hex = ROOM_CATEGORY_META[inferred_cid]
        else:
            category_counts[cat] = category_counts.get(cat, 0) + 1
            count = category_counts[cat]
            display_name = default_label if count == 1 else f"{default_label} {count}"

        rooms.append(
            RoomPolygon(
                id=f"room_{room_idx}",
                name=display_name,
                category=cat,
                polygon_px=pts_px,
                polygon_ft=pts_ft,
                centroid_px=cent_px,
                centroid_ft=Point2D(x=round(float(cent_ft.x), 2), y=round(float(cent_ft.y), 2)),
                area_sqft=gross_sqft,
                usable_sqft=usable_sqft,
                width_ft=round(float(maxx - minx), 1),
                depth_ft=round(float(maxz - minz), 1),
                color_hex=color_hex,
            )
        )
        room_idx += 1

    # Sort rooms largest area first
    rooms.sort(key=lambda r: r.area_sqft, reverse=True)
    return rooms


_DIM_PATTERN = re.compile(
    r"\b\d+(?:\.\d+)?\s*(?:'|\"|ft|m)?\s*[x×]\s*\d+(?:\.\d+)?\s*(?:'|\"|ft|m)?",
    re.IGNORECASE,
)


def _find_custom_room_title(comp_u8: np.ndarray, text_hints: list[TextLabelHint]) -> str | None:
    h, w = comp_u8.shape
    for hint in text_hints:
        ix, iy = int(round(hint.x_px)), int(round(hint.y_px))
        if 0 <= ix < w and 0 <= iy < h and comp_u8[iy, ix] > 0:
            cleaned = _DIM_PATTERN.sub("", hint.text)
            cleaned = " ".join(cleaned.replace("\n", " ").split()).strip(" -·|'\"")
            if cleaned and any(ch.isalpha() for ch in cleaned) and len(cleaned) <= 28:
                return cleaned
    return None


def _infer_category_from_title(title: str) -> int | None:
    low = title.lower()
    mapping: list[tuple[tuple[str, ...], int]] = [
        (("living", "lounge", "family", "great room", "studio"), 4),
        (("bed", "master", "primary", "guest", "nursery"), 5),
        (("kitchen", "dining", "pantry"), 6),
        (("bath", "wc", "toilet", "powder", "restroom", "ensuite"), 7),
        (("hall", "foyer", "entry", "corridor", "lobby"), 8),
        (("closet", "storage", "laundry", "utility", "wardrobe"), 9),
        (("balcony", "patio", "terrace", "deck", "porch"), 10),
    ]
    for keys, cid in mapping:
        if any(k in low for k in keys):
            return cid
    return None
