"""Common API schemas shared across all SahayakAI v1 route modules."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class BilingualMessage(BaseModel):
    en: str
    te: str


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


class PhaseStubResponse(BaseModel):
    implemented: Literal[False] = False
    scheduled_phase: str
    flow: str
    message: BilingualMessage = Field(
        default_factory=lambda: BilingualMessage(
            en="Contract frozen in Phase 0; execution activates in scheduled phase.",
            te="ఈ ఫీచర్ కాంట్రాక్ట్ సిద్ధంగా ఉంది; తదుపరి దశలో ప్రారంభమవుతుంది.",
        )
    )
