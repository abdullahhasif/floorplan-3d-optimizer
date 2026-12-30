from __future__ import annotations

import math
from shapely.affinity import rotate, translate
from shapely.geometry import Point, Polygon, box

from .models import OpeningItem, PlacedFurnitureItem, RoomPolygon

# Standard real-world furniture presets in feet (width_ft x depth_ft x height_ft)
FURNITURE_TEMPLATES: dict[str, tuple[str, float, float, float]] = {
    "king_bed": ("King Bed", 6.5, 6.8, 3.2),
    "queen_bed": ("Queen Bed", 5.2, 6.6, 3.1),
    "twin_bed": ("Twin Bed", 3.5, 6.5, 2.9),
    "l_sofa": ("L-Shaped Sectional", 8.5, 5.5, 2.8),
    "sofa_3seat": ("3-Seat Sofa", 7.0, 3.1, 2.8),
    "coffee_table": ("Coffee Table", 4.0, 2.2, 1.4),
    "tv_console": ("TV Media Console", 5.5, 1.5, 1.9),
    "dining_6p": ("6-Seat Dining Set", 6.5, 4.2, 2.6),
    "dining_4p": ("4-Seat Dining Set", 4.5, 3.8, 2.6),
    "wfh_desk": ("WFH Office Desk", 4.5, 2.3, 2.5),
    "wardrobe": ("Wardrobe Closet", 4.8, 2.0, 6.6),
}


def generate_smart_furniture_layout(
    rooms: list[RoomPolygon],
    openings: list[OpeningItem],
) -> list[PlacedFurnitureItem]:
    """
    Phase 5/6 Space Optimizer:
    Automatically tests candidate furniture items per room and places them where:
    - Entire footprint + 0.35 ft wall clearance fits inside the room polygon
    - Does NOT block any door swing clearance zone
    - Leaves >= 2.0 ft (24 in) walking clearance around other placed items
    """
    door_zones = [
        Point(op.center_ft.x, op.center_ft.y).buffer(max(op.width_ft * 0.95, 2.8), quad_segs=12)
        for op in openings
        if op.kind == "door"
    ]

    placed_all: list[PlacedFurnitureItem] = []
    item_counter = 1
    bedroom_seen = 0

    for room in rooms:
        poly = Polygon([(p.x, p.y) for p in room.polygon_ft])
        if not poly.is_valid:
            poly = poly.buffer(0)
        if poly.is_empty or poly.area < 45.0:
            continue

        candidates: list[str] = []
        if room.category == "living_room":
            candidates = (
                ["l_sofa", "tv_console"]
                if room.usable_sqft >= 200
                else ["sofa_3seat", "coffee_table", "tv_console"]
            )
        elif room.category == "bedroom":
            bedroom_seen += 1
            if bedroom_seen == 1 and room.usable_sqft >= 150:
                candidates = ["king_bed", "wfh_desk", "wardrobe"]
            elif room.usable_sqft >= 95:
                candidates = ["queen_bed", "wfh_desk"]
            else:
                candidates = ["twin_bed", "wfh_desk"]
        elif room.category == "kitchen" and room.usable_sqft >= 105:
            candidates = ["dining_6p"] if room.usable_sqft >= 180 else ["dining_4p"]

        safe_interior = poly.buffer(-0.35)
        if safe_interior.is_empty:
            continue

        room_placed_polys: list[Polygon] = []
        minx, minz, maxx, maxz = safe_interior.bounds

        for cat_id in candidates:
            label, w_ft, d_ft, h_ft = FURNITURE_TEMPLATES[cat_id]
            best_pose: tuple[float, float, float, float] | None = None  # (score, x, z, rot)

            # Search grid inside room bounds across 4 orthogonal orientations
            xs = _grid_steps(minx + 1.0, maxx - 1.0, step=1.0)
            zs = _grid_steps(minz + 1.0, maxz - 1.0, step=1.0)
            for rot_deg in (0.0, 90.0, 180.0, 270.0):
                for cx in xs:
                    for cz in zs:
                        fp = _footprint_polygon(cx, cz, w_ft, d_ft, rot_deg)
                        if not safe_interior.contains(fp):
                            continue
                        if any(fp.intersects(dz) for dz in door_zones):
                            continue
                        # Enforce >= 2.0 ft walkway clearance between furniture items
                        walkway_fp = fp.buffer(2.0, join_style=2)
                        if any(walkway_fp.intersects(prev) for prev in room_placed_polys):
                            continue

                        # Prefer backing snugly against a room wall (higher score when close to boundary)
                        wall_dist = poly.exterior.distance(fp)
                        score = -abs(wall_dist - 0.45)
                        if best_pose is None or score > best_pose[0]:
                            best_pose = (score, cx, cz, rot_deg)

            if best_pose is not None:
                _, bx, bz, brot = best_pose
                room_placed_polys.append(_footprint_polygon(bx, bz, w_ft, d_ft, brot))
                placed_all.append(
                    PlacedFurnitureItem(
                        id=f"furn_{item_counter}",
                        catalog_id=cat_id,
                        name=label,
                        room_id=room.id,
                        x_ft=round(bx, 2),
                        z_ft=round(bz, 2),
                        width_ft=w_ft,
                        depth_ft=d_ft,
                        height_ft=h_ft,
                        rotation_deg=brot,
                        status="valid",
                        issues=[],
                    )
                )
                item_counter += 1

    return placed_all


def _footprint_polygon(cx: float, cz: float, w_ft: float, d_ft: float, rot_deg: float) -> Polygon:
    rect = box(-w_ft * 0.5, -d_ft * 0.5, w_ft * 0.5, d_ft * 0.5)
    if rot_deg % 360.0 != 0.0:
        rect = rotate(rect, rot_deg, origin=(0.0, 0.0), use_radians=False)
    return translate(rect, xoff=cx, yoff=cz)


def _grid_steps(start: float, stop: float, step: float = 1.0) -> list[float]:
    if stop <= start:
        return [(start + stop) * 0.5]
    count = max(int(math.floor((stop - start) / step)) + 1, 1)
    return [start + i * step for i in range(count)]
