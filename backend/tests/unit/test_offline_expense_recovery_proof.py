"""Synthetic registered ASGI offline expense proof, exact equality and no real DB."""
import copy
import json
from collections import namedtuple
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1 import sync
from app.core.config import Settings
from app.core.ledger import owner_ledger_lock_key
from app.core.security import create_access_token
from app.models.audit import AuditEvent
from app.models.finance import Transaction
from app.services.compiler import offline_recovery_proof as proof
from app.services.compiler.binding import BoundPreviewPayload, compute_preview_hash

OWNER=UUID("00000000-0000-4000-8000-000000000001")
NONCE="00000000-0000-4000-8000-000000000002"
OP="ose1_00000000-0000-4000-8000-000000000003"
FOREIGN=UUID("00000000-0000-4000-8000-000000000004")
DAY="2026-12-23T12:34:56.123Z"
GOLD="06e3ee14c2ad4e6127ff1266d078a8b5bfdf78d6db79f1ff92e6a23273444b21"
ACTION="review_action_synthetic_01"
BATCH="/v1/sync/batch"
STATUS="/v1/sync/operations/status-proof"


def signed(item,owner=OWNER,*,renew_preview=True):
    p=item["payload"]
    digest=proof.proof_digest(owner=owner,nonce=item["recovery"]["nonce"],operation_id=item["operation_id"],
        action_id=p["action_id"],revision=item["expected_record_version"],amount=p["amount_inr"],
        created_at=item["client_created_at"],items=[x["item"] for x in p.get("items",[])],
        item_label=p.get("item"),counterparty=p.get("counterparty_label"))
    item["recovery"]["expected_proof"]=digest
    if renew_preview:
        item["preview_hash"]=compute_preview_hash(BoundPreviewPayload(
            founder_id=owner,action_id=p["action_id"],action_type="expense",expected_record_version=item["expected_record_version"],
            amount_inr=Decimal(str(p["amount_inr"])),items=p.get("items",[]),
            expires_at=datetime.fromisoformat(item["expires_at"])))
    return item


def sample(owner=OWNER):
    return signed(dict(operation_id=OP,action_type="expense",expected_record_version=7,preview_hash="x"*64,
        expires_at=(datetime.now(UTC)+timedelta(minutes=5)).isoformat(),
        payload=dict(amount_inr="48.35",action_id=ACTION,items=[{"item":"పిండి"},{"item":"आटा"}],
                     item="Paper sample",counterparty_label=None),
        client_created_at=DAY,recovery=dict(scheme="offline-expense-v1",nonce=NONCE,expected_proof="0"*64)),owner)


def status_body(item=None):
    return dict(operation_id=(item or sample())["operation_id"],scheme=proof.SCHEME,
                expected_proof=(item or sample())["recovery"]["expected_proof"])


class Result:
    def __init__(self,rows):self.rows=rows
    def scalar_one_or_none(self):
        assert len(self.rows)<=1
        return self.rows[0] if self.rows else None
    def scalars(self):return iter(self.rows)
    def all(self):return self.rows


class Repo:
    def __init__(self):
        self.txns=[];self.events=[];self.pending=[];self.queries=[];self.units=[];self.fail_marker=False

    @asynccontextmanager
    async def transaction(self,owner):
        self.owner=owner;self.units.append(owner)
        snapshot=(self.txns[:],self.events[:])
        try:
            yield self
            assert not self.pending
        except BaseException:
            self.txns,self.events=snapshot
            self.pending=[]
            raise

    async def begin_nested(self):
        old_t,old_a=self.txns[:],self.events[:]
        async def rollback():
            self.txns[:]=old_t;self.events[:]=old_a;self.pending.clear()
        return SimpleNamespace(rollback=rollback)

    def add(self,row):self.pending.append(row)

    async def flush(self):
        for row in self.pending:
            row.id=row.id or uuid4()
            if isinstance(row,Transaction):
                assert row.founder_id==self.owner
                assert not any((x.founder_id,x.operation_id)==(row.founder_id,row.operation_id) for x in self.txns)
                self.txns.append(row)
            elif isinstance(row,AuditEvent):
                if self.fail_marker and row.event_type==proof.EVENT:
                    raise RuntimeError("synthetic marker failure")
                self.events.append(row)
            else:pytest.fail("Unexpected mutation.")
        self.pending.clear()

    async def execute(self, statement, parameters=None):
        from types import SimpleNamespace
        if str(statement) == "SHOW transaction_isolation":
            assert parameters is None
            return SimpleNamespace(scalar_one=lambda: "read committed")
        if str(statement) == "SELECT pg_advisory_xact_lock(CAST(:lock_key AS bigint))":
            assert parameters == {"lock_key": owner_ledger_lock_key(self.owner)}
            return SimpleNamespace()
        assert statement._for_update_arg is None
        self.queries.append(statement)
        ds=statement.column_descriptions
        entity=ds[0]["entity"]
        criteria={}
        for c in statement._where_criteria:
            criteria[c.left.key]=c.right.value
        assert criteria["founder_id"]==self.owner
        def matches(r):
            return all(getattr(r,k) in v if isinstance(v,(list,tuple)) else getattr(r,k)==v for k,v in criteria.items())
        rows=[r for r in (self.events if entity is AuditEvent else self.txns) if matches(r)]
        if statement._limit_clause is not None:rows=rows[:statement._limit_clause.value]
        if len(ds)==1 and ds[0]["expr"] is entity:return Result(rows)
        names=[d["name"] for d in ds]
        if len(names)==1:return Result([getattr(x,names[0]) for x in rows])
        Row=namedtuple("Row",names)
        return Result([Row(*(getattr(x,k) for k in names)) for x in rows])


@pytest.fixture
def fake(monkeypatch):
    repo=Repo();switch=SimpleNamespace(enabled=True)
    app=FastAPI();app.include_router(sync.router,prefix="/v1")
    monkeypatch.setattr(sync,"founder_rls_transaction",repo.transaction)
    monkeypatch.setattr(sync,"require_feature",lambda f: None)
    monkeypatch.setattr(sync,"get_settings",lambda:Settings(_env_file=None,offline_expense_recovery_enabled=switch.enabled))
    return app,repo,switch


async def send(app,path,body=None,*,raw=None,owner=OWNER):
    headers={"content-type":"application/json"}
    if owner is not None:headers["Authorization"]="Bearer "+create_access_token(owner)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app,raise_app_exceptions=False),base_url="http://app.invalid") as c:
        return await c.post(path,headers=headers,**({"content":raw} if raw is not None else {"json":body}))


async def commit(app,item=None,*,owner=OWNER,atomic=False,items=None):
    return await send(app,BATCH,dict(operations=items or [item or sample(owner)],atomic_batch=atomic),owner=owner)


def tag(res):
    assert res.status_code==200,res.text
    return res.json()["results"][0]["status"]


def test_golden_vector_exact_node_compatible_no_normalization():
    assert sample()["recovery"]["expected_proof"]==GOLD
    assert sample()["payload"]["items"]==[{"item":"పిండి"},{"item":"आटा"}]


@pytest.mark.asyncio
async def test_new_commit_same_tx_dual_markers_exact_retry_and_read_after_expiry(fake):
    app,r,_=fake;item=sample()
    assert tag(await commit(app,item))=="committed" and len(r.txns)==1 and len(r.events)==2
    old,new=r.events
    assert old.event_type==proof.OLD_EVENT and new.event_type==proof.EVENT
    assert set(new.payload_json)=={"scheme","digest","replay_digest","receipt_digest"}
    assert new.payload_json["digest"]==GOLD and new.payload_json["replay_digest"]==old.payload_json["request_digest"]
    assert all(x.entity_id==str(r.txns[0].id) and x.founder_id==OWNER and x.operation_id==OP for x in r.events)
    assert r.txns[0].amount==Decimal("48.35") and r.txns[0].note==proof.NOTE
    assert "Paper sample" not in json.dumps(new.payload_json) and NONCE not in json.dumps(new.payload_json)
    result=await send(app,STATUS,status_body(item))
    expected=dict(operation_id=OP,transaction_id=str(r.txns[0].id),status="committed",reversal_txn_id=None)
    assert result.status_code==200 and result.json()==expected
    item["expires_at"]=(datetime.now(UTC)-timedelta(minutes=1)).isoformat()
    assert tag(await commit(app,item))=="deduplicated" and len(r.txns)==1 and len(r.events)==2
    assert (await send(app,STATUS,status_body(item))).json()==expected


@pytest.mark.asyncio
async def test_disabled_auth_wrong_proof_and_expired_new_no_write(fake):
    app,r,s=fake;s.enabled=False
    assert Settings(_env_file=None).offline_expense_recovery_enabled is False
    assert tag(await commit(app))=="rejected"
    assert (await send(app,STATUS,status_body())).status_code==404 and not r.units
    s.enabled=True
    assert (await commit(app,owner=None,item=sample())).status_code==401
    assert (await send(app,STATUS,status_body(),owner=None)).status_code==401
    bad=sample();bad["recovery"]["expected_proof"]="a"*64
    assert tag(await commit(app,bad))=="rejected" and not r.units
    stale=sample();stale["expires_at"]=(datetime.now(UTC)-timedelta(minutes=1)).isoformat();signed(stale)
    assert tag(await commit(app,stale))=="rejected" and not r.txns and not r.events
    mismatch=sample();mismatch["preview_hash"]="b"*64
    assert tag(await commit(app,mismatch))=="rejected" and not r.txns and not r.events


@pytest.mark.asyncio
@pytest.mark.parametrize("field",["amount","items","label","party","action","revision","date","nonce"])
async def test_changed_semantics_with_fresh_proof_conflict_not_new_marker(fake,field):
    app,r,_=fake;i=sample();assert tag(await commit(app,i))=="committed"
    j=copy.deepcopy(i);p=j["payload"]
    if field=="amount":p["amount_inr"]="48.36"
    if field=="items":p["items"].reverse()
    if field=="label":p["item"]="Other item"
    if field=="party":p["counterparty_label"]="Paper counterparty"
    if field=="action":p["action_id"]="review_action_synthetic_02"
    if field=="revision":j["expected_record_version"]=8
    if field=="date":j["client_created_at"]="2026-12-23T12:34:56.124Z"
    if field=="nonce":j["recovery"]["nonce"]=str(uuid4())
    signed(j)
    assert tag(await commit(app,j))=="conflict"
    assert (await send(app,STATUS,status_body(j))).status_code==404
    assert len(r.events)==2 and len(r.txns)==1


@pytest.mark.asyncio
@pytest.mark.parametrize("case",["missing","legacy","online","missing_old","dual_wrong_entity","duplicate_new","duplicate_old",
    "foreign_entity","changed_amount","changed_note","changed_party","linked_order","udhaar","changed_currency","changed_state"])
async def test_status_ambiguous_origin_and_persisted_row_never_match(fake,case):
    app,r,_=fake;i=sample();assert tag(await commit(app,i))=="committed"
    old,new=r.events;txn=r.txns[0]
    if case=="missing":r.events=[]
    if case=="legacy":r.events=[old]
    if case=="online":new.event_type=proof.ONLINE_EVENT
    if case=="missing_old":r.events=[new]
    if case=="dual_wrong_entity":new.entity_type="other"
    if case=="duplicate_new":r.events.append(copy.copy(new))
    if case=="duplicate_old":r.events.append(copy.copy(old))
    if case=="foreign_entity":new.entity_id=str(uuid4())
    if case=="changed_amount":txn.amount=Decimal("48.36")
    if case=="changed_note":txn.note="Unreviewed"
    if case=="changed_party":txn.counterparty_label="Other"
    if case=="linked_order":txn.order_id=uuid4()
    if case=="udhaar":txn.is_udhaar=True
    if case=="changed_currency":txn.currency="USD"
    if case=="changed_state":txn.committed_status="reversed"
    res=await send(app,STATUS,status_body(i))
    assert res.status_code==404 and res.json()=={"detail":"Offline expense status not matched."}
    assert len(r.txns)==1


@pytest.mark.asyncio
async def test_foreign_and_nonreserved_operation_indistinguishable_unknown(fake):
    app,r,_=fake;i=sample();await commit(app,i)
    a=await send(app,STATUS,status_body(i),owner=FOREIGN)
    b=await send(app,STATUS,{**status_body(i),"operation_id":"legacy-test-operation"})
    c=await send(app,STATUS,{**status_body(i),"operation_id":"online-test-operation"})
    d=await send(app,STATUS,{**status_body(i),"expected_proof":"a"*64})
    assert all(z.status_code==404 and z.json()==a.json() for z in (a,b,c,d))


@pytest.mark.asyncio
async def test_valid_exact_reversal_then_duplicate_or_wrong_edge_holds(fake):
    app,r,_=fake;i=sample();await commit(app,i);txn=r.txns[0]
    edge=Transaction(id=uuid4(),founder_id=OWNER,operation_id="synthetic-reversal",txn_type="reversal",
        currency="INR",amount=txn.amount,committed_status="reversed",is_udhaar=False,reverses_txn_id=txn.id)
    r.txns.append(edge)
    response=await send(app,STATUS,status_body(i))
    assert response.status_code==200 and response.json()["status"]=="reversed" and response.json()["reversal_txn_id"]==str(edge.id)
    assert tag(await commit(app,i))=="conflict"
    edge.amount=Decimal("48.36");assert (await send(app,STATUS,status_body(i))).status_code==404
    edge.amount=txn.amount;r.txns.append(Transaction(id=uuid4(),founder_id=OWNER,operation_id="second-edge",
        txn_type="reversal",currency="INR",amount=txn.amount,committed_status="reversed",is_udhaar=False,reverses_txn_id=txn.id))
    assert (await send(app,STATUS,status_body(i))).status_code==404


@pytest.mark.asyncio
@pytest.mark.parametrize("case",["note","date","qty","unit","float","bool","subpaise","extra_item","invalid_id","bad_nonce",
        "no_expiry","epoch_expiry","naive_expiry","no_revision","timestamp_offset","timestamp_subms","timestamp_invalid","missing_proof","legacy_id","mixed_kind",
        "extra_outer","scheme","raw_private","surrogate","unsafe_label"])
async def test_strict_new_wire_non_echo_no_legacy_fallback(fake,case):
    app,r,_=fake;i=sample();p=i["payload"]
    if case in ("note","date","qty","unit"):p[case]="PrivateSyntheticMarker"
    if case=="float":p["amount_inr"]=48.35
    if case=="bool":p["amount_inr"]=True
    if case=="subpaise":p["amount_inr"]="48.351"
    if case=="extra_item":p["items"][0]["quantity"]=1
    if case=="invalid_id":i["operation_id"]="ose1_bad"
    if case=="bad_nonce":i["recovery"]["nonce"]="invalid"
    if case=="no_expiry":del i["expires_at"]
    if case=="epoch_expiry":i["expires_at"]="1900000000"
    if case=="naive_expiry":i["expires_at"]="2032-03-04T12:00:00"
    if case=="no_revision":del i["expected_record_version"]
    if case=="timestamp_offset":i["client_created_at"]="2026-12-23T12:34:56.123+00:00"
    if case=="timestamp_subms":i["client_created_at"]="2026-12-23T12:34:56.1234Z"
    if case=="timestamp_invalid":i["client_created_at"]="2026-02-30T12:34:56.123Z"
    if case=="missing_proof":del i["recovery"]
    if case=="legacy_id":i["operation_id"]="legacy-operation-id"
    if case=="mixed_kind":i["action_type"]="sale"
    if case=="extra_outer":i["quantity"]="PrivateSyntheticMarker"
    if case=="scheme":i["recovery"]["scheme"]="compiler-expense-v1"
    if case=="raw_private":p["item"]="PAN ABCDE1234Z"
    if case=="surrogate":p["item"]="\ud800"
    if case=="unsafe_label":p["item"]=" account number "
    # Escape lone surrogate deliberately in raw JSON; never log input on failure.
    response=await send(app,BATCH,raw=json.dumps(dict(operations=[i])).encode())
    assert response.status_code==422 and "PrivateSyntheticMarker" not in response.text and "ABCDE1234Z" not in response.text
    assert not r.units and not r.events


@pytest.mark.asyncio
@pytest.mark.parametrize("case",["duplicate_id","escaped_key","duplicate_outer","duplicate_nested","reserved_shadow","malformed","oversized","nonfinite"])
async def test_raw_duplicate_or_ambiguous_proof_rejected_before_parse(fake,case):
    app,r,_=fake;i=sample();raw=json.dumps(dict(operations=[i]),ensure_ascii=True,separators=(",",":"))
    if case=="duplicate_id":raw=raw.replace('"operation_id":','"operation_id":"PrivateSyntheticMarker","operation_id":',1)
    if case=="escaped_key":raw=raw.replace('"operation_id":','"operation_\\u0069d":"PrivateSyntheticMarker","operation_id":',1)
    if case=="duplicate_outer":raw=raw[:-1]+',"operations":[]}'
    if case=="duplicate_nested":raw=raw.replace('"item":"Paper sample"','"item":"PrivateSyntheticMarker","item":"Paper sample"')
    if case=="reserved_shadow":raw=raw.replace('"operation_id":"'+OP+'"','"operation_id":"'+OP+'","operation_id":"legacy-operation-id"',1)
    if case=="malformed":raw=raw[:-2]
    if case=="oversized":raw+=" "*(2*1024*1024)
    if case=="nonfinite":raw=raw.replace('"counterparty_label":null','"counterparty_label":NaN')
    result=await send(app,BATCH,raw=raw.encode())
    assert result.status_code==422 and "PrivateSyntheticMarker" not in result.text and not r.units


@pytest.mark.asyncio
async def test_status_duplicate_and_oversize_never_reflect_or_query(fake):
    app,r,_=fake;raw=json.dumps(status_body())
    for body in (raw[:-1]+',"expected_\\u0070roof":"PrivateSyntheticMarker"}',raw[:-1],
                 raw+" "*1100):
        res=await send(app,STATUS,raw=body.encode())
        assert res.status_code==422 and "PrivateSyntheticMarker" not in res.text
    assert not r.units


@pytest.mark.asyncio
async def test_atomic_and_marker_failure_never_success(fake):
    app,r,_=fake;i=sample();bad=sample();bad["operation_id"]="ose1_"+str(uuid4());bad["recovery"]["expected_proof"]="0"*64
    res=await commit(app,atomic=True,items=[i,bad]);assert res.status_code==200
    assert res.json()["batch_rolled_back"] and all(x["status"]=="rejected" for x in res.json()["results"])
    assert not r.txns and not r.events and not r.pending
    r.fail_marker=True;res=await commit(app,i)
    assert res.status_code==500 and not r.txns and not r.events and not r.pending

@pytest.mark.asyncio
async def test_real_asyncpg_uuid_subclass_persisted_offline_receipt_without_rewrite(fake):
    """The locked driver returns a genuine UUID subclass, not a wire string."""
    from asyncpg.pgproto.pgproto import UUID as DriverUUID
    app, r, _ = fake
    i = sample()
    assert tag(await commit(app, i)) == "committed"
    assert len(r.txns) == 1 and len(r.events) == 2
    txn = r.txns[0]
    original_id = txn.id
    original_digest = proof.receipt_digest(OWNER, txn)
    original_markers = copy.deepcopy([x.payload_json for x in r.events])
    # Simulate only actual database driver's representation at readback.
    txn.id = DriverUUID(str(original_id))
    txn.founder_id = DriverUUID(str(OWNER))
    assert isinstance(txn.id, UUID) and type(txn.id) is not UUID
    assert txn.id == original_id
    assert proof.receipt_digest(OWNER, txn) == original_digest
    assert proof.marker(OWNER, txn, i["recovery"]["expected_proof"], original_markers[0]) == original_markers[1]
    assert tag(await commit(app, i)) == "deduplicated"
    expected = dict(operation_id=OP, transaction_id=str(original_id), status="committed", reversal_txn_id=None)
    res = await send(app, STATUS, status_body(i))
    assert res.status_code == 200 and res.json() == expected
    assert len(r.txns) == 1 and len(r.events) == 2
    assert [x.payload_json for x in r.events] == original_markers
    # An arbitrary string cannot substitute for a typed persisted UUID.
    txn.id = str(original_id)
    assert (await send(app, STATUS, status_body(i))).status_code == 404
    txn.id = DriverUUID(str(original_id))
    assert (await send(app, STATUS, status_body(i), owner=FOREIGN)).status_code == 404
    assert (await send(app, STATUS, {**status_body(i), "expected_proof": "a" * 64})).status_code == 404
    edge_id = DriverUUID(str(uuid4()))
    edge = Transaction(id=edge_id, founder_id=DriverUUID(str(OWNER)), operation_id="synthetic-driver-reversal",
        txn_type="reversal", currency="INR", amount=txn.amount, committed_status="reversed",
        is_udhaar=False, reverses_txn_id=DriverUUID(str(original_id)))
    r.txns.append(edge)
    reversed_status = await send(app, STATUS, status_body(i))
    assert reversed_status.status_code == 200
    assert reversed_status.json() == {**expected, "status": "reversed", "reversal_txn_id": str(edge_id)}
    assert tag(await commit(app, i)) == "conflict"
    edge.id = str(edge_id)
    assert (await send(app, STATUS, status_body(i))).status_code == 404
    edge.id = DriverUUID(str(original_id))
    assert (await send(app, STATUS, status_body(i))).status_code == 404
    edge.id = edge_id
    edge.amount += Decimal("0.01")
    assert (await send(app, STATUS, status_body(i))).status_code == 404
    edge.amount = txn.amount
    r.txns.append(copy.copy(edge))
    assert (await send(app, STATUS, status_body(i))).status_code == 404
    assert len(r.events) == 2 and [x.payload_json for x in r.events] == original_markers
