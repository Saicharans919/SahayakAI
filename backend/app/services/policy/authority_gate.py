"""Deterministic competing-authority lineage gate & channel-claim admission (EVID-04, EVID-08).

Pure Python, zero LLM/DB/network imports.
- Equal-authority unsuperseded governing revisions HOLD as conflict even when display text matches.
- Advisory claims NEVER override or substitute for governing claims.
- Verified buyer delivery NEVER implies merchant onboarding.
"""

from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

ClaimRank = Literal["governing", "advisory"]
ChannelClaimKind = Literal["buyer_delivery", "merchant_onboarding"]
ChannelClaimStatus = Literal[
    "verified_supported",
    "verified_unsupported",
    "missing_or_unverified",
    "stale_or_withdrawn",
]


class AuthorityClaimInput(BaseModel):
    claim_id: str = Field(min_length=1, max_length=100)
    authority: str = Field(min_length=1, max_length=120)
    revision_family: str = Field(min_length=1, max_length=120)
    rank: ClaimRank = "governing"
    effective_from: date
    effective_to: date | None = None
    supersedes_revision_id: str | None = Field(default=None, max_length=100)
    provenance_verified: bool = False
    withdrawn: bool = False
    summary: str = Field(min_length=1, max_length=400)


class AuthorityAdmissionRequest(BaseModel):
    as_of: date | None = None
    claims: list[AuthorityClaimInput] = Field(default_factory=list, max_length=50)


class AuthorityAdmissionResponse(BaseModel):
    status: Literal["admitted", "hold_conflict", "no_admitted_claim"]
    as_of: date
    admitted_claim_id: str | None = None
    conflicting_claim_ids: list[str] = Field(default_factory=list)
    advisory_context_ids: list[str] = Field(default_factory=list)
    excluded_claim_ids: list[str] = Field(default_factory=list)
    reason: str


class ChannelClaimInput(BaseModel):
    claim_id: str = Field(min_length=1, max_length=100)
    claim_type: ChannelClaimKind
    platform: str = Field(min_length=1, max_length=100)
    district: str = Field(min_length=1, max_length=100)
    activity: str = Field(min_length=1, max_length=100)
    supported: bool
    effective_from: date
    effective_to: date | None = None
    provenance_verified: bool = False
    withdrawn: bool = False


class ChannelClaimCheckRequest(BaseModel):
    platform: str = Field(min_length=1, max_length=100)
    district: str = Field(min_length=1, max_length=100)
    activity: str = Field(min_length=1, max_length=100)
    as_of: date | None = None
    claims: list[ChannelClaimInput] = Field(default_factory=list, max_length=50)


class ChannelClaimCheckResponse(BaseModel):
    platform: str
    district: str
    activity: str
    as_of: date
    buyer_delivery_status: ChannelClaimStatus
    merchant_onboarding_status: ChannelClaimStatus
    merchant_recommendation_allowed: bool
    matched_buyer_delivery_claim_ids: list[str] = Field(default_factory=list)
    matched_merchant_onboarding_claim_ids: list[str] = Field(default_factory=list)
    reason: str


def _is_in_window(effective_from: date, effective_to: date | None, as_of: date) -> bool:
    if effective_from > as_of:
        return False
    return not (effective_to is not None and effective_to < as_of)


def admit_competing_claims(request: AuthorityAdmissionRequest) -> AuthorityAdmissionResponse:
    """Resolve governing vs advisory claims and detect competing equal-authority conflicts."""
    eval_date = request.as_of or date.today()
    valid_governing: list[AuthorityClaimInput] = []
    advisory_ids: list[str] = []
    excluded_ids: list[str] = []

    for claim in request.claims:
        if (
            claim.withdrawn
            or not claim.provenance_verified
            or not _is_in_window(claim.effective_from, claim.effective_to, eval_date)
        ):
            excluded_ids.append(claim.claim_id)
            continue
        if claim.rank == "advisory":
            advisory_ids.append(claim.claim_id)
            continue
        valid_governing.append(claim)

    if not valid_governing:
        return AuthorityAdmissionResponse(
            status="no_admitted_claim",
            as_of=eval_date,
            advisory_context_ids=advisory_ids,
            excluded_claim_ids=excluded_ids,
            reason=(
                "No verified, current governing claim is available. "
                "Advisory items cannot substitute for governing authority."
            ),
        )

    # Track explicit supersession strictly within matching (authority, revision_family)
    by_id = {c.claim_id: c for c in valid_governing}
    superseded_ids: set[str] = set()
    for claim in valid_governing:
        target_id = claim.supersedes_revision_id
        if target_id and target_id in by_id:
            target = by_id[target_id]
            if (
                target.authority.strip().lower() == claim.authority.strip().lower()
                and target.revision_family.strip().lower() == claim.revision_family.strip().lower()
                and target.claim_id != claim.claim_id
            ):
                superseded_ids.add(target.claim_id)

    active = [c for c in valid_governing if c.claim_id not in superseded_ids]
    if len(active) == 1:
        return AuthorityAdmissionResponse(
            status="admitted",
            as_of=eval_date,
            admitted_claim_id=active[0].claim_id,
            advisory_context_ids=advisory_ids,
            excluded_claim_ids=excluded_ids,
            reason="Single verified governing claim admitted after supersession check.",
        )

    return AuthorityAdmissionResponse(
        status="hold_conflict",
        as_of=eval_date,
        admitted_claim_id=None,
        conflicting_claim_ids=[c.claim_id for c in active],
        advisory_context_ids=advisory_ids,
        excluded_claim_ids=excluded_ids,
        reason=(
            "HOLD: Multiple competing current governing claims remain without explicit "
            "supersession lineage. Do not pick one automatically."
        ),
    )


def _evaluate_single_channel_kind(
    claims: list[ChannelClaimInput],
    *,
    kind: ChannelClaimKind,
    platform: str,
    district: str,
    activity: str,
    as_of: date,
) -> tuple[ChannelClaimStatus, list[str]]:
    plat = platform.strip().lower()
    dist = district.strip().lower()
    act = activity.strip().lower()

    matching = [
        c
        for c in claims
        if c.claim_type == kind
        and c.platform.strip().lower() == plat
        and c.district.strip().lower() == dist
        and c.activity.strip().lower() == act
    ]
    if not matching:
        return "missing_or_unverified", []

    verified_current = [
        c
        for c in matching
        if c.provenance_verified
        and not c.withdrawn
        and _is_in_window(c.effective_from, c.effective_to, as_of)
    ]
    if not verified_current:
        if any(c.withdrawn or not _is_in_window(c.effective_from, c.effective_to, as_of) for c in matching):
            return "stale_or_withdrawn", [c.claim_id for c in matching]
        return "missing_or_unverified", [c.claim_id for c in matching]

    supported_flags = {c.supported for c in verified_current}
    matched_ids = [c.claim_id for c in verified_current]
    if supported_flags == {True}:
        return "verified_supported", matched_ids
    if supported_flags == {False}:
        return "verified_unsupported", matched_ids
    # Conflicting verified claims fail closed
    return "missing_or_unverified", matched_ids


def evaluate_channel_claims(request: ChannelClaimCheckRequest) -> ChannelClaimCheckResponse:
    """Evaluate buyer delivery and merchant onboarding strictly independently (EVID-08)."""
    eval_date = request.as_of or date.today()
    buyer_status, buyer_ids = _evaluate_single_channel_kind(
        request.claims,
        kind="buyer_delivery",
        platform=request.platform,
        district=request.district,
        activity=request.activity,
        as_of=eval_date,
    )
    merchant_status, merchant_ids = _evaluate_single_channel_kind(
        request.claims,
        kind="merchant_onboarding",
        platform=request.platform,
        district=request.district,
        activity=request.activity,
        as_of=eval_date,
    )
    merchant_ok = merchant_status == "verified_supported"
    reason = (
        "Merchant onboarding is verified for this exact platform, district, and activity."
        if merchant_ok
        else (
            "Buyer delivery does not imply merchant onboarding. "
            "Do not recommend onboarding or infer platform orders without verified onboarding evidence."
        )
    )
    return ChannelClaimCheckResponse(
        platform=request.platform,
        district=request.district,
        activity=request.activity,
        as_of=eval_date,
        buyer_delivery_status=buyer_status,
        merchant_onboarding_status=merchant_status,
        merchant_recommendation_allowed=merchant_ok,
        matched_buyer_delivery_claim_ids=buyer_ids,
        matched_merchant_onboarding_claim_ids=merchant_ids,
        reason=reason,
    )
