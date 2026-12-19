"""Common API schemas shared across all SahayakAI v1 route modules."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class AdapterStatus(BaseModel):
    asr: str
    tts: str
    llm: str
    vlm: str


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    service: str = "sahayakai-backend"
    version: str
    environment: str
    vertical: str = "home_food_micro_entrepreneur"
    enabled_domains: list[str] = Field(default_factory=list)
    features: dict[str, bool] = Field(default_factory=dict)
    adapters: AdapterStatus
    timestamp: datetime
