"""Synthetic closed SQLAlchemy transaction harness, no real DB or I/O.

This verifies adapter sequencing and uncertainty handling. PostgreSQL constraint,
role and trigger enforcement still requires independent disposable actual proof.
"""
import asyncio
from copy import deepcopy
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import pytest
from sqlalchemy.dialects.postgresql import dialect

from app.services.blueprint import venture_creation_repository as r
from app.services.blueprint import venture_creation_service as s

OWNER = UUID("10000000-0000-4000-8000-000000000001")
OTHER = UUID("10000000-0000-4000-8000-000000000002")
OLD = UUID("10000000-0000-4000-8000-000000000003")
NOW = datetime(2032, 1, 2, 3, 0, tzinfo=UTC)
KEY = b"k" * 32


def checkpoint():
    cp = s.CreationCheckpoint(uuid4(), tuple((k, "a"*64) for k in sorted(s._CREATION_CHECKS)))
    return cp, cp.digest()


class Result:
    def __init__(self, rows=(), scalar=True):
        self.rows, self.scalar = rows, scalar
    def all(self): return self.rows
    def scalar_one(self): return self.scalar


class State:
    def __init__(self):
        self.now = NOW
        self.identities = {(OWNER, OLD)}
        self.receipts = {}
        self.calls = []
        self.inserts = 0
        self.commit_lost = False
        self.rollback_lost = False
        self.insert_failure = False
        self.role_ok = True
        self.definer_safe = True
        self.duplicate_receipt = False
        self.corrupt_identity = False
    def snapshot(self):
        return deepcopy((self.identities, self.receipts))
    def restore(self, snapshot):
        self.identities, self.receipts = snapshot


class Tx:
    def __init__(self, session):
        self.session = session
        self.snapshot = session.state.snapshot()
        self.active = True
    def __await__(self):
        async def result(): return self
        return result().__await__()
    async def __aenter__(self): return self
    async def __aexit__(self, exc, *_):
        if exc is not None: await self.rollback()
        else: await self.commit()
    async def commit(self):
        self.active = False
        st = self.session.state
        st.calls.append(("commit", self.session.role, self.session.read_only))
        if st.commit_lost and self.session.inserted:
            st.commit_lost = False
            raise RuntimeError("synthetic lost commit acknowledgment")
    async def rollback(self):
        st = self.session.state
        st.calls.append(("rollback", self.session.role, self.session.read_only))
        if st.rollback_lost and self.session.inserted:
            st.rollback_lost = False
            raise RuntimeError("synthetic unconfirmed rollback")
        if self.active:
            st.restore(self.snapshot)
            self.active = False


class Session:
    def __init__(self, state, role):
        self.state, self.expected_role = state, role
        self.role = None
        self.read_only = None
        self.owner = self.command = self.venture = None
        self.inserted = False
    async def __aenter__(self): return self
    async def __aexit__(self,*_): return False
    def begin(self): return Tx(self)
    async def execute(self, stmt, params=None, execution_options=None):
        compiled = stmt.compile(dialect=dialect())
        sql = str(compiled)
        params = params or compiled.params
        st = self.state
        st.calls.append(("sql", sql, dict(params)))
        if sql.startswith("SET TRANSACTION"):
            self.read_only = "READ ONLY" in sql
            return Result()
        if sql.startswith("SET LOCAL ROLE "):
            self.role = sql.split()[-1]
            assert self.role == self.expected_role
            return Result()
        if sql.startswith("SET LOCAL"): return Result()
        if "set_config('app.current_founder_id'" in sql:
            self.owner = UUID(params["owner"])
            self.venture = UUID(params["venture"]) if params["venture"] else None
            return Result()
        if "set_config('app.current_creation_id'" in sql:
            self.command = UUID(params["creation"]) if params["creation"] else None
            return Result()
        if "current_user::text" in sql:
            assert r.boundary.RUNTIME_NO_DEFINER_EXECUTE in sql
            return Result(scalar=st.role_ok and st.definer_safe and self.role == self.expected_role)
        if "current_setting('app.current_creation_id'" in sql:
            assert params["creation"] == (str(self.command) if self.command else "")
            assert params["read_only"] == ("on" if self.read_only else "off")
            return Result()
        if "pg_advisory_xact_lock" in sql:
            assert not self.read_only and self.role == r.CREATOR
            assert params["lock_key"] == r._command_key(self.owner, self.command)
            return Result(rows=((None,),))
        if "clock_timestamp()" in sql:
            return Result(rows=((st.now,),))
        if sql.startswith("INSERT"):
            assert "INSERT INTO public.venture_creation_receipts" in sql
            assert not self.read_only and self.role == r.CREATOR
            assert params["founder_id"] == self.owner and params["creation_id"] == self.command
            assert params["venture_id"] == self.venture and "created_at" not in params
            st.inserts += 1
            self.inserted = True
            assert (self.owner, self.command) not in st.receipts
            assert (self.owner, self.venture) not in st.identities
            row = (self.owner, self.command, self.venture, params["label"], st.now, params["binding"])
            # Synthetic receipt-first invoker pairing, NOT a database proof.
            st.receipts[(self.owner, self.command)] = row
            st.identities.add((self.owner, self.venture))
            if st.insert_failure: raise RuntimeError("synthetic insert failure")
            return Result(rows=(row,))
        if "LEFT OUTER JOIN" in sql:
            assert self.role == r.READER and self.read_only
            rows = []
            for owner, venture in sorted(st.identities, key=lambda x:x[1].int):
                if owner != self.owner: continue
                receipt = next((row for row in st.receipts.values() if row[0] == owner and row[2] == venture),None)
                rows.append((owner,venture,venture,receipt[3],receipt[4]) if receipt else (owner,venture,None,None,None))
            return Result(rows=tuple(rows[:s.MAX_CATALOGUE+1]))
        if "FROM public.venture_creation_receipts" in sql:
            assert self.role == r.CREATOR and self.command is not None
            row = st.receipts.get((self.owner,self.command))
            return Result(rows=() if row is None else (row,row) if st.duplicate_receipt else (row,))
        if "FROM venture_identities" in sql or "FROM public.venture_identities" in sql:
            rows=((self.owner,self.venture),) if (self.owner,self.venture) in st.identities and not st.corrupt_identity else ()
            return Result(rows=rows)
        raise AssertionError("Unexpected closed SQLAlchemy statement")


def make(state, *, enabled=True, key=KEY, bad=False):
    cp, pin = checkpoint()
    return r.SQLAlchemyVentureCreationRepository(lambda:Session(state,r.CREATOR),
        lambda:Session(state,r.READER), checkpoint=cp, approved_pin="bad" if bad else pin,
        signer=key, enabled=enabled)


@pytest.mark.parametrize("label",["ఇంటి కుట్టు పని","घर की सिलाई","Sewing పని","Cafe\u0301","Apna kaam"])
def test_label_preserves_literal(label):
    assert s.valid_label(label)
    p=s.new_preview(OWNER,label,NOW,KEY)
    assert p and p.label == label and s.preview_authorizes_new(OWNER,p,NOW,KEY)


@pytest.mark.parametrize("label",["", " ", " name", "name ", "name\u0000", "name\nother", "http://fake.invalid",
    "mail@example.invalid", "Name 123456", "కABCDE१२३४Zక", "ＡＢＣＤＥ１２３４Ｚ shop", "ABCD0XYZABC store",
    "name\u202e", "\ud800", "A"*81])
def test_label_rejects_invalid_without_silent_change(label):
    assert not s.valid_label(label)
    assert s.new_preview(OWNER,label,NOW,KEY) is None


def test_preview_exact_owner_venture_wording_expiry():
    from dataclasses import replace
    p=s.new_preview(OWNER,"సిలాయి పని",NOW,KEY)
    assert p.creation_id != p.venture_id and p.expires_at == NOW+s.PREVIEW_LIFETIME
    assert s.preview_authorizes_new(OWNER,p,NOW,KEY)
    assert not s.preview_authorizes_new(OTHER,p,NOW,KEY)
    assert not s.preview_authorizes_new(OWNER,replace(p,label="Other"),NOW,KEY)
    assert not s.preview_authorizes_new(OWNER,replace(p,venture_id=uuid4()),NOW,KEY)
    assert not s.preview_authorizes_new(OWNER,p,p.expires_at,KEY)
    assert not s.preview_authorizes_new(OWNER,p,NOW,b"z"*32)
    assert s.review_binding(p.review_key) != p.review_key


def test_disabled_and_unconfirmed_never_open_session():
    async def work():
        state=State()
        for repo in (make(state,enabled=False),make(state,bad=True)):
            assert await repo.preview(owner=OWNER,label="Name") is None
            assert (await repo.catalogue(owner=OWNER)).status == "held"
        repo=make(state)
        p=s.new_preview(OWNER,"Name",NOW,KEY)
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=False)).status == "held"
        assert not state.calls and state.inserts == 0
    asyncio.run(work())


def test_exact_commit_replay_status_and_named_legacy_catalogue():
    async def work():
        state=State(); repo=make(state)
        p=await repo.preview(owner=OWNER,label="घर की सिलाई")
        assert p and state.inserts == 0
        confirmed=await repo.confirm(owner=OWNER,preview=p,confirmed=True)
        assert confirmed.status=="recorded" and confirmed.receipt.label==p.label and confirmed.receipt.created_at==NOW
        assert state.inserts==1 and (OWNER,p.venture_id) in state.identities
        state.now=p.expires_at+timedelta(minutes=1)
        # Read-only exact status after expiry, no new writes even when signer changes.
        rotated=make(state,key=b"z"*32)
        observed=await rotated.status(owner=OWNER,creation_id=p.creation_id,venture_id=p.venture_id,review_key=p.review_key)
        assert observed.status=="observed" and observed.receipt==confirmed.receipt
        replay=await rotated.confirm(owner=OWNER,preview=p,confirmed=True)
        assert replay.status=="already_recorded" and replay.receipt==confirmed.receipt and state.inserts==1
        wrong=await rotated.status(owner=OTHER,creation_id=p.creation_id,venture_id=p.venture_id,review_key=p.review_key)
        assert wrong.status=="held"
        named=await repo.catalogue(owner=OWNER)
        assert named.status=="ready"
        assert {e.venture_id:(e.label,e.created_at) for e in named.entries}=={OLD:(None,None),p.venture_id:(p.label,NOW)}
        other=await repo.catalogue(owner=OTHER)
        assert other.status=="ready" and other.entries==()
        assert state.inserts==1
        assert not any(c[0]=="sql" and c[1].startswith("INSERT INTO venture_identities") for c in state.calls)
    asyncio.run(work())


def test_expired_new_and_changed_existing_held():
    async def work():
        from dataclasses import replace
        st=State();repo=make(st)
        p=await repo.preview(owner=OWNER,label="Name")
        st.now=p.expires_at
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)).status=="held" and st.inserts==0
        q=await repo.preview(owner=OWNER,label="Name")
        assert (await repo.confirm(owner=OWNER,preview=q,confirmed=True)).status=="recorded"
        assert (await repo.confirm(owner=OWNER,preview=replace(q,label="Different"),confirmed=True)).status=="held"
        assert (await repo.confirm(owner=OWNER,preview=replace(q,venture_id=uuid4()),confirmed=True)).status=="held"
        assert st.inserts==1
    asyncio.run(work())


def test_lost_commit_ack_exact_recovery_no_new_id():
    async def work():
        st=State();repo=make(st)
        p=await repo.preview(owner=OWNER,label="Paper venture")
        st.commit_lost=True
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)).status=="unknown_completion"
        assert st.inserts==1
        found=await repo.status(owner=OWNER,creation_id=p.creation_id,venture_id=p.venture_id,review_key=p.review_key)
        assert found.status=="observed" and found.receipt.venture_id==p.venture_id
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)).status=="already_recorded"
        assert st.inserts==1
    asyncio.run(work())


def test_known_rollback_and_role_hold():
    async def work():
        st=State();repo=make(st)
        p=await repo.preview(owner=OWNER,label="Paper venture")
        st.insert_failure=True
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)).status=="held"
        assert (OWNER,p.venture_id) not in st.identities and not st.receipts
        st.insert_failure=False
        st.role_ok=False
        assert await repo.preview(owner=OWNER,label="Name") is None
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)).status=="held"
        assert st.inserts==1
    asyncio.run(work())


def test_existing_opaque_identity_cannot_be_named_by_creation_even_with_valid_preview(monkeypatch):
    async def work():
        st=State();repo=make(st); command=uuid4()
        values=iter([command,OLD])
        monkeypatch.setattr(s,"uuid4",lambda:next(values))
        p=await repo.preview(owner=OWNER,label="Do not attach")
        assert p and p.venture_id==OLD
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)).status=="held"
        assert st.inserts==0 and st.receipts=={} and st.identities=={(OWNER,OLD)}
    asyncio.run(work())


def test_ambiguous_or_broken_readback_holds():
    async def work():
        st=State();repo=make(st)
        p=await repo.preview(owner=OWNER,label="Name")
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)).status=="recorded"
        st.duplicate_receipt=True
        assert (await repo.status(owner=OWNER,creation_id=p.creation_id,venture_id=p.venture_id,review_key=p.review_key)).status=="held"
        st.duplicate_receipt=False;st.corrupt_identity=True
        assert (await repo.status(owner=OWNER,creation_id=p.creation_id,venture_id=p.venture_id,review_key=p.review_key)).status=="held"
        assert st.inserts==1
    asyncio.run(work())


def test_actual_role_metadata_guard_holds_creator_and_reader_before_storage():
    async def work():
        st=State();repo=make(st)
        p=await repo.preview(owner=OWNER,label="Paper venture")
        assert p is not None
        st.definer_safe=False
        assert await repo.preview(owner=OWNER,label="Paper venture") is None
        assert (await repo.catalogue(owner=OWNER)) == s.CATALOGUE_HELD
        assert (await repo.confirm(owner=OWNER,preview=p,confirmed=True)) == s.HELD
        assert (await repo.status(owner=OWNER,creation_id=p.creation_id,venture_id=p.venture_id,review_key=p.review_key)) == s.HELD
        assert st.inserts==0 and st.receipts=={}
    asyncio.run(work())


def test_creation_cannot_fall_back_to_unhardened_role_predicate(monkeypatch):
    async def work():
        st=State();repo=make(st)
        guard=r.boundary.RUNTIME_NO_DEFINER_EXECUTE
        assert guard in r.selection._ROLES
        monkeypatch.setattr(r.selection,"_ROLES",r.selection._ROLES.replace(guard,""))
        assert await repo.preview(owner=OWNER,label="Paper venture") is None
        assert (await repo.catalogue(owner=OWNER)) == s.CATALOGUE_HELD
        assert st.inserts==0
    asyncio.run(work())
