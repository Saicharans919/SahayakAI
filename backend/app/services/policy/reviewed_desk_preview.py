"""Read-only, field-scoped desk preview. This module has no source connector or writer."""
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StrictBool, field_validator
from pydantic import Field as PydanticField

from app.schemas.domain import ProfileBasisReference
from app.services.knowledge.blueprint_reconcile import (
    Claim,
    Document,
    Field,
    Query,
    Scope,
    Status,
    reconcile,
)


class ClosedModel(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


# Locality identifiers are never resolved from a PIN, name, caller URL or delivery area.
Key = Annotated[str, PydanticField(strict=True, min_length=1, max_length=64, pattern=r"^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$")]
Language = Literal["en", "te", "hi"]


class CivilWorkArea(ClosedModel):
    state_key: Key
    civil_area_key: Key


class ReviewedDeskRequest(ClosedModel):
    expected_profile: ProfileBasisReference
    place_role: Literal["work"]
    work_area: CivilWorkArea | None
    activity_key: Key | None
    as_of: date | None
    founder_confirmed_scope: StrictBool
    language: Language

    @field_validator("as_of", mode="before")
    @classmethod
    def civil_day_only(cls, value):
        if value is None:
            return None
        if type(value) is not str or len(value) != 10 or value[4] != "-" or value[7] != "-":
            raise ValueError("Choose an explicit calendar date.")
        return date.fromisoformat(value)


@dataclass(frozen=True)
class DeskSnapshot:
    revision: str
    registry: tuple[Document, ...]
    claims: tuple[Claim, ...]
    displayable: frozenset[str] | None = None  # legacy raw desk route has no packaged display snapshot


def desk_snapshot() -> DeskSnapshot:
    """Server-owned only; no live/source fixtures are admitted by default."""
    return DeskSnapshot("empty-desk-register-v1", (), ())


class DeskSource(ClosedModel):
    claim_revision: str
    original_document: str
    authority: str
    original_url: str
    locator: str
    language: str
    published: date
    effective: date
    expires: date | None
    retrieved: date
    checked: date
    review_by: date
    permitted_reuse: str


class ReviewedDeskResponse(ClosedModel):
    state: Literal["needs_check", "evidence_compatible"]
    field: Literal["responsible_desk"] = "responsible_desk"
    profile_basis: ProfileBasisReference
    work_area: CivilWorkArea | None
    activity_key: Key | None
    as_of: date | None
    scope_origin: Literal["founder_declared_not_verified"] = "founder_declared_not_verified"
    scope_confirmed_by_founder: bool
    snapshot_revision: str
    desk_label: str | None = None
    sources: tuple[DeskSource, ...] = ()
    paper_question: str
    action_authorized: Literal[False] = False


# Exactly one question is shown. The typed, explicitly chosen scope is adjacent;
# no town, sector, service coverage, published policy or personal eligibility is inferred.
_QUESTIONS = {
    "en": (
        "Where do you do the work: which state and local authority area?",
        "What exact activity do you do at that work location?",
        "For which date do you want to check the responsible desk?",
        "Are this work area, this activity and this date the ones you want to check?",
        "Which public desk, if any, handles this activity in my work area on the selected date?",
    ),
    "te": (
        "మీరు పని చేసేది ఏ రాష్ట్రంలో, ఏ స్థానిక పాలనా పరిధిలో?",
        "ఆ చోట మీరు చేసే పని సరిగ్గా ఏమిటి?",
        "ఏ తేదీకి సంబంధించిన కౌంటర్ గురించి తెలుసుకోవాలి?",
        "మీరు తెలుసుకోవాలనుకున్నది ఈ పని, ఈ ప్రాంతం, ఈ తేదీ గురించేనా?",
        "నేను ఎంచుకున్న తేదీన నా పని ప్రాంతంలో ఈ విషయం చూసే ప్రభుత్వ కౌంటర్ ఏదైనా ఉందా?",
    ),
    "hi": (
        "आप काम किस राज्य और किस स्थानीय निकाय के इलाके में करते हैं?",
        "आप उस जगह पर ठीक क्या काम करते हैं?",
        "आप किस तारीख के लिए संबंधित काउंटर जानना चाहते हैं?",
        "क्या आप इसी काम, इसी इलाके और इसी तारीख के बारे में पूछना चाहते हैं?",
        "चुनी हुई तारीख पर मेरे काम के इलाके में यह काम कौन सा सरकारी काउंटर देखता है, अगर कोई है?",
    ),
}


def preview_desk(request: ReviewedDeskRequest, snapshot: DeskSnapshot) -> ReviewedDeskResponse:
    questions = _QUESTIONS[request.language]
    missing = (request.work_area is None, request.activity_key is None, request.as_of is None,
               not request.founder_confirmed_scope)
    i = next((index for index, absent in enumerate(missing) if absent), 4)
    result = ReviewedDeskResponse(state="needs_check", profile_basis=request.expected_profile,
        work_area=request.work_area, activity_key=request.activity_key, as_of=request.as_of,
        scope_confirmed_by_founder=request.founder_confirmed_scope, snapshot_revision=snapshot.revision, paper_question=questions[i])
    if i != 4:
        return result
    assert request.work_area is not None and request.activity_key is not None and request.as_of is not None
    # Field/entity/role cannot be supplied by the caller. None asks the engine
    # to disambiguate institutions rather than letting a caller select a winner.
    scope = Scope(Field.RESPONSIBLE_DESK, f"civil:{request.work_area.state_key}/{request.work_area.civil_area_key}",
                  f"activity:{request.activity_key}", "work")
    decision = reconcile(Query(scope, None), snapshot.claims, snapshot.registry, as_of=request.as_of)
    if (decision.status != Status.COMPATIBLE or decision.unit != "text" or not decision.value or
            not decision.citations or any(c.verified is None or c.review_by is None for c in decision.citations)):
        return result
    if snapshot.displayable is not None and any(c.claim_id not in snapshot.displayable for c in decision.citations):
        return result
    sources = tuple(DeskSource(claim_revision=c.claim_id, original_document=c.original_document,
        authority=c.authority, original_url=c.original_url, locator=c.locator, language=c.language,
        published=c.published, effective=c.effective, expires=c.expires, retrieved=c.retrieved,
        checked=c.verified, review_by=c.review_by, permitted_reuse=c.permitted_reuse) for c in decision.citations)
    return result.model_copy(update={"state": "evidence_compatible", "desk_label": decision.value, "sources": sources})

# Catalogue-bound wrapper; the original desk operation remains a separate compatible API.
class CatalogueReference(ClosedModel):
    release_revision: Annotated[str, PydanticField(strict=True, min_length=66, max_length=129,
        pattern=r"^[a-z][a-z0-9_-]{0,63}:[a-f0-9]{64}$")]
    as_of: date
    language: Language

    @field_validator("as_of", mode="before")
    @classmethod
    def calendar_only(cls, value):
        if type(value) is date:
            return value
        if type(value) is not str or len(value) != 10 or value[4] != "-" or value[7] != "-":
            raise ValueError("A calendar date is required.")
        return date.fromisoformat(value)


class CatalogueAreaName(ClosedModel):
    state_key: Key
    civil_area_key: Key
    state_label: str
    civil_area_label: str


class CatalogueActivityName(ClosedModel):
    key: Key
    label: str


class DeskCatalogueOptions(ClosedModel):
    status: Literal["ready","empty","invalid","expired","not_effective","incomplete"]
    as_of: date
    language: Language
    release_revision: str | None
    areas: tuple[CatalogueAreaName, ...]
    activities: tuple[CatalogueActivityName, ...]


class CatalogueDeskRequest(ClosedModel):
    catalogue: CatalogueReference
    request: ReviewedDeskRequest


class CatalogueDeskResponse(ClosedModel):
    catalogue: CatalogueReference
    work_area: CatalogueAreaName
    activity: CatalogueActivityName
    desk: ReviewedDeskResponse
