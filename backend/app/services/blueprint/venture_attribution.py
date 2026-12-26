"""Offline attribution contract, not a ledger writer, API, schema or authorization source.

All rows are immutable synthetic/read evidence supplied by a future authenticated
adapter in one database transaction. Never build a WriterOutcome from client data.
"""
from dataclasses import dataclass
from enum import Enum
from uuid import UUID


class Origin(Enum):
    NEW_ROW_IN_THIS_UNIT = "new_row_in_this_unit"
    EXACT_EXISTING_RECEIPT = "exact_existing_receipt"


class Verdict(Enum):
    PROPOSE_EXPENSE_LINK = "propose_expense_link"
    ALREADY_LINKED = "already_linked"
    SAME_VENTURE_REVERSAL = "same_venture_reversal"
    UNKNOWN_UNATTRIBUTED = "unknown_unattributed"
    HOLD = "hold"


@dataclass(frozen=True, slots=True)
class ScopeRef:
    """Stable venture ID is separate from the version of the explicit selection."""
    venture_id: UUID
    selection_id: UUID
    version: int


@dataclass(frozen=True, slots=True)
class CurrentScope:
    owner: UUID
    ref: ScopeRef
    active: bool


@dataclass(frozen=True, slots=True)
class TransactionRef:
    owner: UUID
    transaction_id: UUID
    operation_id: str
    kind: str
    stored_status: str
    reverses_id: UUID | None = None


@dataclass(frozen=True, slots=True)
class WriterOutcome:
    # EXACT_EXISTING_RECEIPT means full original-operation comparison already
    # passed at the write rail. An operation ID by itself is never that proof.
    origin: Origin
    transaction: TransactionRef


@dataclass(frozen=True, slots=True)
class ExpenseLink:
    owner: UUID
    transaction_id: UUID
    scope: ScopeRef


@dataclass(frozen=True, slots=True)
class LinkRecord:
    """The adapter must read dedicated server-written attribution audit rows only."""
    link: ExpenseLink
    audits: tuple[ExpenseLink, ...]


@dataclass(frozen=True, slots=True)
class Evidence:
    # Exact filtered reads, not samples from an owner's entire database: a
    # satisfied "one" requires uniqueness, not "first" or "latest".
    selections: tuple[CurrentScope, ...]
    operation_rows: tuple[TransactionRef, ...]
    expense_links: tuple[LinkRecord, ...]
    target_expenses: tuple[TransactionRef, ...] = ()
    reversal_rows: tuple[TransactionRef, ...] = ()


@dataclass(frozen=True, slots=True)
class Plan:
    verdict: Verdict
    # Only a fresh expense proposal carries the link and matching audit intent.
    # Other verdicts have no write intent, monetary values or private projection.
    proposal: ExpenseLink | None = None


HOLD = Plan(Verdict.HOLD)
UNKNOWN = Plan(Verdict.UNKNOWN_UNATTRIBUTED)


def _ref(ref: ScopeRef) -> bool:
    return (isinstance(ref, ScopeRef) and isinstance(ref.venture_id, UUID)
            and isinstance(ref.selection_id, UUID) and type(ref.version) is int and ref.version >= 1)


def _ordinary(row: TransactionRef) -> bool:
    return row.kind == "expense" and row.stored_status == "committed" and row.reverses_id is None


def _audited(record: LinkRecord, owner: UUID, txn_id: UUID) -> bool:
    link = record.link
    return (link.owner == owner and link.transaction_id == txn_id and _ref(link.scope)
            and len(record.audits) == 1 and _ref(record.audits[0].scope) and record.audits == (link,))


def plan_attribution(owner: UUID, requested: ScopeRef | None, expected_operation: str,
                     outcome: WriterOutcome, evidence: Evidence) -> Plan:
    """Propose one sidecar for a NEW scoped expense, never a financial operation.

    The adapter supplies current authenticated selection, trusted writer provenance
    and *complete* owner/operation results. For expense input, expense_links and
    reversal_rows concern that expense; for a reversal they concern its target.
    No context/profile/label/order/date fallback and no implicit historical repair.
    """
    row = outcome.transaction
    if (not isinstance(owner, UUID) or row.owner != owner or not isinstance(row.transaction_id, UUID)
            or not isinstance(expected_operation, str) or not expected_operation.strip()
            or len(expected_operation) > 120 or row.operation_id != expected_operation
            or outcome.origin not in (Origin.NEW_ROW_IN_THIS_UNIT, Origin.EXACT_EXISTING_RECEIPT)
            or evidence.operation_rows != (row,)):
        return HOLD
    if requested is None:
        return UNKNOWN
    if not _ref(requested) or evidence.selections != (CurrentScope(owner, requested, True),):
        return HOLD
    if evidence.selections[0].active is not True or not _ref(evidence.selections[0].ref):
        return HOLD
    if _ordinary(row):
        if evidence.reversal_rows or evidence.target_expenses:
            return HOLD
        proposed = ExpenseLink(owner, row.transaction_id, requested)
        if outcome.origin is Origin.NEW_ROW_IN_THIS_UNIT:
            return HOLD if evidence.expense_links else Plan(Verdict.PROPOSE_EXPENSE_LINK, proposed)
        if not evidence.expense_links:
            return UNKNOWN  # The prior receipt exists but had no attributable venture.
        if len(evidence.expense_links) == 1:
            record = evidence.expense_links[0]
            if _audited(record, owner, row.transaction_id) and record.link == proposed:
                return Plan(Verdict.ALREADY_LINKED)
        return HOLD
    # Existing schema: the reversal is a separate row with status "reversed";
    # its original may still be marked "committed". Never calculate a refund.
    if (row.kind != "reversal" or row.stored_status != "reversed"
            or not isinstance(row.reverses_id, UUID) or row.transaction_id == row.reverses_id
            or len(evidence.target_expenses) != 1 or evidence.reversal_rows != (row,)):
        return HOLD
    target = evidence.target_expenses[0]
    if (target.owner != owner or target.transaction_id != row.reverses_id or not _ordinary(target)
            or target.operation_id == row.operation_id):
        return HOLD
    if not evidence.expense_links:
        return UNKNOWN
    if len(evidence.expense_links) == 1:
        record = evidence.expense_links[0]
        if _audited(record, owner, target.transaction_id) and record.link.scope.venture_id == requested.venture_id:
            # Derived from the exact target; not an independently assignable link.
            return Plan(Verdict.SAME_VENTURE_REVERSAL)
    return HOLD
