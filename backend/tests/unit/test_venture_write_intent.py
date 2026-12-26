"""Only immutable synthetic observations and PostgreSQL compilation. No engine/SQL/transaction."""
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from uuid import UUID

import pytest

from app.services.blueprint import venture_write_intent as w
from app.services.blueprint.venture_attribution import (
    CurrentScope,
    Evidence,
    ExpenseLink,
    LinkRecord,
    Origin,
    ScopeRef,
    TransactionRef,
    WriterOutcome,
)


def uid(n): return UUID(int=n)


U,O,V,S,X,Y,TX,REV,AUD=map(uid,range(1,10))
NOW=datetime(2031,2,5,tzinfo=UTC)
A=w.Actor(U,O,V); REF=ScopeRef(V,S,1)
EXP=w.Intent("expense",REF,"fixed-owner-op"); REVERSE=w.Intent("reversal",REF,"separate-op",TX)
ROW=TransactionRef(O,TX,EXP.operation,"expense","committed")
R=TransactionRef(O,REV,REVERSE.operation,"reversal","reversed",TX)
ASCOPE=CurrentScope(O,REF,True);LINK=ExpenseLink(O,TX,REF); WIT=LinkRecord(LINK,(LINK,))
HIST=w.Version(O,REF,"active",NOW-timedelta(hours=1),NOW+timedelta(hours=4))


def evidence(names=w.BASE_CHECKS):
    return w.Checkpoint(uid(99),tuple((n,sha256(("synthetic gate: "+n).encode()).hexdigest()) for n in sorted(names)))


def lease(req=EXP, *, extra=()):
    obs=evidence(w.BASE_CHECKS|set(extra))
    return w.prepare(A,req,obs,approved_pin=obs.digest())


def snapshot(ls, *, history=(HIST,), previous=(), **changes):
    base=w.Recheck(A,ls.checkpoint,tuple(step.phase for step in ls.locks),NOW,((O,V),),history,previous)
    return replace(base,**changes)


def expense_decision(*, old=(), e=None, receipt_origin=Origin.NEW_ROW_IN_THIS_UNIT, current=None,
                     current_unit=U, audit=AUD):
    ls=lease();pre=snapshot(ls,previous=old);post=current or replace(pre,previous_operation=(ROW,))
    proof=w.RailReceipt(current_unit,WriterOutcome(receipt_origin,ROW),e or Evidence((ASCOPE,),(ROW,),()))
    return w.after_rail(ls,pre,post,proof,audit_id=audit)


@pytest.mark.parametrize("name",sorted(w.BASE_CHECKS))
def test_one_missing_install_privilege_visibility_or_atomicity_gate_disables(name):
    obs=evidence(w.BASE_CHECKS-{name});assert w.prepare(A,EXP,obs,approved_pin=obs.digest()) is None


def test_no_self_authorizing_checkpoint_no_mutation_on_missing_pin_or_ambiguous_gates():
    obs=evidence()
    assert w.prepare(A,EXP,obs,approved_pin=None) is None
    assert w.prepare(A,EXP,None,approved_pin=obs.digest()) is None
    other=replace(obs,identity=uid(616));assert w.prepare(A,EXP,other,approved_pin=obs.digest()) is None
    for broken in (replace(obs,observations=obs.observations+obs.observations[:1]),
                   replace(obs,observations=obs.observations+(("new_permission","3"*64),)),
                   replace(obs,observations=tuple((k,"yes") for k,v in obs.observations))):
        assert w.prepare(A,EXP,broken,approved_pin=broken.digest()) is None


def test_bound_lock_sequence_never_proves_absence_and_cannot_create_a_venture():
    ls=lease();assert tuple(s.phase for s in ls.locks)==("venture","selection_root","owner_operation")
    for x in ls.locks:
        assert "FOR UPDATE" in x.sql and "SELECT " in x.sql and "INSERT " not in x.sql
        assert str(O) not in x.sql and O in dict(x.parameters).values()
    assert EXP.operation in dict(ls.locks[-1].parameters).values()
    assert w.after_lock(ls,snapshot(ls)).result=="existing_same_unit_rail_must_verify"
    assert w.after_lock(ls,snapshot(ls,previous=(replace(ROW,kind="sale"),)))==w.HOLD


@pytest.mark.parametrize("change",[{"actor":replace(A,owner=X)},{"actor":replace(A,unit=X)},
     {"actor":replace(A,chosen_venture=X)},{"checkpoint":"untrusted"},{"locked_in_order":("owner_operation","venture","selection_root")},
     {"venture_rows":()},{"venture_rows":((O,V),(O,V))},{"history":()},{"now":HIST.expires_at},{"now":HIST.issued_at-timedelta(seconds=1)},
     {"history":(replace(HIST,state="revoked"),)},{"history":(replace(HIST,ref=ScopeRef(V,S,2)),)},
     {"history":(HIST,replace(HIST,ref=ScopeRef(V,S,2)))},{"previous_operation":(ROW,ROW)},
     {"previous_operation":(replace(ROW,owner=X),)}])
def test_after_lock_rechecks_evidence_and_lease(change):
    ls=lease();assert w.after_lock(ls,replace(snapshot(ls),**change))==w.HOLD


def test_deliberate_current_venture_first_selection_and_append_only_revocation():
    req=w.Intent("select",REF);ls=lease(req)
    step=w.after_lock(ls,snapshot(ls,history=()),expires_at=HIST.expires_at);assert step.result=="selection_intent"
    insert=step.steps[0];assert "INSERT INTO venture_selection_history" in insert.sql and "UPDATE " not in insert.sql
    b=dict(insert.parameters);assert (b["scope_state"],b["selection_version"],b["root_version"])==("active",1,1)
    assert w.after_lock(ls,snapshot(ls),expires_at=HIST.expires_at)==w.HOLD
    assert w.after_lock(ls,snapshot(ls,history=()),expires_at=NOW)==w.HOLD
    assert lease(replace(req,scope=ScopeRef(V,S,2))) is None
    assert lease(replace(req,scope=ScopeRef(X,S,1))) is None
    revoke=lease(w.Intent("revoke",REF));retire=w.after_lock(revoke,snapshot(revoke))
    info=dict(retire.steps[0].parameters);assert (info["selection_version"],info["scope_state"],info["root_version"])==(2,"revoked",1)
    blocked=lease(w.Intent("revoke",ScopeRef(V,S,2)))
    assert w.after_lock(blocked,snapshot(blocked,history=(HIST,replace(HIST,ref=ScopeRef(V,S,2),state="revoked"))))==w.HOLD
    assert w.check_effect_counts(retire,(("append_selection_revision",1),))=="outer_transaction_still_must_confirm"


def test_fresh_expense_typed_proposal_compiles_only_matching_link_and_minimal_audit():
    p=expense_decision();assert p.result=="sidecar_and_audit_intent"
    link,audit=p.steps
    assert "INSERT INTO venture_expense_links" in link.sql and "INSERT INTO audit_events" in audit.sql
    assert "ON CONFLICT" not in link.sql+audit.sql and "INSERT INTO transactions" not in link.sql+audit.sql
    assert dict(link.parameters)==dict(founder_id=O,transaction_id=TX,venture_id=V,selection_id=S,selection_version=1)
    q=dict(audit.parameters)
    assert (q["id"],q["created_at"],q["entity_id"],q["founder_id"],q["operation_id"])==(AUD,NOW,str(TX),O,EXP.operation)
    assert q["event_type"]=="venture_expense_linked_v1" and q["entity_type"]=="venture_expense_link"
    values=[q[k] for k in sorted(q) if k.startswith("jsonb_build_object_")]
    assert values==["venture_id",str(V),"selection_id",str(S),"selection_version",1]
    for txt in ("amount","order_id","note","counterparty","reason","cash","refund"):
        assert txt not in (link.sql+audit.sql).lower()
    assert set(w.store._AUDIT.c.keys()).isdisjoint({"created_at"})  # private read mirror remains unchanged


@pytest.mark.parametrize("failure",[(("insert_expense_link",1),),(("insert_expense_link",0),("insert_link_audit",1)),
    (("insert_expense_link",1),("insert_link_audit",2)),(("insert_link_audit",1),("insert_expense_link",1)),
    (("insert_expense_link",True),("insert_link_audit",1)),()])
def test_partial_missing_duplicate_or_reordered_results_require_entire_outer_rollback(failure):
    p=expense_decision()
    assert w.check_effect_counts(p,failure)=="outer_rollback_required"
    assert w.check_effect_counts(p,(("insert_expense_link",1),("insert_link_audit",1)))=="outer_transaction_still_must_confirm"
    assert w.check_effect_counts(w.HOLD,())=="outer_rollback_required"


def test_current_receipt_replay_no_inserts_absence_race_and_other_venture_never_deduped():
    proof=Evidence((ASCOPE,),(ROW,),(WIT,))
    p=expense_decision(old=(ROW,),receipt_origin=Origin.EXACT_EXISTING_RECEIPT,e=proof)
    assert p==w.Plan("no_attribution_writes") and w.check_effect_counts(p,())=="outer_transaction_still_must_confirm"
    for alt in (replace(proof,expense_links=()),replace(proof,expense_links=(WIT,WIT)),
                replace(proof,expense_links=(LinkRecord(replace(LINK,scope=ScopeRef(X,S,1)),(LINK,)),))):
        assert expense_decision(old=(ROW,),receipt_origin=Origin.EXACT_EXISTING_RECEIPT,e=alt)==w.HOLD
    assert expense_decision(old=(),receipt_origin=Origin.EXACT_EXISTING_RECEIPT,e=proof)==w.HOLD
    assert expense_decision(old=(ROW,),receipt_origin=Origin.NEW_ROW_IN_THIS_UNIT)==w.HOLD
    assert expense_decision(current_unit=Y)==w.HOLD and expense_decision(audit=None)==w.HOLD


@pytest.mark.parametrize("after",[{"now":HIST.expires_at},{"actor":replace(A,unit=Y)},{"previous_operation":()},
    {"previous_operation":(replace(ROW,operation_id="other-op"),)},{"reverse_edges":(R,)},
    {"history":(HIST,replace(HIST,state="revoked",ref=ScopeRef(V,S,2)))}])
def test_lease_changed_or_expired_during_existing_rail_never_emits_attribution(after):
    ls=lease();post=replace(snapshot(ls),previous_operation=(ROW,))
    assert expense_decision(current=replace(post,**after))==w.HOLD


@pytest.mark.parametrize("missing",[(),("same_unit_internal_reversal",),("all_reversal_writers_serialized",),("owner_target_unique_edge",)])
def test_legacy_separate_reversal_rail_or_target_lock_alone_not_sufficient(missing):
    assert lease(REVERSE,extra=missing) is None


@pytest.mark.parametrize("second",["all_reversal_writers_serialized","owner_target_unique_edge"])
def test_hypothetical_protected_reversal_rail_only_preflights_then_requires_exact_confirmed_receipt(second):
    ls=lease(REVERSE,extra=("same_unit_internal_reversal",second))
    assert [s.phase for s in ls.locks]==["venture","selection_root","owner_operation","target_expense"]
    pre=snapshot(ls,targets=(ROW,),target_links=(WIT,))
    assert w.after_lock(ls,pre).result=="existing_same_unit_rail_must_verify"
    post=replace(pre,previous_operation=(R,),reverse_edges=(R,))
    ee=Evidence((ASCOPE,),(R,),(WIT,),(ROW,),(R,))
    nr=w.after_rail(ls,pre,post,w.RailReceipt(U,WriterOutcome(Origin.NEW_ROW_IN_THIS_UNIT,R),ee))
    assert nr.steps==() and nr.result=="no_attribution_writes"
    assert w.after_rail(ls,post,post,w.RailReceipt(U,WriterOutcome(Origin.EXACT_EXISTING_RECEIPT,R),ee))==nr
    for invalid in (replace(pre,targets=()),replace(pre,targets=(replace(ROW,owner=Y),)),
                    replace(pre,target_links=()),replace(pre,reverse_edges=(R,R)),
                    replace(pre,target_links=(LinkRecord(replace(LINK,scope=ScopeRef(X,S,1)),(LINK,)),))):
        assert w.after_lock(ls,invalid)==w.HOLD
    wrong=replace(R,reverses_id=Y)
    assert w.after_rail(ls,pre,post,w.RailReceipt(U,WriterOutcome(Origin.NEW_ROW_IN_THIS_UNIT,wrong),ee))==w.HOLD

def test_incomplete_or_substituted_effect_plan_is_not_accepted_on_matching_partial_rowcounts():
    p=expense_decision()
    assert w.check_effect_counts(replace(p,steps=p.steps[:1]),(("insert_expense_link",1),))=="outer_rollback_required"
    assert w.check_effect_counts(replace(p,steps=()),())=="outer_rollback_required"
    assert w.check_effect_counts(replace(p,result="no_attribution_writes"),
                                 (("insert_expense_link",1),("insert_link_audit",1)))=="outer_rollback_required"
