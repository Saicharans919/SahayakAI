"""Only select a canonical catalogue desk response or its existing paper question.

The reference selector is local and deterministic. No provider adapter, profile
details, source payload, persistence, or action authority is part of this seam.
"""

from dataclasses import dataclass
from datetime import date
from typing import NamedTuple

from app.services.knowledge.blueprint_reconcile import Field, Review, Scope
from app.services.policy.reviewed_desk_preview import (
    CatalogueReference,
    DeskSnapshot,
    ReviewedDeskRequest,
    ReviewedDeskResponse,
)

Refs = tuple[tuple[str, str], ...]


class _Binding(NamedTuple):
    profile_revision: int
    catalogue_revision: str
    evidence_revision: str
    place_role: str
    state_key: str
    civil_area_key: str
    activity_key: str
    day: date
    language: str


@dataclass(frozen=True, slots=True, eq=False)
class _IssuedView:
    """The instance identity is the non-serializable, same-call capability."""

    binding: _Binding
    references: Refs


def _issue(
    request: ReviewedDeskRequest, catalogue: CatalogueReference,
    snapshot: DeskSnapshot, canonical: ReviewedDeskResponse,
) -> _IssuedView | None:
    area, activity, day = request.work_area, request.activity_key, request.as_of
    revision = request.expected_profile.version
    if (
        request.place_role != "work" or request.founder_confirmed_scope is not True
        or area is None or activity is None or type(day) is not date
        or request.language != catalogue.language or day != catalogue.as_of
        or type(revision) is not int or revision < 1
        or canonical.profile_basis != request.expected_profile
        or canonical.work_area != area or canonical.activity_key != activity or canonical.as_of != day
        or canonical.scope_confirmed_by_founder is not True or canonical.field != "responsible_desk"
        or canonical.snapshot_revision != snapshot.revision or canonical.state != "evidence_compatible"
        or canonical.action_authorized is not False
        or not canonical.desk_label or not canonical.sources
    ):
        return None
    # No founder/profile UUID crosses this seam. The already authenticated
    # request and its trusted result were compared by full profile reference
    # above; identical version numbers in different calls confer no identity.
    binding = _Binding(revision, catalogue.release_revision, snapshot.revision,
                       "work", area.state_key, area.civil_area_key, activity, day, request.language)
    refs: Refs = tuple((s.claim_revision, s.original_document) for s in canonical.sources)
    if (
        any(type(c) is not str or not c or type(d) is not str or not d for c, d in refs)
        or len({c for c, _ in refs}) != len(refs) or len({d for _, d in refs}) != len(refs)
    ):
        return None
    # Bind each admitted pair back to this exact server snapshot and field.
    # This is only a wiring check, not a second reconciler: the canonical
    # preview remains the owner of withdrawals, disputes, rights and freshness.
    scope = Scope(Field.RESPONSIBLE_DESK, f"civil:{area.state_key}/{area.civil_area_key}",
                  f"activity:{activity}", "work")
    visible_docs = {doc.id for doc in snapshot.registry}
    eligible = {(row.id, row.document_id) for row in snapshot.claims
                if row.scope == scope and row.state is Review.REVIEWED
                and row.unit == "text" and row.value == canonical.desk_label
                and row.document_id in visible_docs}
    if not set(refs) <= eligible:
        return None
    return _IssuedView(binding, refs)


def _deterministic_candidate(context: _IssuedView) -> tuple[_IssuedView, dict]:
    return context, {
        "kind": "show_reviewed_desk_reference",
        "references": [{"claim_revision": claim, "original_document": doc} for claim, doc in context.references],
    }


def _closed(value: object, keys: frozenset[str]) -> bool:
    return (
        type(value) is dict and len(value) == len(keys)
        and all(type(key) is str for key in value) and value.keys() == keys
    )


def _allowed(proposal: object, issued: _IssuedView, bound: _Binding, admitted: Refs) -> bool:
    if (
        type(proposal) is not tuple or len(proposal) != 2 or proposal[0] is not issued
        or issued.binding is not bound or issued.references is not admitted
    ):
        return False
    move = proposal[1]
    if not _closed(move, frozenset({"kind", "references"})):
        return False
    kind, references = move["kind"], move["references"]
    if type(kind) is not str or type(references) is not list:
        return False
    # Even a well-formed paper choice must never display a desk.
    if kind == "ask_one_paper_question" and not references:
        return False
    if kind != "show_reviewed_desk_reference" or len(references) != len(admitted):
        return False
    pairs = []
    for pair in references:
        if not _closed(pair, frozenset({"claim_revision", "original_document"})):
            return False
        claim, doc = pair["claim_revision"], pair["original_document"]
        if type(claim) is not str or type(doc) is not str:
            return False
        pairs.append((claim, doc))
    return len(set(pairs)) == len(pairs) and set(pairs) == set(admitted)


def scoped_decision_advice(
    request: ReviewedDeskRequest, catalogue: CatalogueReference,
    snapshot: DeskSnapshot, canonical: ReviewedDeskResponse,
) -> ReviewedDeskResponse:
    paper = canonical.model_copy(update={"state": "needs_check", "desk_label": None,
                                         "sources": (), "action_authorized": False})
    current = _issue(request, catalogue, snapshot, canonical)
    if current is None:
        return paper
    bound, admitted = current.binding, current.references
    try:
        proposal = _deterministic_candidate(current)
    except Exception:
        return paper
    # Never render a proposal field: pass through original trusted data only.
    return canonical if _allowed(proposal, current, bound, admitted) else paper
