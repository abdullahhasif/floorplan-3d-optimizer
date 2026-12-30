import {
  FitStatus,
  OpeningItem,
  PlacedFurnitureItem,
  Point2D,
  RoomPolygon,
  WallSegment,
} from './types';

const MIN_WALKWAY_CLEARANCE_FT = 2.0; // 24 inches minimum clearance warning threshold

export function getFurnitureCorners(item: PlacedFurnitureItem): Point2D[] {
  const hw = item.width_ft * 0.5;
  const hd = item.depth_ft * 0.5;
  const rad = (item.rotation_deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);

  const local: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ];

  return local.map(([lx, lz]) => ({
    x: item.x_ft + lx * cos - lz * sin,
    y: item.z_ft + lx * sin + lz * cos,
  }));
}

export function evaluateAllFurnitureFit(
  items: PlacedFurnitureItem[],
  rooms: RoomPolygon[],
  walls: WallSegment[],
  openings: OpeningItem[]
): PlacedFurnitureItem[] {
  const polys = items.map(getFurnitureCorners);
  const doors = openings.filter((o) => o.kind === 'door');

  return items.map((item, idx) => {
    const corners = polys[idx];
    const center: Point2D = { x: item.x_ft, y: item.z_ft };
    const issues: string[] = [];
    let status: FitStatus = 'valid';

    // 1. Identify host room
    const hostRoom = rooms.find((r) => pointInPolygon(center, r.polygon_ft)) ?? null;
    if (!hostRoom) {
      status = 'collision';
      issues.push('Placed outside interior room boundaries');
    }

    // 2. Wall collision check
    for (const wall of walls) {
      const clearDist = wall.thickness_ft * 0.5 + 0.04;
      if (obbToSegmentDistance(corners, wall.start_ft, wall.end_ft) < clearDist) {
        status = 'collision';
        issues.push('Intersects structural wall');
        break;
      }
    }

    // 3. Door swing clearance check
    for (const door of doors) {
      const swingRadius = Math.max(door.width_ft * 0.88, 2.5);
      if (polygonToPointDistance(corners, door.center_ft) < swingRadius) {
        status = 'collision';
        issues.push(`Blocks doorway swing (${door.width_ft.toFixed(1)} ft clearance)`);
        break;
      }
    }

    // 4. Furniture-to-furniture collision & 24" walking clearance check
    for (let j = 0; j < items.length; j++) {
      if (j === idx) continue;
      const otherCorners = polys[j];
      if (convexPolygonsOverlap(corners, otherCorners)) {
        status = 'collision';
        issues.push(`Overlaps ${items[j].name}`);
      } else if (status !== 'collision') {
        const gap = convexPolygonDistance(corners, otherCorners);
        if (gap < MIN_WALKWAY_CLEARANCE_FT) {
          status = 'warning';
          issues.push(
            `Tight walkway (${Math.round(gap * 12)}" < 24" min) next to ${items[j].name}`
          );
        }
      }
    }

    return {
      ...item,
      room_id: hostRoom ? hostRoom.id : null,
      status,
      issues,
    };
  });
}

export function pointInPolygon(pt: Point2D, poly: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function convexPolygonsOverlap(a: Point2D[], b: Point2D[]): boolean {
  // Separating Axis Theorem (SAT) for two 2D convex quads
  const axes: Point2D[] = [];
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i];
      const p2 = poly[(i + 1) % poly.length];
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      axes.push({ x: -dy / len, y: dx / len });
    }
  }

  for (const axis of axes) {
    let minA = Infinity;
    let maxA = -Infinity;
    for (const p of a) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }
    let minB = Infinity;
    let maxB = -Infinity;
    for (const p of b) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }
    if (maxA <= minB + 1e-4 || maxB <= minA + 1e-4) {
      return false;
    }
  }
  return true;
}

function convexPolygonDistance(a: Point2D[], b: Point2D[]): number {
  let minD = Infinity;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];
      const d = segmentToSegmentDistance(a1, a2, b1, b2);
      if (d < minD) minD = d;
    }
  }
  return minD;
}

function obbToSegmentDistance(corners: Point2D[], s0: Point2D, s1: Point2D): number {
  if (pointInPolygon(s0, corners) || pointInPolygon(s1, corners)) return 0;
  let minD = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const c1 = corners[i];
    const c2 = corners[(i + 1) % corners.length];
    const d = segmentToSegmentDistance(c1, c2, s0, s1);
    if (d < minD) minD = d;
  }
  return minD;
}

function polygonToPointDistance(corners: Point2D[], pt: Point2D): number {
  if (pointInPolygon(pt, corners)) return 0;
  let minD = Infinity;
  for (let i = 0; i < corners.length; i++) {
    const d = pointToSegmentDistance(pt, corners[i], corners[(i + 1) % corners.length]);
    if (d < minD) minD = d;
  }
  return minD;
}

function segmentToSegmentDistance(a1: Point2D, a2: Point2D, b1: Point2D, b2: Point2D): number {
  if (segmentsProperlyIntersect(a1, a2, b1, b2)) return 0;
  return Math.min(
    pointToSegmentDistance(a1, b1, b2),
    pointToSegmentDistance(a2, b1, b2),
    pointToSegmentDistance(b1, a1, a2),
    pointToSegmentDistance(b2, a1, a2)
  );
}

function segmentsProperlyIntersect(p1: Point2D, p2: Point2D, p3: Point2D, p4: Point2D): boolean {
  const ccw = (a: Point2D, b: Point2D, c: Point2D) =>
    (c.y - a.y) * (b.x - a.x) > (b.y - a.y) * (c.x - a.x);
  return ccw(p1, p3, p4) !== ccw(p2, p3, p4) && ccw(p1, p2, p3) !== ccw(p1, p2, p4);
}

function pointToSegmentDistance(p: Point2D, a: Point2D, b: Point2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
