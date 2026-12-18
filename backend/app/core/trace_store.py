"""PII-scrubbed in-memory ring buffer of recent pipeline traces for /qa Inspector."""

from collections import deque
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from uuid import uuid4

from app.core.config import get_settings
from app.core.telemetry import scrub_telemetry_payload

_MAX_TRACES = 50


@dataclass(slots=True)
class PipelineTrace:
    trace_id: str
    stage: str
    business_category: str
    asr_model: str
    llm_model: str
    tts_model: str
    vlm_model: str
    latency_ms: int
    estimated_cost_inr: str
    payload: dict[str, Any]
    created_at: datetime = field(default_factory=lambda: datetime.now(UTC))

    def to_dict(self) -> dict[str, Any]:
        return {
            "trace_id": self.trace_id,
            "stage": self.stage,
            "business_category": self.business_category,
            "models": {
                "asr": self.asr_model,
                "llm": self.llm_model,
                "tts": self.tts_model,
                "vlm": self.vlm_model,
            },
            "latency_ms": self.latency_ms,
            "estimated_cost_inr": self.estimated_cost_inr,
            "payload": scrub_telemetry_payload(self.payload),
            "created_at": self.created_at.isoformat(),
        }


_TRACES: deque[PipelineTrace] = deque(maxlen=_MAX_TRACES)


def record_pipeline_trace(
    *,
    stage: str,
    business_category: str = "food",
    asr_model: str = "mock",
    llm_model: str = "mock",
    tts_model: str = "mock",
    vlm_model: str = "mock",
    latency_ms: int = 0,
    estimated_cost_inr: str = "0.0000",
    payload: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Store a PII-scrubbed pipeline trace in non-production environments."""
    if get_settings().app_env == "production":
        return None
    trace = PipelineTrace(
        trace_id=f"tr_{uuid4().hex[:10]}",
        stage=stage,
        business_category=business_category,
        asr_model=asr_model,
        llm_model=llm_model,
        tts_model=tts_model,
        vlm_model=vlm_model,
        latency_ms=max(0, int(latency_ms)),
        estimated_cost_inr=estimated_cost_inr,
        payload=scrub_telemetry_payload(payload or {}),
    )
    _TRACES.appendleft(trace)
    return trace.to_dict()


def list_pipeline_traces(limit: int = 25) -> list[dict[str, Any]]:
    return [item.to_dict() for item in list(_TRACES)[: max(1, min(limit, _MAX_TRACES))]]


def clear_pipeline_traces() -> None:
    _TRACES.clear()
