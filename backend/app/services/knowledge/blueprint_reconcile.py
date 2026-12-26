"""Field-level public evidence reconciliation for the isolated blueprint vertical.

Pure decision support, not an HTTP API, source crawler, eligibility decision or
permission to act. The caller supplies only a server-owned reviewed registry,
public evidence records and a controlled date. Never accept those records from
a founder, a search result or a model as an authority registry.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from enum import StrEnum
from urllib.parse import urlsplit


class Field(StrEnum):
    POSTAL_LOCALITY = "postal_locality"
    ADMIN_DISTRICT = "admin_district"
    MUNICIPAL_WARD = "municipal_ward"
    SERVICE_AREA = "service_area"
    RESPONSIBLE_DESK = "responsible_desk"
    ADDRESS = "address"
    PUBLIC_PHONE = "public_phone"
    HOURS = "counter_hours"
    FEE = "official_fee"
    INTAKE = "intake_window"
    ELIGIBILITY_RULE = "eligibility_rule"  # Never an individual eligibility verdict
    NAVIGATION = "navigation_candidate"


class SourceKind(StrEnum):
    OFFICIAL = "official"
    LISTING = "listing"
    MAP = "map"


class Review(StrEnum):
    PENDING = "pending"
    REVIEWED = "reviewed"
    WITHDRAWN = "withdrawn"


class Status(StrEnum):
    COMPATIBLE = "compatible"
    CONFLICT = "conflict"
    ABSTAIN = "abstain"
    LEAD = "lead"


@dataclass(frozen=True)
class Scope:
    field: Field
    jurisdiction: str
    activity: str
    place_role: str  # e.g. postal, production, residence or sale; never inferred


@dataclass(frozen=True)
class Query:
    scope: Scope
    entity: str | None  # None requests disambiguation across exact scope


@dataclass(frozen=True)
class Document:
    # A trusted registry entry, created by a steward, not by a search engine.
    id: str
    authority: str
    kind: SourceKind
    original_url: str
    locator: str  # page OR passage/section
    language: str
    published: date
    reuse: str  # reviewed permission for this use; blank is not permission
    grants: frozenset[tuple[str, Scope]]


@dataclass(frozen=True)
class Claim:
    # Immutable revision IDs. Copies/translations point to the SAME original
    # document; a reviewed translation is presentation, not an independent vote.
    id: str
    entity: str
    scope: Scope
    document_id: str
    value: str  # pre-normalised canonical value, not translated display prose
    unit: str  # fixed canonical unit (including "text"); no fuzzy equivalence
    effective: date
    expires: date | None  # inclusive; never implies perpetual freshness
    retrieved: date
    checked: date | None
    review_by: date | None  # inclusive last permitted day
    state: Review
    reviewer: str = ""
    supersedes: tuple[str, ...] = ()


@dataclass(frozen=True)
class Citation:
    claim_id: str
    original_document: str
    authority: str
    original_url: str
    locator: str
    language: str
    published: date
    effective: date
    expires: date | None
    retrieved: date
    verified: date | None
    review_by: date | None
    permitted_reuse: str


@dataclass(frozen=True)
class Decision:
    status: Status
    reason: str
    value: str | None = None
    unit: str | None = None
    citations: tuple[Citation, ...] = ()
    cached: bool = False
    # Multiple claims in one original document are not independent sources.
    # Preserve affected claim IDs for steward review without returning a value.
    affected_revisions: tuple[str, ...] = ()

    # A reviewed evidence decision is NEVER an approval to contact, travel,
    # spend, file, or add a rule. Revalidate at the action boundary.
    @property
    def usable_for_action(self) -> bool:
        return False


def _registered(doc: Document) -> bool:
    try:
        u = urlsplit(doc.original_url)
        return bool(
            u.scheme == "https"
            and u.hostname
            and u.username is None
            and u.password is None
            and u.port in (None, 443)
            and not any(c.isspace() or ord(c) < 32 for c in doc.original_url)
            and "\\" not in doc.original_url
            and all(
                s.strip() for s in (doc.id, doc.authority, doc.locator, doc.language, doc.reuse)
            )
            and isinstance(doc.kind, SourceKind)
        )
    except ValueError:
        return False


def _credible(c: Claim, d: Document, today: date) -> bool:
    # A document-page grant binds THIS authority to THIS specific field and
    # institution. No suffix-based trust of maps, copied pages or portals.
    return (
        _registered(d)
        and (c.entity, c.scope) in d.grants
        and (d.kind is SourceKind.OFFICIAL or c.scope.field is Field.NAVIGATION)
        and d.published <= c.retrieved <= today
        and (c.expires is None or c.effective <= c.expires)
        and (c.checked is None or c.retrieved <= c.checked <= today)
        and (c.review_by is None or c.checked is None or c.checked <= c.review_by)
        and bool(c.id.strip() and c.entity.strip() and c.value.strip() and c.unit.strip())
        and isinstance(c.state, Review)
    )


def _checked(c: Claim) -> bool:
    return bool(c.reviewer.strip() and c.checked is not None and c.review_by is not None)


def _citations(claims: Iterable[Claim], docs: dict[str, Document]) -> tuple[Citation, ...]:
    # The original URL and issuer identify a source, not the number of derived
    # directory hits. Reviewers must map translations to their original.
    result: dict[tuple[str, str], Citation] = {}
    for c in sorted(claims, key=lambda c: c.id):
        d = docs[c.document_id]
        result.setdefault(
            (d.authority, d.original_url.split("#", 1)[0]),
            Citation(
                c.id,
                d.id,
                d.authority,
                d.original_url,
                d.locator,
                d.language,
                d.published,
                c.effective,
                c.expires,
                c.retrieved,
                c.checked,
                c.review_by,
                d.reuse,
            ),
        )
    return tuple(result.values())


def reconcile(
    query: Query,
    claims: Iterable[Claim],
    registry: Iterable[Document],
    *,
    as_of: date,
    offline: bool = False,
) -> Decision:
    """Compare only the named field. No fuzzy matching or live/cache writes.

    Conflicts have no winning value. A confirmed later notice must identify the
    earlier revision and be issued by the same authority or explicitly delegated
    in a future contract. Independent authorities cannot displace each other by
    recency. Offline guidance never implies 'open now' or current eligibility.
    """
    scope = query.scope

    def stop(reason: str, rows=(), status: Status = Status.ABSTAIN) -> Decision:
        rows = tuple(rows)
        return Decision(
            status,
            reason,
            citations=_citations(rows, docs),
            cached=offline,
            affected_revisions=tuple(sorted({c.id for c in rows})),
        )

    docs: dict[str, Document] = {}
    if not (
        isinstance(scope.field, Field)
        and all(v.strip() for v in (scope.jurisdiction, scope.activity, scope.place_role))
        and (query.entity is None or query.entity.strip())
    ):
        return stop("incomplete_scope")
    for d in registry:
        if d.id in docs and docs[d.id] != d:
            return stop("ambiguous_document_id")
        docs[d.id] = d

    pool: dict[str, Claim] = {}
    for row in claims:
        if row.scope != scope or (query.entity is not None and query.entity != row.entity):
            continue
        if row.document_id not in docs or not _credible(row, docs[row.document_id], as_of):
            continue
        if row.id in pool and pool[row.id] != row:
            return stop("ambiguous_claim_revision")
        pool[row.id] = row
    reviewed = [
        c
        for c in pool.values()
        if _checked(c) and c.state in (Review.REVIEWED, Review.WITHDRAWN) and c.effective <= as_of
    ]

    # Apply authorised supersession even after the replacement expires or is
    # withdrawn; never resurrect an old rule merely because fresher data is missing.
    def original_key(c: Claim) -> tuple:
        d = docs[c.document_id]
        return (
            d.authority,
            d.original_url.split("#", 1)[0],
            d.published,
            c.entity,
            c.effective,
            c.value,
            c.unit,
        )

    retired_origins = {original_key(c) for c in reviewed if c.state is Review.WITHDRAWN}
    for new in reviewed:
        dn = docs[new.document_id]
        for older_id in new.supersedes:
            old = pool.get(older_id)
            if old is None:
                # Without the named predecessor we cannot retire all translations
                # of its original document, even when the successor has expired.
                return stop("incomplete_supersession_history", (new,))
            do = docs[old.document_id]
            if (
                new.entity == old.entity
                and dn.authority == do.authority
                and dn.kind is SourceKind.OFFICIAL
                and do.kind is SourceKind.OFFICIAL
                and dn.published >= do.published
                and new.effective > old.effective
            ):
                # A translated/copy row must not resurrect the very same
                # original claim under a fresh local revision ID.
                retired_origins.add(original_key(old))
    retired = {c.id for c in pool.values() if original_key(c) in retired_origins}

    current = [
        c
        for c in reviewed
        if c.id not in retired
        and c.state is Review.REVIEWED
        and (c.expires is None or as_of <= c.expires)
        and as_of <= c.review_by
    ]
    leads = [
        c
        for c in pool.values()
        if c.id not in retired
        and c.state is Review.PENDING
        and c.effective <= as_of
        and (c.expires is None or as_of <= c.expires)
    ]
    # Known unresolved changes do not vanish merely because time passed.
    if not current:
        live = [c for c in leads if c.retrieved == as_of]
        if live and not offline:
            if len({c.entity for c in leads}) > 1 or len({(c.value, c.unit) for c in leads}) > 1:
                return stop("lead_disagreement", leads, Status.CONFLICT)
            return stop("source_for_manual_review_only", live, Status.LEAD)
        return stop("not_current" if reviewed else "no_competent_record", reviewed)
    if query.entity is None and len({c.entity for c in current + leads}) > 1:
        return stop("clarify_institution", current + leads, Status.CONFLICT)
    if len({(c.value, c.unit) for c in current}) != 1:
        return stop("different_field_values_or_units", current, Status.CONFLICT)
    # A later unresolved official change is not a silent override. Abstain until
    # a steward resolves it, rather than sending someone to the old counter.
    contradicted = [
        c
        for c in leads
        if (c.value, c.unit) != (current[0].value, current[0].unit)
        and docs[c.document_id].kind is SourceKind.OFFICIAL
    ]
    if contradicted:
        return stop("pending_official_disagreement", current + contradicted, Status.CONFLICT)
    if offline and scope.field in (Field.HOURS, Field.FEE, Field.INTAKE, Field.ELIGIBILITY_RULE):
        return stop("online_recheck_required", current)
    top = current[0]
    if scope.field is Field.NAVIGATION:
        return Decision(
            Status.LEAD, "navigation_only", top.value, top.unit, _citations(current, docs), offline
        )
    return Decision(
        Status.COMPATIBLE,
        "reviewed_cache" if offline else "reviewed_evidence",
        top.value,
        top.unit,
        _citations(current, docs),
        offline,
    )


@dataclass(frozen=True)
class ReviewPreview:
    operation: str
    from_revision: str
    candidate_revision: str
    before: Decision
    after: Decision
    reason: str
    requires_manual_review: bool = True


def preview_review(
    operation: str,
    from_revision: str,
    candidate_revision: str,
    reason: str,
    query: Query,
    before: Iterable[Claim],
    candidate: Iterable[Claim],
    registry: Iterable[Document],
    *,
    as_of: date,
) -> ReviewPreview:
    """Compare candidate releases for a steward; no apply/persist or rollback API.

    The caller supplies a complete candidate including durable tombstones. Old
    claims alone must never be copied back into a live registry by a UI rollback.
    """
    if operation not in {"update", "rollback"} or from_revision == candidate_revision:
        raise ValueError("Choose distinct releases and an update or rollback preview")
    if not all(s.strip() for s in (from_revision, candidate_revision, reason)):
        raise ValueError("An explicit revision pair and review reason are required")
    docs, old, new = tuple(registry), tuple(before), tuple(candidate)
    # Preserve referenced predecessors too: they identify an original across
    # derived translations and are needed after a successor expires.
    predecessor_ids = {ref for c in (*old, *new) for ref in c.supersedes}
    historical = [
        c for c in old if c.state is Review.WITHDRAWN or c.supersedes or c.id in predecessor_ids
    ]
    if any(c not in new for c in historical):
        raise ValueError("Keep withdrawal and supersession history in the candidate")
    return ReviewPreview(
        operation,
        from_revision,
        candidate_revision,
        reconcile(query, old, docs, as_of=as_of),
        reconcile(query, new, docs, as_of=as_of),
        reason,
    )
