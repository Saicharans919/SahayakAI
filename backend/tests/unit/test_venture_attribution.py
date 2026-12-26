"""Pure planning only. The dates, IDs, visits and rows here are entirely synthetic."""
from dataclasses import replace
from uuid import UUID

import pytest

from app.services.blueprint.venture_attribution import (
    HOLD,
    UNKNOWN,
    CurrentScope,
    Evidence,
    ExpenseLink,
    LinkRecord,
    Origin,
    Plan,
    ScopeRef,
    TransactionRef,
    Verdict,
    WriterOutcome,
    plan_attribution,
)


def uid(n):
    return UUID(int=n)


ALICE, BOB, V1, V2, EXP_ID, REV_ID = map(uid, range(1, 7))
A = ScopeRef(V1, uid(11), 1)
B = ScopeRef(V2, uid(12), 1)
EXP = TransactionRef(ALICE, EXP_ID, "op-1", "expense", "committed")
REV = TransactionRef(ALICE, REV_ID, "op-2", "reversal", "reversed", EXP_ID)
LINK = ExpenseLink(ALICE, EXP_ID, A)
AUDITED = LinkRecord(LINK, (LINK,))
FRESH = Origin.NEW_ROW_IN_THIS_UNIT
RETRY = Origin.EXACT_EXISTING_RECEIPT


def ev(scope=A, row=EXP, links=()):
    return Evidence((CurrentScope(row.owner, scope, True),), (row,), links)


def decide(evidence=None, *, row=EXP, scope=A, owner=ALICE, op=None, origin=FRESH):
    return plan_attribution(owner, scope, row.operation_id if op is None else op,
                            WriterOutcome(origin, row), evidence if evidence is not None else ev())


def test_fresh_one_proposal_and_single_audit_then_same_receipt_is_read_only():
    e = ev()
    first = decide(e)
    assert first == Plan(Verdict.PROPOSE_EXPENSE_LINK, LINK)
    assert e.expense_links == ()  # the function never mutates its input or commits
    e = replace(e, expense_links=(LinkRecord(first.proposal, (first.proposal,)),))
    assert decide(e, origin=RETRY) == Plan(Verdict.ALREADY_LINKED)
    assert decide(e) == HOLD  # contradictory "fresh" alongside an existing attribution


def test_two_ventures_do_not_rebind_operation_or_borrow_scope_and_two_owners_can_reuse_id():
    assert decide(ev(B), scope=B).proposal == ExpenseLink(ALICE, EXP_ID, B)
    assert decide(ev(B, links=(AUDITED,)), scope=B, origin=RETRY) == HOLD
    assert decide(ev(B, links=(AUDITED,)), scope=B, origin=FRESH) == HOLD
    assert decide(ev(B), scope=A) == HOLD
    own = replace(EXP, owner=BOB, transaction_id=uid(22))  # different owner, same operation_id
    assert decide(ev(B, own), scope=B, owner=BOB, row=own).proposal == ExpenseLink(BOB, uid(22), B)
    assert decide(ev(B, own), scope=B, owner=ALICE, row=own) == HOLD


@pytest.mark.parametrize("selections", [
    (), (CurrentScope(ALICE,A,False),), (CurrentScope(BOB,A,True),),
    (CurrentScope(ALICE,A,True),CurrentScope(ALICE,A,True)),
    (CurrentScope(ALICE,replace(A,version=2),True),), (CurrentScope(ALICE,replace(A,selection_id=uid(27)),True),),
    (CurrentScope(ALICE,B,True),), (CurrentScope(ALICE,replace(A,version=True), True),),
])
def test_missing_ambiguous_foreign_old_or_revoked_selection(selections):
    assert decide(replace(ev(), selections=selections)) == HOLD


@pytest.mark.parametrize("scope", [replace(A,version=0), replace(A,version=True), replace(A,version=-1),
                                   replace(A,venture_id="same label"), replace(A,selection_id="paper")])
def test_refs_are_opaque_and_versions_exact(scope):
    assert decide(ev(scope), scope=scope) == HOLD


def test_existing_unscoped_never_backfills_even_current_selection():
    assert decide(ev(), origin=RETRY) == UNKNOWN
    assert decide(ev(), scope=None) == UNKNOWN
    assert decide(ev(links=(AUDITED,)), scope=None, origin=RETRY) == UNKNOWN


@pytest.mark.parametrize("rows", [(),(EXP,EXP),(replace(EXP,transaction_id=uid(99)),),
                                   (replace(EXP,owner=BOB),),(replace(EXP,kind="sale"),)])
def test_owner_operation_resolution_must_be_exact_and_unique(rows):
    assert decide(replace(ev(), operation_rows=rows)) == HOLD


@pytest.mark.parametrize("fault", ["different receipt","different owner","different selection","no audit",
                                   "duplicate audit","wrong audit","ambiguous links"])
def test_retry_cannot_invent_a_second_venture_or_event(fault):
    wrong = replace(LINK, owner=BOB)
    alt = {"different receipt":replace(LINK,transaction_id=uid(97)), "different owner":wrong,
           "different selection":replace(LINK,scope=B)}.get(fault,LINK)
    rec=LinkRecord(alt,(alt,))
    if fault=="no audit": rec=replace(rec,audits=())
    if fault=="duplicate audit": rec=replace(rec,audits=(alt,alt))
    if fault=="wrong audit": rec=replace(rec,audits=(wrong,))
    links=(rec,rec) if fault=="ambiguous links" else (rec,)
    assert decide(ev(links=links),origin=RETRY)==HOLD


@pytest.mark.parametrize("kind,status,target", [("expense","recoverable",None),("sale","committed",None),
    ("advance","committed",None),("expense","reversed",None),("expense","committed",uid(35))])
def test_unsupported_or_noncommitted_entries_never_gain_attribution(kind,status,target):
    row=replace(EXP,kind=kind,stored_status=status,reverses_id=target)
    assert decide(ev(row=row), row=row)==HOLD


def reversal_ev(scope=A):
    return replace(ev(scope,REV,(AUDITED,)),target_expenses=(EXP,),reversal_rows=(REV,))


def test_exact_reversal_inherits_venture_without_creating_a_second_link_even_on_retry():
    for origin in (FRESH,RETRY):
        assert decide(reversal_ev(),row=REV,origin=origin)==Plan(Verdict.SAME_VENTURE_REVERSAL)
    later=replace(A,selection_id=uid(45),version=2)
    assert decide(reversal_ev(later),row=REV,scope=later)==Plan(Verdict.SAME_VENTURE_REVERSAL)
    assert decide(reversal_ev(B),row=REV,scope=B)==HOLD
    assert decide(replace(reversal_ev(),expense_links=()),row=REV)==UNKNOWN
    assert decide(replace(ev(links=(AUDITED,)),reversal_rows=(REV,)),origin=RETRY)==HOLD


@pytest.mark.parametrize("field,value", [
    ("target_expenses",()),("target_expenses",(EXP,EXP)),("target_expenses",(replace(EXP,owner=BOB),)),
    ("target_expenses",(replace(EXP,transaction_id=uid(31)),)),("target_expenses",(replace(EXP,kind="sale"),)),
    ("reversal_rows",()),("reversal_rows",(REV,replace(REV,transaction_id=uid(41)))),
    ("reversal_rows",(replace(REV,reverses_id=uid(41)),)),("expense_links",(AUDITED,AUDITED)),
    ("expense_links",(LinkRecord(LINK,()),)),
])
def test_ambiguous_reversal_cannot_assign_or_move_expense(field,value):
    assert decide(replace(reversal_ev(), **{field:value}),row=REV)==HOLD


def test_plan_is_minimal_and_does_not_change_any_ledger_or_household_budget():
    assert set(ExpenseLink.__dataclass_fields__)=={"owner","transaction_id","scope"}
    assert set(ScopeRef.__dataclass_fields__)=={"venture_id","selection_id","version"}
    assert set(Plan.__dataclass_fields__)=={"verdict","proposal"}
    assert decide(op="same-operation-other-request")==HOLD
    assert decide(origin="EXACT_EXISTING_RECEIPT")==HOLD
