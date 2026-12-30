from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field


RoomCategory = Literal[
    "living_room",
    "bedroom",
    "kitchen",
    "bathroom",
    "hallway",
    "storage",
    "balcony",
]


class Point2D(BaseModel):
    x: float
    y: float


class WallSegment(BaseModel):
    id: str
    start_px: Point2D
    end_px: Point2D
    start_ft: Point2D  # (x_ft, z_ft) in centered 3D floor coordinates
    end_ft: Point2D
    thickness_px: float
    thickness_ft: float
    length_ft: float


class OpeningItem(BaseModel):
    id: str
    kind: Literal["door", "window"]
    wall_id: Optional[str] = None
    center_px: Point2D
    center_ft: Point2D
    width_px: float
    width_ft: float
    angle_rad: float = 0.0  # orientation along wall in radians
    sill_height_ft: float = 0.0
    head_height_ft: float = 7.0
    swing_Clearance_ft: float = 3.0


class RoomPolygon(BaseModel):
    id: str
    name: str
    category: RoomCategory
    polygon_px: list[Point2D]
    polygon_ft: list[Point2D]
    centroid_px: Point2D
    centroid_ft: Point2D
    area_sqft: float
    usable_sqft: float
    width_ft: float
    depth_ft: float
    color_hex: str


class PlacedFurnitureItem(BaseModel):
    id: str
    catalog_id: str
    name: str
    room_id: Optional[str] = None
    x_ft: float
    z_ft: float
    width_ft: float
    depth_ft: float
    height_ft: float
    rotation_deg: float = 0.0
    status: Literal["valid", "warning", "collision"] = "valid"
    issues: list[str] = Field(default_factory=list)


class FloorPlanAnalysis(BaseModel):
    plan_id: str
    title: str
    detector_backend: Literal["segformer_onnx", "architectural_cv"]
    image_url: str
    glb_url: str
    image_width_px: int
    image_height_px: int
    pixels_per_foot: float
    ceiling_height_ft: float
    footprint_width_ft: float
    footprint_depth_ft: float
    total_area_sqft: float
    total_usable_sqft: float
    walls: list[WallSegment]
    openings: list[OpeningItem]
    rooms: list[RoomPolygon]
    suggested_furniture: list[PlacedFurnitureItem] = Field(default_factory=list)


class ScaleUpdateRequest(BaseModel):
    pixels_per_foot: float = Field(..., gt=1.0, lt=300.0)
    ceiling_height_ft: float = Field(default=9.0, ge=7.0, le=20.0)
