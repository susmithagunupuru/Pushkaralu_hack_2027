
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator


TrafficLevel = Literal["low", "moderate", "heavy", "closed"]
LotStatus = Literal["OPERATIONAL", "NEAR_FULL", "FULL", "MAINTENANCE", "CLOSED"]


class ScoringWeights(BaseModel):
    capacity: float = Field(ge=0.0, default=0.25)
    congestion: float = Field(ge=0.0, default=0.20)
    ghat_distance: float = Field(ge=0.0, default=0.25)
    occupancy: float = Field(ge=0.0, default=0.15)
    accessibility: float = Field(ge=0.0, default=0.15)


class Coordinates(BaseModel):
    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)


class CandidateParkingLot(BaseModel):
    id: str
    code: str
    name: str
    associated_ghat: str
    allowed_vehicle_types: list[str]

    total_capacity: int = Field(ge=1)
    occupied_count: int = Field(ge=0)
    reserved_count: int = Field(ge=0)
    disabled_count: int = Field(ge=0, default=0)
    available_slots: int = Field(ge=0)

    distance_to_ghat_km: float = Field(ge=0.0)
    shuttle_freq_min: int = Field(ge=1, default=5)

    traffic_congestion_level: TrafficLevel = "moderate"
    traffic_data_source: str = "configurable_demo"

    road_accessibility_score: float = Field(
        ge=0.0,
        le=1.0,
        default=1.0
    )

    status: LotStatus = "OPERATIONAL"

    latitude: float = Field(ge=-90.0, le=90.0)
    longitude: float = Field(ge=-180.0, le=180.0)

    @model_validator(mode="after")
    def validate_capacity_counts(self):
        used_slots = (
            self.occupied_count
            + self.reserved_count
            + self.disabled_count
        )

        if used_slots > self.total_capacity:
            raise ValueError(
                "Occupied, reserved, and disabled slots "
                "cannot exceed total capacity"
            )

        calculated_available = self.total_capacity - used_slots

        if self.available_slots != calculated_available:
            raise ValueError(
                f"available_slots must be {calculated_available}, "
                f"but received {self.available_slots}"
            )

        return self


class AllocationScoreRequest(BaseModel):
    destination_ghat: str = Field(min_length=1)
    destination_coords: Optional[Coordinates] = None
    vehicle_type: str = Field(min_length=1)
    passengers: int = Field(ge=1, le=100, default=1)
    origin_coords: Optional[Coordinates] = None
    weights: Optional[ScoringWeights] = None
    candidates: list[CandidateParkingLot] = Field(default_factory=list)


class ScoreBreakdown(BaseModel):
    capacity_score: float
    congestion_score: float
    ghat_distance_score: float
    occupancy_score: float
    accessibility_score: float
    effective_ghat_distance_km: float
    same_ghat_match: bool
    traffic_congestion_level: str
    traffic_data_source: str
    weights_used: ScoringWeights


class RankedLotResult(BaseModel):
    lot_id: str
    lot_code: str
    lot_name: str
    total_score: float
    available_slots: int
    breakdown: ScoreBreakdown


class ExcludedLot(BaseModel):
    lot_id: str
    lot_code: str
    reason: str


class AllocationScoreResponse(BaseModel):
    selected_lot: Optional[RankedLotResult] = None
    ranked_lots: list[RankedLotResult] = Field(default_factory=list)
    excluded_lots: list[ExcludedLot] = Field(default_factory=list)
    demo_traffic_mode: bool = True
