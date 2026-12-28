"""Server-side audience gate, purpose-grant checks, and emergency-stop switches (CASE-05, DATA-08, RELEASE-06)."""

import os
from typing import Literal

from fastapi import HTTPException, Request, status

from app.core.config import get_settings
from app.core.exceptions import SahayakError

AudienceMode = Literal["adult", "unknown", "child"]

AUDIENCE_HEADER = "X-Sahayak-Audience"
PURPOSE_GRANT_HEADER = "X-Sahayak-Purpose-Grant"
_DENIED_GRANT_VALUES = frozenset({"denied", "revoked", "none", "false", "0"})


def resolve_audience_mode(request: Request) -> AudienceMode:
    """Resolve explicit server-side audience mode. Invalid values always fail closed as 'unknown'."""
    raw = (request.headers.get(AUDIENCE_HEADER) or "").strip().lower()
    if not raw:
        return "unknown" if get_settings().require_explicit_audience_gate else "adult"
    if raw in ("adult", "unknown", "child"):
        return raw  # type: ignore[return-value]
    return "unknown"


def require_adult_audience(request: Request) -> Literal["adult"]:
    """Block 'child' and 'unknown' audiences from adult records, sensors, egress, and exports."""
    mode = resolve_audience_mode(request)
    if mode != "adult":
        raise SahayakError(
            code="AUDIENCE_RESTRICTED",
            message_en=(
                f"This action is restricted for '{mode}' audience mode. "
                "Stay in isolated offline fictional learning."
            ),
            message_te=(
                "ఈ సౌకర్యం వయస్సు నిర్ధారించిన పెద్దలకు మాత్రమే. "
                "ప్రస్తుతం ఆఫ్‌లైన్ అభ్యాస మోడ్‌లో మాత్రమే కొనసాగండి."
            ),
            message_hi=(
                "यह सुविधा केवल सत्यापित वयस्क उपयोगकर्ताओं के लिए है। "
                "अभी ऑफ़लाइन अभ्यास मोड में ही रहें।"
            ),
            status_code=status.HTTP_403_FORBIDDEN,
            details={"audience_mode": mode},
        )
    return "adult"


def require_egress_allowed(request: Request, *, purpose: str) -> None:
    """Fail-closed check before external provider egress (ASR, VLM, LLM, export)."""
    if get_settings().emergency_stop_egress:
        raise SahayakError(
            code="EMERGENCY_STOP_ACTIVE",
            message_en="External processing is temporarily paused by operational stop.",
            message_te="బాహ్య సేవలు తాత్కాలికంగా నిలిపివేయబడ్డాయి.",
            message_hi="बाहरी सेवाएँ अस्थायी रूप से रोकी गई हैं।",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            details={"scope": "egress", "purpose": purpose},
        )
    require_adult_audience(request)
    grant_val = (request.headers.get(PURPOSE_GRANT_HEADER) or "").strip().lower()
    if grant_val in _DENIED_GRANT_VALUES:
        raise SahayakError(
            code="PURPOSE_GRANT_DENIED",
            message_en=f"Explicit purpose grant for '{purpose}' is denied or revoked.",
            message_te=f"'{purpose}' కోసం స్పష్టమైన అనుమతి లేదు లేదా రద్దు చేయబడింది.",
            message_hi=f"'{purpose}' के लिए स्पष्ट अनुमति नहीं है या वापस ले ली गई है।",
            status_code=status.HTTP_403_FORBIDDEN,
            details={"purpose": purpose},
        )


def require_writes_allowed(request: Request | None = None, founder_id=None) -> None:
    """Fail-closed operational stop for mutating write routes (reads and ledger stay intact)."""
    if get_settings().emergency_stop_writes:
        if request is not None:
            from app.core.auth_test_records import authorized
            if authorized(request, founder_id):
                return
        raise SahayakError(
            code="EMERGENCY_STOP_ACTIVE",
            message_en="Writes are temporarily paused by operational stop. Reads remain available.",
            message_te="మార్పులు తాత్కాలికంగా నిలిపివేయబడ్డాయి. చదవడం మాత్రమే అందుబాటులో ఉంది.",
            message_hi="डेटा सहेजना अस्थायी रूप से रोका गया है। पढ़ना उपलब्ध है।",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            details={"scope": "writes"},
        )


def deny_unreviewed_trial_speech() -> None:
    """No legacy cache, fallback, or direct reasoning in the private trial.

    Dedicated authenticated Render still denies these at ingress. Repeat that
    boundary before either legacy compiler/cofounder can run, even in a private
    harness. This does not change separately configured ordinary deployments.
    """
    if (os.environ.get("RENDER_AUTH_TEST_MODE") == "authenticated-test-v1"
            or os.environ.get("SAHAYAK_SYNTHETIC_SPEECH_TRIAL") == "1"):
        raise HTTPException(status_code=403, detail="speech_trial_requires_review")
