
import math
from typing import Optional

from .config import settings
from .schemas import (
    AllocationScoreRequest,
    AllocationScoreResponse,
    CandidateParkingLot,
    Coordinates,
    ExcludedLot,
    RankedLotResult,
    ScoreBreakdown,
    ScoringWeights,
)


CONGESTION_SCORES = {
    "low": 100.0,
    "moderate": 68.0,
    "heavy": 25.0,
    "closed": 0.0,
}


def haversine_km(
    lat1: float,
    lon1: float,
    lat2: float,
    lon2: float,
) -> float:
    radius_km = 6371.0

    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)

    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lon / 2) ** 2
    )

    return 2 * radius_km * math.asin(
        min(1.0, math.sqrt(a))
    )


def normalize_weights(
    raw: Optional[ScoringWeights],
) -> ScoringWeights:

    base = raw or ScoringWeights(
        capacity=settings.weight_capacity,
        congestion=settings.weight_congestion,
        ghat_distance=settings.weight_ghat_distance,
        occupancy=settings.weight_occupancy,
        accessibility=settings.weight_accessibility,
    )

    total = (
        base.capacity
        + base.congestion
        + base.ghat_distance
        + base.occupancy
        + base.accessibility
    )

    if total <= 0:
        return ScoringWeights()

    return ScoringWeights(
        capacity=round(base.capacity / total, 4),
        congestion=round(base.congestion / total, 4),
        ghat_distance=round(base.ghat_distance / total, 4),
        occupancy=round(base.occupancy / total, 4),
        accessibility=round(base.accessibility / total, 4),
    )


def calculate_available_slots(lot: CandidateParkingLot) -> int:
    return (
        lot.total_capacity
        - lot.occupied_count
        - lot.reserved_count
        - lot.disabled_count
    )


def check_exclusion_reason(
    lot: CandidateParkingLot,
    vehicle_type: str,
) -> Optional[str]:

    if lot.status in {"FULL", "MAINTENANCE", "CLOSED"}:
        return f"Lot status is {lot.status}"

    if calculate_available_slots(lot) <= 0:
        return "No available slots remaining"

    if lot.traffic_congestion_level == "closed":
        return "Access road is closed"

    if lot.road_accessibility_score <= 0.0:
        return "Road is inaccessible"

    if vehicle_type not in lot.allowed_vehicle_types:
        return (
            f"Vehicle type '{vehicle_type}' "
            "not permitted in this lot"
        )

    return None


def score_candidate_lot(
    lot: CandidateParkingLot,
    destination_ghat: str,
    destination_coords: Optional[Coordinates],
    weights: ScoringWeights,
) -> RankedLotResult:

    available_slots = calculate_available_slots(lot)

    # 1. Available parking capacity score (0..100)

    free_ratio = min(
        1.0,
        max(
            0.0,
            available_slots / max(1, lot.total_capacity),
        ),
    )

    absolute_buffer = min(
        1.0,
        available_slots / 400.0,
    )

    capacity_score = round(
        (0.7 * free_ratio + 0.3 * absolute_buffer) * 100.0,
        2,
    )

    # 2. Road congestion score (0..100)

    congestion_score = CONGESTION_SCORES.get(
        lot.traffic_congestion_level,
        60.0,
    )

    # 3. Distance from destination ghat score (0..100)

    same_ghat_match = (
        lot.associated_ghat.strip().lower()
        == destination_ghat.strip().lower()
    )

    if same_ghat_match:
        effective_dist_km = lot.distance_to_ghat_km

    elif destination_coords is not None:
        effective_dist_km = round(
            haversine_km(
                lot.latitude,
                lot.longitude,
                destination_coords.latitude,
                destination_coords.longitude,
            ),
            2,
        )

    else:
        effective_dist_km = round(
            lot.distance_to_ghat_km + 3.5,
            2,
        )

    base_dist_score = max(
        0.0,
        100.0 - effective_dist_km * 14.0,
    )

    ghat_affinity_bonus = 18.0 if same_ghat_match else 0.0

    ghat_distance_score = round(
        min(
            100.0,
            base_dist_score * 0.82 + ghat_affinity_bonus,
        ),
        2,
    )

    # 4. Parking occupancy score (0..100)

    used = (
        lot.occupied_count
        + lot.reserved_count
        + lot.disabled_count
    )

    occupancy_ratio = min(
        1.0,
        max(
            0.0,
            used / max(1, lot.total_capacity),
        ),
    )

    occupancy_score = round(
        (1.0 - occupancy_ratio) * 100.0,
        2,
    )

    # 5. Road accessibility score (0..100)

    accessibility_score = round(
        lot.road_accessibility_score * 100.0,
        2,
    )

    # 6. Weighted total score

    total_score = round(
        capacity_score * weights.capacity
        + congestion_score * weights.congestion
        + ghat_distance_score * weights.ghat_distance
        + occupancy_score * weights.occupancy
        + accessibility_score * weights.accessibility,
        2,
    )

    return RankedLotResult(
        lot_id=lot.id,
        lot_code=lot.code,
        lot_name=lot.name,
        total_score=total_score,
        available_slots=available_slots,
        breakdown=ScoreBreakdown(
            capacity_score=capacity_score,
            congestion_score=congestion_score,
            ghat_distance_score=ghat_distance_score,
            occupancy_score=occupancy_score,
            accessibility_score=accessibility_score,
            effective_ghat_distance_km=effective_dist_km,
            same_ghat_match=same_ghat_match,
            traffic_congestion_level=lot.traffic_congestion_level,
            traffic_data_source=(
                lot.traffic_data_source or "configurable_demo"
            ),
            weights_used=weights,
        ),
    )


def rank_parking_lots(
    request: AllocationScoreRequest,
) -> AllocationScoreResponse:

    weights = normalize_weights(request.weights)

    ranked: list[RankedLotResult] = []
    excluded: list[ExcludedLot] = []

    for lot in request.candidates:

        reason = check_exclusion_reason(
            lot,
            request.vehicle_type,
        )

        if reason is not None:
            excluded.append(
                ExcludedLot(
                    lot_id=lot.id,
                    lot_code=lot.code,
                    reason=reason,
                )
            )
            continue

        ranked.append(
            score_candidate_lot(
                lot=lot,
                destination_ghat=request.destination_ghat,
                destination_coords=request.destination_coords,
                weights=weights,
            )
        )

    ranked.sort(
        key=lambda item: (
            -item.total_score,
            -item.available_slots,
            item.breakdown.effective_ghat_distance_km,
            item.lot_code,
        )
    )

    return AllocationScoreResponse(
        selected_lot=ranked[0] if ranked else None,
        ranked_lots=ranked,
        excluded_lots=excluded,
        demo_traffic_mode=settings.demo_traffic_mode,
    )
