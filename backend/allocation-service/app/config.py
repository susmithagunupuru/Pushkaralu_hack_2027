from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    service_name: str = "flowgate-allocation-service"
    host: str = "0.0.0.0"
    port: int = 8001
    weight_capacity: float = 0.25
    weight_congestion: float = 0.20
    weight_ghat_distance: float = 0.25
    weight_occupancy: float = 0.15
    weight_accessibility: float = 0.15
    demo_traffic_mode: bool = True

    model_config = {
        "env_prefix": "ALLOCATION_",
        "extra": "ignore",
    }


settings = Settings()
