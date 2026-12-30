from __future__ import annotations

import math
from pathlib import Path
import numpy as np
from shapely import constrained_delaunay_triangles
from shapely.geometry import Polygon as ShapelyPolygon
import trimesh

from .models import OpeningItem, RoomPolygon, WallSegment

# Soft architectural floor tint RGBA per room category
FLOOR_COLORS_RGBA: dict[str, list[int]] = {
    "living_room": [214, 198, 176, 255],  # warm oak wood
    "bedroom": [224, 212, 195, 255],      # light birch wood
    "kitchen": [212, 218, 224, 255],      # slate porcelain tile
    "bathroom": [199, 226, 238, 255],     # spa ceramic tile
    "hallway": [208, 196, 178, 255],      # matching oak corridor
    "storage": [198, 202, 208, 255],      # utility concrete
    "balcony": [182, 204, 184, 255],      # outdoor deck stone
}

WALL_COLOR_RGBA = [244, 245, 247, 255]      # crisp architectural off-white
WALL_CAP_RGBA = [51, 65, 85, 255]           # dark slate wall top cap (clean dollhouse look)
FRAME_COLOR_RGBA = [71, 85, 105, 255]       # architectural charcoal frame
DOOR_LEAF_RGBA = [161, 114, 74, 255]        # warm walnut door panel
GLASS_COLOR_RGBA = [125, 211, 252, 95]      # translucent sky glass
BASE_SLAB_RGBA = [30, 41, 59, 255]          # subtle dark foundation plinth


def build_floorplan_glb(
    walls: list[WallSegment],
    openings: list[OpeningItem],
    rooms: list[RoomPolygon],
    ceiling_height_ft: float,
    output_path: Path,
) -> Path:
    """
    Phase 4: Extrudes 2D walls, real walk-through door cutouts, translucent window
    openings, and room floor polygons into a standard binary glTF (.glb) scene.
    Coordinate system: +X right (ft), +Y up (ft), +Z forward/down-plan (ft).
    """
    scene = trimesh.Scene()

    wall_meshes: list[trimesh.Trimesh] = []
    frame_meshes: list[trimesh.Trimesh] = []
    door_meshes: list[trimesh.Trimesh] = []
    glass_meshes: list[trimesh.Trimesh] = []
    floor_meshes: list[trimesh.Trimesh] = []

    # Map openings to their host walls
    openings_by_wall: dict[str, list[OpeningItem]] = {}
    orphan_openings: list[OpeningItem] = []
    for op in openings:
        if op.wall_id:
            openings_by_wall.setdefault(op.wall_id, []).append(op)
        else:
            orphan_openings.append(op)

    # 1. Build walls with exact 1D interval splitting for door & window cutouts
    for wall in walls:
        sx, sz = wall.start_ft.x, wall.start_ft.y
        ex, ez = wall.end_ft.x, wall.end_ft.y
        dx, dz = ex - sx, ez - sz
        length = math.hypot(dx, dz)
        if length < 0.2:
            continue
        ux, uz = dx / length, dz / length
        thick = max(wall.thickness_ft, 0.38)

        wall_ops = openings_by_wall.get(wall.id, [])
        intervals: list[tuple[float, float, OpeningItem]] = []
        for op in wall_ops:
            # Project opening center onto wall axis [0, length]
            proj = (op.center_ft.x - sx) * ux + (op.center_ft.y - sz) * uz
            half_w = op.width_ft * 0.5
            t0 = max(0.08, proj - half_w)
            t1 = min(length - 0.08, proj + half_w)
            if t1 - t0 >= 0.8:
                intervals.append((t0, t1, op))

        intervals.sort(key=lambda item: item[0])
        # Prevent overlapping opening intervals on the same wall
        cleaned_intervals: list[tuple[float, float, OpeningItem]] = []
        cursor = 0.0
        for t0, t1, op in intervals:
            nt0 = max(t0, cursor + 0.05)
            if t1 - nt0 >= 0.75:
                cleaned_intervals.append((nt0, t1, op))
                cursor = t1

        # Solid wall spans + opening sills/headers/frames
        pos = 0.0
        for t0, t1, op in cleaned_intervals:
            if t0 - pos >= 0.08:
                wall_meshes.append(
                    _oriented_box(
                        sx + ux * pos,
                        sz + uz * pos,
                        sx + ux * t0,
                        sz + uz * t0,
                        thick,
                        0.0,
                        ceiling_height_ft,
                        WALL_COLOR_RGBA,
                        top_rgba=WALL_CAP_RGBA,
                    )
                )

            head_h = min(op.head_height_ft, ceiling_height_ft - 0.4)
            # Header lintel wall above door/window
            if ceiling_height_ft - head_h >= 0.15:
                wall_meshes.append(
                    _oriented_box(
                        sx + ux * t0,
                        sz + uz * t0,
                        sx + ux * t1,
                        sz + uz * t1,
                        thick,
                        head_h,
                        ceiling_height_ft,
                        WALL_COLOR_RGBA,
                        top_rgba=WALL_CAP_RGBA,
                    )
                )

            p0x, p0z = sx + ux * t0, sz + uz * t0
            p1x, p1z = sx + ux * t1, sz + uz * t1

            if op.kind == "window":
                sill_h = min(max(op.sill_height_ft, 2.2), head_h - 1.2)
                # Sill wall under window
                wall_meshes.append(
                    _oriented_box(p0x, p0z, p1x, p1z, thick, 0.0, sill_h, WALL_COLOR_RGBA)
                )
                # Window frame bars (bottom sill, top bar, left/right mullions)
                frame_t = thick * 1.08
                frame_meshes.append(
                    _oriented_box(p0x, p0z, p1x, p1z, frame_t, sill_h, sill_h + 0.14, FRAME_COLOR_RGBA)
                )
                frame_meshes.append(
                    _oriented_box(p0x, p0z, p1x, p1z, frame_t, head_h - 0.14, head_h, FRAME_COLOR_RGBA)
                )
                # Translucent window glass pane
                glass_meshes.append(
                    _oriented_box(
                        p0x,
                        p0z,
                        p1x,
                        p1z,
                        max(thick * 0.18, 0.08),
                        sill_h + 0.14,
                        head_h - 0.14,
                        GLASS_COLOR_RGBA,
                    )
                )
            else:
                # Door jambs + top frame + ajar walnut door leaf (open 28 deg so user can walk right through)
                jamb_w = 0.14
                frame_t = thick * 1.08
                frame_meshes.append(
                    _oriented_box(
                        p0x,
                        p0z,
                        p0x + ux * jamb_w,
                        p0z + uz * jamb_w,
                        frame_t,
                        0.0,
                        head_h,
                        FRAME_COLOR_RGBA,
                    )
                )
                frame_meshes.append(
                    _oriented_box(
                        p1x - ux * jamb_w,
                        p1z - uz * jamb_w,
                        p1x,
                        p1z,
                        frame_t,
                        0.0,
                        head_h,
                        FRAME_COLOR_RGBA,
                    )
                )
                frame_meshes.append(
                    _oriented_box(p0x, p0z, p1x, p1z, frame_t, head_h - 0.14, head_h, FRAME_COLOR_RGBA)
                )
                # Slightly ajar door panel hinged at p0
                door_len = max((t1 - t0) - jamb_w * 2.0, 1.2)
                base_ang = math.atan2(uz, ux)
                open_ang = base_ang + math.radians(32.0)
                hx, hz = p0x + ux * jamb_w, p0z + uz * jamb_w
                dx_leaf = hx + math.cos(open_ang) * door_len
                dz_leaf = hz + math.sin(open_ang) * door_len
                door_meshes.append(
                    _oriented_box(hx, hz, dx_leaf, dz_leaf, 0.14, 0.02, head_h - 0.14, DOOR_LEAF_RGBA)
                )

            pos = t1

        # Remaining solid wall tail
        if length - pos >= 0.08:
            wall_meshes.append(
                _oriented_box(
                    sx + ux * pos,
                    sz + uz * pos,
                    ex,
                    ez,
                    thick,
                    0.0,
                    ceiling_height_ft,
                    WALL_COLOR_RGBA,
                    top_rgba=WALL_CAP_RGBA,
                )
            )

    # 2. Build room floor slabs via pure-Python 2D ear-clipping triangulation
    all_xs: list[float] = []
    all_zs: list[float] = []
    for room in rooms:
        pts = [(p.x, p.y) for p in room.polygon_ft]
        for x, z in pts:
            all_xs.append(x)
            all_zs.append(z)
        rgba = FLOOR_COLORS_RGBA.get(room.category, [215, 205, 190, 255])
        slab = _extrude_2d_polygon_y(pts, y_bottom=0.0, y_top=0.08, rgba=rgba)
        if slab is not None:
            floor_meshes.append(slab)

    for w in walls:
        all_xs.extend([w.start_ft.x, w.end_ft.x])
        all_zs.extend([w.start_ft.y, w.end_ft.y])

    # Subtle architectural plinth under the whole floor plan so exterior gaps still have a clean floor plane
    if all_xs and all_zs:
        pad = 0.6
        min_x, max_x = min(all_xs) - pad, max(all_xs) + pad
        min_z, max_z = min(all_zs) - pad, max(all_zs) + pad
        plinth_pts = [(min_x, min_z), (max_x, min_z), (max_x, max_z), (min_x, max_z)]
        plinth = _extrude_2d_polygon_y(plinth_pts, y_bottom=-0.18, y_top=0.0, rgba=BASE_SLAB_RGBA)
        if plinth is not None:
            scene.add_geometry(plinth, node_name="foundation_plinth", geom_name="foundation_plinth")

    if floor_meshes:
        scene.add_geometry(
            trimesh.util.concatenate(floor_meshes),
            node_name="room_floors",
            geom_name="room_floors",
        )
    if wall_meshes:
        scene.add_geometry(
            trimesh.util.concatenate(wall_meshes),
            node_name="structural_walls",
            geom_name="structural_walls",
        )
    if frame_meshes:
        scene.add_geometry(
            trimesh.util.concatenate(frame_meshes),
            node_name="opening_frames",
            geom_name="opening_frames",
        )
    if door_meshes:
        scene.add_geometry(
            trimesh.util.concatenate(door_meshes),
            node_name="door_panels",
            geom_name="door_panels",
        )
    if glass_meshes:
        scene.add_geometry(
            trimesh.util.concatenate(glass_meshes),
            node_name="window_glass",
            geom_name="window_glass",
        )

    output_path.parent.mkdir(parents=True, exist_ok=True)
    glb_bytes = scene.export(file_type="glb")
    output_path.write_bytes(glb_bytes)
    return output_path


def _oriented_box(
    x0: float,
    z0: float,
    x1: float,
    z1: float,
    thickness: float,
    y_bottom: float,
    y_top: float,
    rgba: list[int],
    top_rgba: list[int] | None = None,
) -> trimesh.Trimesh:
    dx, dz = x1 - x0, z1 - z0
    length = max(math.hypot(dx, dz), 1e-4)
    ux, uz = dx / length, dz / length
    # Perpendicular normal in XZ plane
    nx, nz = -uz * (thickness * 0.5), ux * (thickness * 0.5)

    # Bottom 4 corners (CCW when viewed from +Y) and Top 4 corners
    verts = np.array(
        [
            [x0 - nx, y_bottom, z0 - nz],  # 0
            [x1 - nx, y_bottom, z1 - nz],  # 1
            [x1 + nx, y_bottom, z1 + nz],  # 2
            [x0 + nx, y_bottom, z0 + nz],  # 3
            [x0 - nx, y_top, z0 - nz],     # 4
            [x1 - nx, y_top, z1 - nz],     # 5
            [x1 + nx, y_top, z1 + nz],     # 6
            [x0 + nx, y_top, z0 + nz],     # 7
        ],
        dtype=np.float64,
    )

    # Right-handed outward-facing triangles (remember X x Y = Z)
    faces = np.array(
        [
            # Bottom (-Y)
            [0, 1, 2], [0, 2, 3],
            # Top (+Y): normal (0, 1, 0) -> (5-4)x(7-4) = (+X) x (+Z) = -Y, so reverse -> [4, 7, 6], [4, 6, 5]
            [4, 7, 6], [4, 6, 5],
            # Side -N (0,1,5,4)
            [0, 4, 5], [0, 5, 1],
            # Side +N (3,2,6,7)
            [3, 2, 6], [3, 6, 7],
            # Start cap (0,3,7,4)
            [0, 3, 7], [0, 7, 4],
            # End cap (1,5,6,2)
            [1, 5, 6], [1, 6, 2],
        ],
        dtype=np.int64,
    )

    face_colors = np.tile(np.array(rgba, dtype=np.uint8), (len(faces), 1))
    if top_rgba is not None:
        face_colors[2] = np.array(top_rgba, dtype=np.uint8)
        face_colors[3] = np.array(top_rgba, dtype=np.uint8)

    mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
    mesh.visual.face_colors = face_colors
    return mesh


def _extrude_2d_polygon_y(
    pts_xz: list[tuple[float, float]],
    y_bottom: float,
    y_top: float,
    rgba: list[int],
) -> trimesh.Trimesh | None:
    # Deduplicate consecutive identical vertices
    clean: list[tuple[float, float]] = []
    for p in pts_xz:
        if not clean or math.hypot(p[0] - clean[-1][0], p[1] - clean[-1][1]) > 1e-3:
            clean.append(p)
    if len(clean) >= 2 and math.hypot(clean[0][0] - clean[-1][0], clean[0][1] - clean[-1][1]) <= 1e-3:
        clean.pop()
    if len(clean) < 3:
        return None

    poly = ShapelyPolygon(clean)
    if not poly.is_valid:
        poly = poly.buffer(0)
    if poly.is_empty:
        return None
    if poly.geom_type == "MultiPolygon":
        poly = max(poly.geoms, key=lambda g: g.area)

    tri_collection = constrained_delaunay_triangles(poly)
    tri_polys = [
        g for g in tri_collection.geoms
        if g.geom_type == "Polygon" and poly.contains(g.representative_point())
    ]
    if not tri_polys:
        return None

    verts_list: list[list[float]] = []
    faces_list: list[list[int]] = []

    for tri in tri_polys:
        coords = list(tri.exterior.coords)[:3]
        if len(coords) < 3:
            continue
        (x0, z0), (x1, z1), (x2, z2) = coords
        # Ensure positive 2D signed area in XZ so top face normal points +Y cleanly
        signed = (x1 - x0) * (z2 - z0) - (z1 - z0) * (x2 - x0)
        if signed < 0:
            (x1, z1), (x2, z2) = (x2, z2), (x1, z1)

        base = len(verts_list)
        verts_list.extend([
            [x0, y_bottom, z0], [x1, y_bottom, z1], [x2, y_bottom, z2],
            [x0, y_top, z0],    [x1, y_top, z1],    [x2, y_top, z2],
        ])
        # Top (+Y) & Bottom (-Y)
        faces_list.append([base + 3, base + 5, base + 4])
        faces_list.append([base + 0, base + 1, base + 2])

    # Add perimeter side skirt from exterior ring
    ext = list(poly.exterior.coords)[:-1]
    if len(ext) >= 3:
        s_base = len(verts_list)
        m = len(ext)
        for x, z in ext:
            verts_list.append([x, y_bottom, z])
        for x, z in ext:
            verts_list.append([x, y_top, z])
        for i in range(m):
            j = (i + 1) % m
            faces_list.append([s_base + i, s_base + j, s_base + j + m])
            faces_list.append([s_base + i, s_base + j + m, s_base + i + m])

    if not faces_list:
        return None

    face_arr = np.array(faces_list, dtype=np.int64)
    mesh = trimesh.Trimesh(vertices=np.array(verts_list, dtype=np.float64), faces=face_arr, process=False)
    mesh.visual.face_colors = np.tile(np.array(rgba, dtype=np.uint8), (len(face_arr), 1))
    return mesh


def _ear_clip_triangulate(poly: list[tuple[float, float]]) -> list[tuple[int, int, int]]:
    """Pure-Python 2D ear-clipping triangulator for convex and concave room polygons."""
    idxs = list(range(len(poly)))
    tris: list[tuple[int, int, int]] = []
    guard = 0
    max_iters = len(poly) * len(poly) + 20

    def cross2d(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> float:
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    def point_in_tri(
        p: tuple[float, float],
        a: tuple[float, float],
        b: tuple[float, float],
        c: tuple[float, float],
    ) -> bool:
        c1 = cross2d(a, b, p)
        c2 = cross2d(b, c, p)
        c3 = cross2d(c, a, p)
        return (c1 >= -1e-6 and c2 >= -1e-6 and c3 >= -1e-6)

    while len(idxs) > 3 and guard < max_iters:
        guard += 1
        ear_found = False
        m = len(idxs)
        for i in range(m):
            i_prev = idxs[(i - 1) % m]
            i_curr = idxs[i]
            i_next = idxs[(i + 1) % m]
            a, b, c = poly[i_prev], poly[i_curr], poly[i_next]
            if cross2d(a, b, c) <= 1e-6:
                continue
            if any(
                point_in_tri(poly[other], a, b, c)
                for other in idxs
                if other not in (i_prev, i_curr, i_next)
            ):
                continue
            tris.append((i_prev, i_curr, i_next))
            idxs.pop(i)
            ear_found = True
            break
        if not ear_found:
            # Fallback fan if degenerate self-touching vertex exists
            for i in range(1, len(idxs) - 1):
                tris.append((idxs[0], idxs[i], idxs[i + 1]))
            return tris

    if len(idxs) == 3:
        tris.append((idxs[0], idxs[1], idxs[2]))
    return tris
