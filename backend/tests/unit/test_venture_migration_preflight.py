"""Synthetic externally pinned catalog observations. No catalog query, engine, role or source records."""
import json
from copy import deepcopy
from hashlib import sha256
from uuid import UUID

import pytest

from app.services.blueprint import venture_migration_preflight as m
from app.services.blueprint import venture_storage_preview as store

TARGET=UUID(int=901);DP=sha256(b"fictional independently checked owner/reversal diagnostic").hexdigest()
h=lambda b:sha256(b).hexdigest()
def wire(obj): return json.dumps(obj,sort_keys=True,separators=(",",":"),ensure_ascii=True).encode()


def fixture():
    phases=[]
    for i,phase in enumerate(("before_index","after_separate_index","after_additive_tables")):
        first=h(wire(phases[0])) if phases else None; last=h(wire(phases[-1])) if phases else None
        basis=store.ddl_intent()
        digests=[h(basis.prerequisite.encode()),h(wire(list(basis.proposed_tables))),h(wire(list(basis.read_policies)))]
        index={"capture":"confirmed_absent","objects":[],"completed_index_phase":None} if i==0 else {
           "capture":"inspected_after_separate_concurrent_index","completed_index_phase":{
               "intent_sha256":digests[0],"before_observation_sha256":first},
           "objects":[{"schema":"public","name":"uq_tx_attribution_founder_id_id","on":["public","transactions"],
               "object_kind":"index","key_opclasses":["pg_catalog.uuid_ops"]*2,"sort":["asc","asc"],
               "keys":["founder_id","id"],"method":"btree","immediate":True,"unique":True,"valid":True,
               "ready":True,"live":True,"predicate":None,"expressions":[],"include":[]}]}
        phases.append({"format":"venture-migration-observation-v1","target":str(TARGET),"phase":phase,"namespace":"public",
            "alembic_head":"0003_archetypes_and_udhaar","seen_at":f"2032-02-01T0{i}:00:00Z","previous_sha256":last,
            "ddl_sha256":digests,"resolution_conflicts":[],"base":m._base(),"index_phase":index,
            "sidecar_tables":m._tables(basis) if i==2 else [],
            "duplicate_check":{"scope":"owner_and_nonnull_reverses_txn_id","diagnostic_sha256":DP,
                               "duplicates":"none_observed","target":str(TARGET)}})
    return phases


def inspect(items,**kw):
    raw=tuple(wire(o) for o in items)
    return m.inspect_phases(raw,**({"target":TARGET,"approved_pins":tuple(map(h,raw)),"duplicate_check_pin":DP}|kw))


def test_separate_stages_report_only_shapes_and_never_publish_or_grant():
    data=fixture()
    for length,phase in enumerate(("base_observed","index_observed","schema_observed"),1):
        result=inspect(data[:length])
        assert result.phase==phase and result.checked_observations==length
        assert result.last_checked_sha256==h(wire(data[length-1]))
        assert result.ddl_sha256==tuple(data[0]["ddl_sha256"])
        assert set(vars_from(result))=={"phase","reason","checked_observations","ddl_sha256","last_checked_sha256"}
        assert str(TARGET) not in repr(result)
    assert inspect(data).reason=="shape_only_no_writer_or_reversal_authority"


def vars_from(value): return {k:getattr(value,k) for k in value.__dataclass_fields__}


def test_actual_emitted_contract_single_source_for_tables_constraint_order_and_query_policy():
    b=store.ddl_intent();spec=m._tables(b)
    assert [o["name"] for o in spec]==["venture_identities","venture_selection_history","venture_expense_links"]
    assert all(t["namespace"]=="public" and t["kind"]=="ordinary_table" for t in spec)
    assert [p["name"] for t in spec for p in t["policies"]]==[o["name"]+"_selected_read" for o in spec]
    for i,t in enumerate(spec):
        assert t["rls_enabled"] and t["rls_forced"] and len(t["policies"])==1
        assert t["policies"][0]["normalized_using"] in b.read_policies[3*i+2]
        assert any(c["name"]==t["name"]+"_pkey" for c in t["constraints"])
    fks={c["name"]:c for c in spec[-1]["constraints"] if c["type"]=="foreign"}
    assert fks["fk_attribution_owner_tx"]["local"]==["founder_id","transaction_id"]
    assert fks["fk_attribution_owner_tx"]["target"]==["public","transactions"]
    assert fks["fk_attribution_owner_tx"]["remote"]==["founder_id","id"]
    assert fks["fk_attribution_explicit_selection"]["remote"]==["founder_id","venture_id","selection_id","selection_version"]
    assert set(m._base()["projected_columns"])=={"founders","transactions","audit_events"}


@pytest.mark.parametrize("kind",["missing","wrong","short","extra","wrong target","skip index","only final","reordered",
                                  "wrong previous","wrong time","no real date","float","wrong head","scope","unknown field","shadow"])
def test_missing_independent_pins_or_discontinuous_observations_hold(kind):
    d=fixture();kw={}
    if kind=="missing": kw["approved_pins"]=()
    elif kind=="wrong": kw["approved_pins"]=("0"*64,)*3
    elif kind=="short": kw["approved_pins"]=("0",)*3
    elif kind=="extra": d.append(d[-1])
    elif kind=="wrong target": kw["target"]=UUID(int=999)
    elif kind=="skip index":d.pop(1)
    elif kind=="only final":d=d[-1:]
    elif kind=="reordered":d=[d[0],d[2],d[1]]
    elif kind=="wrong previous":d[2]["previous_sha256"]="0"*64
    elif kind=="wrong time":d[2]["seen_at"]=d[1]["seen_at"]
    elif kind=="no real date":d[2]["seen_at"]="2032-02-30T03:00:00Z"
    elif kind=="float":d[2]["shadow"]=1.5
    elif kind=="wrong head":d[2]["alembic_head"]="other"
    elif kind=="scope":d[2]["namespace"]="temp"
    elif kind=="unknown field":d[2]["permit_write"]=True
    elif kind=="shadow":d[2]["resolution_conflicts"]=[["temp","transactions"]]
    assert inspect(d,**kw).phase=="hold"


@pytest.mark.parametrize("fault",["short column","wrong type","nullable owner","wrong namespace",
     "no original PK","op order","deferred","invalid original","extra original projection"])
def test_existing_0003_pk_and_owner_operation_resolved_before_any_index_phase(fault):
    d=fixture()[:1];base=d[0]["base"];tx=base["projected_columns"]["transactions"]
    if fault=="short column":tx.pop()
    elif fault=="wrong type":tx[2][1]="VARCHAR(64)"
    elif fault=="nullable owner":tx[1][2]=True
    elif fault=="wrong namespace":base["base_tables"][2][0]="temp"
    elif fault=="no original PK":base["transaction_primary"]["type"]="index"
    elif fault=="op order":base["transaction_operation_key"]["backing"]["keys"].reverse()
    elif fault=="deferred":base["transaction_operation_key"]["deferred"]=True
    elif fault=="invalid original":base["transaction_primary"]["backing"]["valid"]=False
    elif fault=="extra original projection":base["scope_confirmation"]=True
    assert inspect(d).reason=="existing_contract_mismatch"


@pytest.mark.parametrize("fault",["prior object exists","same name only","partial","invalid","unready","dead","wrong key order",
    "wrong opclass","expression","included","wrong namespace","same named view","wrong owner table","deferrable",
    "not unique","duplicate objects","extra phase fact","false-via-1","no concurrent-phase receipt","receipt points elsewhere"])
def test_index_phase_requires_exact_nonpartial_valid_and_ready_contract(fault):
    d=fixture()[:2]
    if fault=="prior object exists":
        d=d[:1];d[0]["index_phase"]["objects"]=[{"name":"uq_tx_attribution_founder_id_id"}]
    else:
        idx=d[1]["index_phase"]["objects"][0]
        if fault=="same name only":d[1]["index_phase"]["objects"]=[{"name":idx["name"]}]
        elif fault=="partial":idx["predicate"]="founder_id IS NOT NULL"
        elif fault=="invalid":idx["valid"]=False
        elif fault=="unready":idx["ready"]=False
        elif fault=="dead":idx["live"]=False
        elif fault=="wrong key order":idx["keys"].reverse()
        elif fault=="wrong opclass":idx["key_opclasses"][0]="other.uuid_ops"
        elif fault=="expression":idx["expressions"]=["id::text"]
        elif fault=="included":idx["include"]=["operation_id"]
        elif fault=="wrong namespace":idx["schema"]="shadow"
        elif fault=="same named view":idx["object_kind"]="view"
        elif fault=="wrong owner table":idx["on"]=["public","audit_events"]
        elif fault=="deferrable":idx["immediate"]=False
        elif fault=="not unique":idx["unique"]=False
        elif fault=="duplicate objects":d[1]["index_phase"]["objects"].append(deepcopy(idx))
        elif fault=="extra phase fact":idx["other_gate"]="approved"
        elif fault=="false-via-1":idx["valid"]=1
        elif fault=="no concurrent-phase receipt":d[1]["index_phase"]["completed_index_phase"]=None
        elif fault=="receipt points elsewhere":d[1]["index_phase"]["completed_index_phase"]["before_observation_sha256"]="a"*64
    assert inspect(d).reason=="index_absent_or_incompatible_manual_review"


@pytest.mark.parametrize("fault",["early sidecars","missing table","extra table","wrong columns","added column default","wrong PK order",
    "unvalidated FK","wrong owner target","remote order","wrong schema FK","different delete behavior",
    "weaken check","extra constraint","selection unique not ready","missing FORCE","RLS disabled","permissive sibling",
    "all-command policy","owner-only","role drift","write check","omitted policy inventory"])
def test_stage_c_shape_or_access_policy_drift_never_proceeds(fault):
    d=fixture();t=d[2]["sidecar_tables"];links=t[2];cons=links["constraints"]
    fk=next(c for c in cons if c["name"]=="fk_attribution_owner_tx")
    pk=next(c for c in cons if c["type"]=="primary");pol=links["policies"][0]
    if fault=="early sidecars":d[1]["sidecar_tables"]=t;d=d[:2]
    elif fault=="missing table":t.pop()
    elif fault=="extra table":t.append(deepcopy(links))
    elif fault=="wrong columns":links["columns"][1]["name"]="venture_label"
    elif fault=="added column default":links["columns"][1]["default"]="current_user"
    elif fault=="wrong PK order":pk["backing"]["keys"].reverse()
    elif fault=="unvalidated FK":fk["validated"]=False
    elif fault=="wrong owner target":fk["local"]=["transaction_id"]
    elif fault=="remote order":fk["remote"].reverse()
    elif fault=="wrong schema FK":fk["target"][0]="shadow"
    elif fault=="different delete behavior":fk["on_delete"]="cascade"
    elif fault=="weaken check":next(c for c in cons if c["type"]=="check")["normalized_expression"]="true"
    elif fault=="extra constraint":cons.append(deepcopy(pk))
    elif fault=="selection unique not ready":next(c for c in t[1]["constraints"] if c["type"]=="unique")["backing"]["ready"]=False
    elif fault=="missing FORCE":links["rls_forced"]=False
    elif fault=="RLS disabled":links["rls_enabled"]=False
    elif fault=="permissive sibling":links["policies"].append(dict(pol,name="other",normalized_using="true"))
    elif fault=="all-command policy":pol["command"]="all"
    elif fault=="owner-only":pol["normalized_using"]=pol["normalized_using"].split(" AND ")[0]
    elif fault=="role drift":pol["roles"]=["unchecked_role"]
    elif fault=="write check":pol["with_check"]="true"
    elif fault=="omitted policy inventory":links.pop("policies")
    assert inspect(d).reason=="sidecar_shape_constraints_or_policies_mismatch"


@pytest.mark.parametrize("fault",["not pinned","unknown","duplicate seen","other owner scope","mismatched diagnostic"])
def test_reversal_diagnostic_is_separate_and_never_becomes_a_writer_or_uniqueness_guarantee(fault):
    d=fixture()[:1];x=d[0]["duplicate_check"];kw={}
    if fault=="not pinned":kw["duplicate_check_pin"]=None
    elif fault=="unknown":x["duplicates"]="unknown"
    elif fault=="duplicate seen":x["duplicates"]="duplicates_found"
    elif fault=="other owner scope":x["scope"]="sample_only"
    elif fault=="mismatched diagnostic":x["diagnostic_sha256"]="f"*64
    v=inspect(d,**kw)
    assert v.phase=="hold" and v.reason=="separate_reversal_diagnostic_missing_or_inconclusive"


@pytest.mark.parametrize("raw",[b'{"format":"v","format":"shadow"}',b'\xff',b'[]',
                               b'{"v":NaN}',b'x'*196609,b'['*1100+b']'*1100], ids=['repeated-key','encoding','wrong-root','nonfinite','size-bound','nesting-bound'])
def test_invalid_or_oversize_observation_contains_no_raw_information_in_verdict(raw):
    out=m.inspect_phases((raw,),approved_pins=(h(raw),),target=TARGET,duplicate_check_pin=DP)
    assert out.phase=="hold" and out.checked_observations==0 and out.last_checked_sha256 is None
