import math
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.schemas import ScoringWeights
from app.scoring import haversine_km, normalize_weights


client = TestClient(app)


def _sample_lot(**overrides):
    base = {
        "id": "lot-1",
        "code": "P1",
        "name": "Pushkar Ghat Sector A",
        "associated_ghat": "Pushkar Ghat",
        "allowed_vehicle_types": ["Car", "SUV", "Two Wheeler"],
        "total_capacity": 800,
        "occupied_count": 300,
        "reserved_count": 50,
        "disabled_count": 0,
        "distance_to_ghat_km": 1.1,
        "shuttle_freq_min": 4,
        "traffic_congestion_level": "low",
        "traffic_data_source": "configurable_demo",
        "road_accessibility_score": 1.0,
        "status": "OPERATIONAL",
        "latitude": 17.0052,
        "longitude": 81.7731,
    }
    base.update(overrides)
    if "available_slots" not in overrides:
        base["available_slots"] = (
            base["total_capacity"]
            - base["occupied_count"]
            - base["reserved_count"]
            - base["disabled_count"]
        )
    return base


def test_health_endpoint():
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["service"] == "flowgate-allocation-service"
    assert "weights" in body
    assert body["weights"] == {
        "capacity": 0.25,
        "congestion": 0.20,
        "ghat_distance": 0.25,
        "occupancy": 0.15,
        "accessibility": 0.15,
    }


def test_normal_allocation_and_score_breakdown():
    lot = _sample_lot(
        id="p1",
        code="P1",
        total_capacity=800,
        occupied_count=200,
        reserved_count=100,
        disabled_count=0,
        distance_to_ghat_km=1.0,
        traffic_congestion_level="moderate",
        road_accessibility_score=0.9,
    )
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "passengers": 4,
            "candidates": [lot],
        },
    )
    assert res.status_code == 200
    body = res.json()
    selected = body["selected_lot"]
    assert selected is not None
    assert selected["lot_code"] == "P1"
    assert selected["available_slots"] == 500

    bd = selected["breakdown"]
    # free_ratio = 500/800 = 0.625, abs_buffer = min(1.0, 500/400) = 1.0 -> (0.7*0.625 + 0.3*1.0)*100 = 73.75
    assert bd["capacity_score"] == 73.75
    assert bd["congestion_score"] == 68.0
    # base_dist = 100 - 1.0*14 = 86; 86*0.82 + 18 = 88.52
    assert bd["ghat_distance_score"] == 88.52
    # used = 300/800 = 0.375 -> (1 - 0.375)*100 = 62.5
    assert bd["occupancy_score"] == 62.5
    assert bd["accessibility_score"] == 90.0
    assert bd["same_ghat_match"] is True
    assert bd["effective_ghat_distance_km"] == 1.0

    expected_total = round(
        73.75 * 0.25 + 68.0 * 0.20 + 88.52 * 0.25 + 62.5 * 0.15 + 90.0 * 0.15,
        2,
    )
    assert selected["total_score"] == expected_total


def test_ranks_low_congestion_and_closer_lot_higher():
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [
                _sample_lot(
                    id="heavy",
                    code="P2",
                    traffic_congestion_level="heavy",
                    distance_to_ghat_km=1.4,
                ),
                _sample_lot(
                    id="smooth",
                    code="P1",
                    traffic_congestion_level="low",
                    distance_to_ghat_km=1.1,
                ),
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["selected_lot"]["lot_code"] == "P1"
    assert body["ranked_lots"][0]["total_score"] > body["ranked_lots"][1]["total_score"]


def test_capacity_validation_accepts_valid_and_rejects_mismatched_or_overflow():
    # Valid zero-available lot
    valid_res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [
                _sample_lot(
                    total_capacity=100,
                    occupied_count=70,
                    reserved_count=20,
                    disabled_count=10,
                    available_slots=0,
                )
            ],
        },
    )
    assert valid_res.status_code == 200
    assert valid_res.json()["selected_lot"] is None

    # Mismatched available_slots -> 422
    mismatch_res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [
                _sample_lot(
                    total_capacity=100,
                    occupied_count=50,
                    reserved_count=10,
                    disabled_count=5,
                    available_slots=99,
                )
            ],
        },
    )
    assert mismatch_res.status_code == 422

    # Occupied + reserved + disabled > total_capacity -> 422
    overflow_res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [
                _sample_lot(
                    total_capacity=100,
                    occupied_count=70,
                    reserved_count=25,
                    disabled_count=10,
                    available_slots=0,
                )
            ],
        },
    )
    assert overflow_res.status_code == 422


def test_disabled_slots_reduce_capacity_and_increase_occupancy():
    lot_no_disabled = _sample_lot(
        id="p1",
        code="P1",
        total_capacity=200,
        occupied_count=50,
        reserved_count=10,
        disabled_count=0,
    )
    lot_with_disabled = _sample_lot(
        id="p2",
        code="P2",
        total_capacity=200,
        occupied_count=50,
        reserved_count=10,
        disabled_count=40,
    )
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [lot_with_disabled, lot_no_disabled],
        },
    )
    assert res.status_code == 200
    ranked = res.json()["ranked_lots"]
    assert [r["lot_code"] for r in ranked] == ["P1", "P2"]

    p1_bd = ranked[0]["breakdown"]
    p2_bd = ranked[1]["breakdown"]
    assert ranked[0]["available_slots"] == 140
    assert ranked[1]["available_slots"] == 100
    assert p1_bd["occupancy_score"] == 70.0
    assert p2_bd["occupancy_score"] == 50.0
    assert p1_bd["capacity_score"] > p2_bd["capacity_score"]


def test_excludes_all_ineligible_conditions_with_reasons():
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Bus",
            "passengers": 40,
            "candidates": [
                _sample_lot(
                    id="full-status",
                    code="P1",
                    status="FULL",
                    occupied_count=750,
                    reserved_count=50,
                    available_slots=0,
                    allowed_vehicle_types=["Bus"],
                ),
                _sample_lot(
                    id="maint-status",
                    code="P2",
                    status="MAINTENANCE",
                    allowed_vehicle_types=["Bus"],
                ),
                _sample_lot(
                    id="closed-status",
                    code="P3",
                    status="CLOSED",
                    allowed_vehicle_types=["Bus"],
                ),
                _sample_lot(
                    id="zero-avail",
                    code="P4",
                    status="OPERATIONAL",
                    total_capacity=100,
                    occupied_count=80,
                    reserved_count=15,
                    disabled_count=5,
                    available_slots=0,
                    allowed_vehicle_types=["Bus"],
                ),
                _sample_lot(
                    id="closed-road",
                    code="P5",
                    traffic_congestion_level="closed",
                    allowed_vehicle_types=["Bus"],
                ),
                _sample_lot(
                    id="inaccessible-road",
                    code="P6",
                    road_accessibility_score=0.0,
                    allowed_vehicle_types=["Bus"],
                ),
                _sample_lot(
                    id="incompat-veh",
                    code="P7",
                    allowed_vehicle_types=["Car"],
                ),
                _sample_lot(
                    id="valid",
                    code="P8",
                    allowed_vehicle_types=["Bus", "Car"],
                ),
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["selected_lot"]["lot_code"] == "P8"
    reasons = {item["lot_code"]: item["reason"] for item in body["excluded_lots"]}
    assert reasons == {
        "P1": "Lot status is FULL",
        "P2": "Lot status is MAINTENANCE",
        "P3": "Lot status is CLOSED",
        "P4": "No available slots remaining",
        "P5": "Access road is closed",
        "P6": "Road is inaccessible",
        "P7": "Vehicle type 'Bus' not permitted in this lot",
    }


def test_all_candidates_unavailable_returns_no_selected_lot():
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [
                _sample_lot(id="c1", code="P1", status="FULL", occupied_count=800, reserved_count=0),
                _sample_lot(id="c2", code="P2", traffic_congestion_level="closed"),
            ],
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["selected_lot"] is None
    assert body["ranked_lots"] == []
    assert len(body["excluded_lots"]) == 2


def test_custom_weights_normalization_and_zero_weight_fallback():
    # Custom weights normalized
    normalized = normalize_weights(
        ScoringWeights(
            capacity=2.0,
            congestion=1.0,
            ghat_distance=1.0,
            occupancy=0.0,
            accessibility=0.0,
        )
    )
    assert normalized.capacity == 0.5
    assert normalized.congestion == 0.25
    assert normalized.ghat_distance == 0.25
    assert normalized.occupancy == 0.0
    assert normalized.accessibility == 0.0

    # Zero weights fallback to default ScoringWeights()
    fallback = normalize_weights(
        ScoringWeights(
            capacity=0.0,
            congestion=0.0,
            ghat_distance=0.0,
            occupancy=0.0,
            accessibility=0.0,
        )
    )
    assert fallback == ScoringWeights()

    # API request with 100% weight on capacity picks larger free capacity even if slightly farther
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "weights": {
                "capacity": 10.0,
                "congestion": 0.0,
                "ghat_distance": 0.0,
                "occupancy": 0.0,
                "accessibility": 0.0,
            },
            "candidates": [
                _sample_lot(
                    id="small-close",
                    code="P1",
                    total_capacity=100,
                    occupied_count=60,
                    reserved_count=10,
                    distance_to_ghat_km=0.5,
                ),
                _sample_lot(
                    id="big-far",
                    code="P2",
                    total_capacity=800,
                    occupied_count=50,
                    reserved_count=50,
                    distance_to_ghat_km=4.0,
                ),
            ],
        },
    )
    assert res.status_code == 200
    selected = res.json()["selected_lot"]
    assert selected["lot_code"] == "P2"
    assert selected["breakdown"]["weights_used"]["capacity"] == 1.0

    # API request with all-zero weights falls back to default weights
    zero_res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "weights": {
                "capacity": 0.0,
                "congestion": 0.0,
                "ghat_distance": 0.0,
                "occupancy": 0.0,
                "accessibility": 0.0,
            },
            "candidates": [_sample_lot()],
        },
    )
    assert zero_res.status_code == 200
    used = zero_res.json()["selected_lot"]["breakdown"]["weights_used"]
    assert used == {
        "capacity": 0.25,
        "congestion": 0.20,
        "ghat_distance": 0.25,
        "occupancy": 0.15,
        "accessibility": 0.15,
    }


def test_haversine_and_same_vs_different_ghat_distance_handling():
    assert haversine_km(17.0005, 81.7689, 17.0005, 81.7689) == 0.0
    dist = haversine_km(17.0052, 81.7731, 17.0156, 81.7704)
    assert 1.0 < dist < 1.5

    # Same ghat (case & whitespace insensitive) uses distance_to_ghat_km;
    # different ghat with destination_coords uses haversine_km
    res_with_coords = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "  pushkar ghat ",
            "destination_coords": {"latitude": 17.0005, "longitude": 81.7689},
            "vehicle_type": "Car",
            "candidates": [
                _sample_lot(
                    id="same",
                    code="P1",
                    associated_ghat="Pushkar Ghat",
                    distance_to_ghat_km=1.1,
                ),
                _sample_lot(
                    id="other",
                    code="P5",
                    associated_ghat="Gowthami Ghat",
                    distance_to_ghat_km=0.9,
                    latitude=17.0086,
                    longitude=81.7330,
                ),
            ],
        },
    )
    assert res_with_coords.status_code == 200
    ranked = res_with_coords.json()["ranked_lots"]
    assert ranked[0]["lot_code"] == "P1"
    assert ranked[0]["breakdown"]["same_ghat_match"] is True
    assert ranked[0]["breakdown"]["effective_ghat_distance_km"] == 1.1

    expected_haversine = round(haversine_km(17.0086, 81.7330, 17.0005, 81.7689), 2)
    assert ranked[1]["breakdown"]["same_ghat_match"] is False
    assert math.isclose(ranked[1]["breakdown"]["effective_ghat_distance_km"], expected_haversine)

    # Different ghat without destination_coords adds +3.5 km overflow penalty
    res_no_coords = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [
                _sample_lot(
                    id="other",
                    code="P5",
                    associated_ghat="Gowthami Ghat",
                    distance_to_ghat_km=0.9,
                )
            ],
        },
    )
    assert res_no_coords.status_code == 200
    assert res_no_coords.json()["selected_lot"]["breakdown"]["effective_ghat_distance_km"] == 4.4


def test_deterministic_tie_breaking():
    # Identical scores: tie-break order is higher available_slots, lower distance, then lot_code
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "weights": {
                "capacity": 0.0,
                "congestion": 1.0,
                "ghat_distance": 0.0,
                "occupancy": 0.0,
                "accessibility": 0.0,
            },
            "candidates": [
                _sample_lot(
                    id="b",
                    code="P2",
                    total_capacity=500,
                    occupied_count=200,
                    reserved_count=0,
                    distance_to_ghat_km=2.0,
                ),
                _sample_lot(
                    id="c",
                    code="P3",
                    total_capacity=600,
                    occupied_count=200,
                    reserved_count=0,
                    distance_to_ghat_km=3.0,
                ),
                _sample_lot(
                    id="a",
                    code="P1",
                    total_capacity=600,
                    occupied_count=200,
                    reserved_count=0,
                    distance_to_ghat_km=1.0,
                ),
                _sample_lot(
                    id="d",
                    code="P0",
                    total_capacity=600,
                    occupied_count=200,
                    reserved_count=0,
                    distance_to_ghat_km=1.0,
                ),
            ],
        },
    )
    assert res.status_code == 200
    codes = [item["lot_code"] for item in res.json()["ranked_lots"]]
    # P0 and P1 have 400 available & dist 1.0 (P0 < P1 alphabetically), P3 has 400 available & dist 3.0, P2 has 300 available
    assert codes == ["P0", "P1", "P3", "P2"]


def test_empty_candidates_returns_empty_result():
    res = client.post(
        "/allocate/score",
        json={
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [],
        },
    )
    assert res.status_code == 200
    assert res.json() == {
        "selected_lot": None,
        "ranked_lots": [],
        "excluded_lots": [],
        "demo_traffic_mode": True,
    }


@pytest.mark.parametrize(
    "bad_payload",
    [
        {"destination_ghat": "", "vehicle_type": "Car", "candidates": []},
        {"destination_ghat": "Pushkar Ghat", "vehicle_type": "", "candidates": []},
        {"destination_ghat": "Pushkar Ghat", "vehicle_type": "Car", "passengers": 0, "candidates": []},
        {"destination_ghat": "Pushkar Ghat", "vehicle_type": "Car", "passengers": 101, "candidates": []},
        {
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [_sample_lot(total_capacity=0, occupied_count=0, reserved_count=0)],
        },
        {
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [_sample_lot(road_accessibility_score=1.5)],
        },
        {
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [_sample_lot(latitude=95.0)],
        },
        {
            "destination_ghat": "Pushkar Ghat",
            "vehicle_type": "Car",
            "candidates": [_sample_lot(traffic_congestion_level="gridlock")],
        },
    ],
)
def test_invalid_inputs_return_422(bad_payload):
    res = client.post("/allocate/score", json=bad_payload)
    assert res.status_code == 422
