export type RoomCategory =
  | 'living_room'
  | 'bedroom'
  | 'kitchen'
  | 'bathroom'
  | 'hallway'
  | 'storage'
  | 'balcony';

export interface Point2D {
  x: number;
  y: number;
}

export interface WallSegment {
  id: string;
  start_px: Point2D;
  end_px: Point2D;
  start_ft: Point2D;
  end_ft: Point2D;
  thickness_px: number;
  thickness_ft: number;
  length_ft: number;
}

export interface OpeningItem {
  id: string;
  kind: 'door' | 'window';
  wall_id: string | null;
  center_px: Point2D;
  center_ft: Point2D;
  width_px: number;
  width_ft: number;
  angle_rad: number;
  sill_height_ft: number;
  head_height_ft: number;
  swing_Clearance_ft: number;
}

export interface RoomPolygon {
  id: string;
  name: string;
  category: RoomCategory;
  polygon_px: Point2D[];
  polygon_ft: Point2D[];
  centroid_px: Point2D;
  centroid_ft: Point2D;
  area_sqft: number;
  usable_sqft: number;
  width_ft: number;
  depth_ft: number;
  color_hex: string;
}

export type FitStatus = 'valid' | 'warning' | 'collision';

export interface PlacedFurnitureItem {
  id: string;
  catalog_id: string;
  name: string;
  room_id: string | null;
  x_ft: number;
  z_ft: number;
  width_ft: number;
  depth_ft: number;
  height_ft: number;
  rotation_deg: number;
  status: FitStatus;
  issues: string[];
}

export interface FloorPlanAnalysis {
  plan_id: string;
  title: string;
  detector_backend: 'segformer_onnx' | 'architectural_cv';
  image_url: string;
  glb_url: string;
  image_width_px: number;
  image_height_px: number;
  pixels_per_foot: number;
  ceiling_height_ft: number;
  footprint_width_ft: number;
  footprint_depth_ft: number;
  total_area_sqft: number;
  total_usable_sqft: number;
  walls: WallSegment[];
  openings: OpeningItem[];
  rooms: RoomPolygon[];
  suggested_furniture: PlacedFurnitureItem[];
}

export interface SampleFloorPlanMeta {
  id: string;
  title: string;
  subtitle: string;
  filename: string;
}

export interface FurnitureCatalogItem {
  id: string;
  name: string;
  group: 'Bedroom' | 'Living' | 'Dining' | 'Office & Storage';
  width_ft: number;
  depth_ft: number;
  height_ft: number;
  color: string;
  accentColor: string;
}

export type ViewMode = 'dollhouse' | 'walkthrough' | 'split' | 'plan2d';
