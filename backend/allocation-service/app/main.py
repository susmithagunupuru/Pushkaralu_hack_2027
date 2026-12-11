from fastapi import FastAPI
from .config import settings
from .schemas import AllocationScoreRequest, AllocationScoreResponse
from .scoring import rank_parking_lots

app = FastAPI(
    title="FlowGate Traffic-Aware Parking Allocation Service",
    version="1.0.0",
    description="Weighted scoring engine for Pushkaralu smart parking lot ranking.",
)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": settings.service_name,
        "demo_traffic_mode": settings.demo_traffic_mode,
        "weights": {
            "capacity": settings.weight_capacity,
            "congestion": settings.weight_congestion,
            "ghat_distance": settings.weight_ghat_distance,
            "occupancy": settings.weight_occupancy,
            "accessibility": settings.weight_accessibility,
        },
    }


@app.post("/allocate/score", response_model=AllocationScoreResponse)
def allocate_score(payload: AllocationScoreRequest):
    return rank_parking_lots(payload)
