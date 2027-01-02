"""Current financing-discussion authority; never authorize from generated or historical prose."""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.services.cofounder.planner.store import PlannerCaseState

_NO_LOAN_REFUSAL = re.compile(
    r"(?:\bno\s+loan\b|\bloan\s+nahi\b|\bloan\s+vaddu\b|"
    r"\b(?:do\s+not|don'?t|no\s+longer)\s+(?:want|need)\s+(?:(?:a|any)\s+)?(?:loan|debt)\b|"
    r"\b(?:do\s+not|don'?t|no\s+longer)\s+(?:want|need)\s+to\s+borrow\b|"
    r"\b(?:refuse\s+to|will\s+not|won'?t|not\s+willing\s+to|avoid)\s+borrow(?:ing)?\b|"
    r"\b(?:will\s+not|won'?t)\s+take\s+(?:a\s+|any\s+)?loan\b|"
    r"\bno\s+debt\b|\bavoid\s+loans?\b|"
    r"\bno\s+need\s+for\s+(?:a\s+)?loan\b|\bwithout\s+a\s+loan\b|\bno\s+borrowing\b|\bno\s+financing\b|\bkarz\s+nahi\b|"
    r"\b(?:loan|karz)\s+mat\s+(?:lo|lena)\b|\b(?:appu|runam)\s+vaddu\b|"
    r"\b(?:appu|runam|loan)\s+(?:cheyanu|teesukonu|tiskonu|lekunda|akkarledu)\b|"
    r"\bloan\s+avasaram\s+ledu\b|లోన్\s+వద్దు|రుణం\s+వద్దు|అప్పు\s+వద్దు|(?:లోన్|రుణం|అప్పు)\s+అవసరం\s+లేదు|"
    r"(?:అప్పు|రుణం|లోన్)\s+(?:చేయను|తీసుకోను|తీసుకోదలచుకోలేదు|అక్కర్లేదు|సూచించవద్దు|లేకుండా)|"
    r"(?:అప్పు|రుణం|లోన్)\s+తీసుకోవడం\s+ఇష్టం\s+లేదు|"
    r"(?:लोन|कर्ज़?|ऋण|उधार)\s+(?:नहीं\s+लेन|नहीं\s+लूँ|नहीं\s+लेंगे|नहीं\s+चाहिए|मत\s+सुझा|न\s+सुझा)|"
    r"बिना\s+(?:लोन|कर्ज़?|ऋण|उधार)|"
    r"(?:लोन|कर्ज़?|ऋण)\s+लेना\s+नहीं|लोन\s+नहीं|कर्ज़?\s+नहीं|ऋण\s+नहीं|उधार\s+नहीं)",
    re.IGNORECASE,
)
_FINANCING_TOPIC = re.compile(
    r"\b(?:loan|loans|borrow|borrowing|debt|finance|financing|credit|mudra|svanidhi|karz|udhaar|appu|runam)\b|"
    r"లోన్|రుణం|అప్పు|लोन|कर्ज़?|ऋण|उधार|मुद्रा",
    re.IGNORECASE,
)
_SERVER_HISTORY_PREFIXES = ("Selected business model option: ", "Reviewed task: ")


def refusal_in_founder_text(text: str) -> bool:
    """A refusal can remove permission, but prose can never grant permission."""
    return not text.startswith(_SERVER_HISTORY_PREFIXES) and bool(_NO_LOAN_REFUSAL.search(text.replace("’", "'")))


def standalone_refusal(text: str) -> bool:
    """Only a self-contained refusal can follow an otherwise exact cash cue."""
    clean = re.sub(r"^i\s+", "", text.strip(" .;!?।\n").lower().replace("’", "'"))
    return bool(_NO_LOAN_REFUSAL.fullmatch(clean))


def financing_topic_in_founder_text(text: str) -> bool:
    """Ambiguous new finance-related prose needs a new explicit approval."""
    return not text.startswith(_SERVER_HISTORY_PREFIXES) and bool(_FINANCING_TOPIC.search(text))


def explicit_refusal_value(text: str) -> bool:
    return text.strip().lower() in {"false", "no"} or refusal_in_founder_text(text)


def set_financing_authority(
    state: PlannerCaseState, *, revision: int, requested: bool, refused: bool,
) -> None:
    """Only structured explicit approval may set requested=True."""
    state.financing_requested = requested
    state.financing_refused = refused and not requested
    state.financing_authority_revision = revision


def effective_financing_authority(state: PlannerCaseState) -> tuple[bool, bool]:
    """Return (explicitly permitted, explicitly refused), respecting newer corrections.

    The revision-stamped flag is server-owned. Current/newer explicit unknown or
    withdrawal revokes it, and new founder-authored financing prose requires renewed explicit approval. Neither
    historical affirmatives nor model-derived option/task histories can grant it.
    """
    requested = state.financing_requested
    refused = state.financing_refused and not requested
    stamp = state.financing_authority_revision
    latest_review = -1 if stamp is None else stamp
    for stmt in state.founder_statements:
        if stmt.reported_at_revision <= latest_review:
            continue
        if stmt.field == "financing_requested" and stmt.provenance == "founder_confirmed_edit":
            requested = False
            refused = stmt.status == "current" and not stmt.is_unknown and explicit_refusal_value(stmt.value)
            latest_review = stmt.reported_at_revision
        elif (
            stmt.field == "authored_utterance"
            and stmt.provenance == "founder_verbatim"
            and not stmt.is_unknown
            and (refusal_in_founder_text(stmt.value) or (requested and financing_topic_in_founder_text(stmt.value)))
        ):
            requested, refused = False, refusal_in_founder_text(stmt.value)
            latest_review = stmt.reported_at_revision
    # Legacy unversioned history cannot safely restore permission. It may veto
    # an unstamped old flag; a newer explicit edit always outranks that history.
    if stamp is None and latest_review == -1:
        if any(
            turn.get("role") == "founder" and refusal_in_founder_text(str(turn.get("text") or ""))
            for turn in state.conversation_history
        ):
            return False, True
    return requested, refused


def record_current_refusal(state: PlannerCaseState, *, text: str, revision: int) -> None:
    refused = refusal_in_founder_text(text)
    requested, _ = effective_financing_authority(state)
    if not refused and not (requested and financing_topic_in_founder_text(text)):
        return
    set_financing_authority(state, revision=revision, requested=False, refused=refused)
    for stmt in state.founder_statements:
        if stmt.field == "financing_requested" and stmt.status == "current":
            stmt.status = "superseded"
