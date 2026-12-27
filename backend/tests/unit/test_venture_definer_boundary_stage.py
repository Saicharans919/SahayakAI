"""Exact fixed routine-boundary source and synthetic catalog tests only.

No real database, routine invocation, credential, grant or role change.
"""
import importlib.util
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace

import pytest
from alembic.script import ScriptDirectory
from sqlalchemy.dialects import postgresql

from app.services.blueprint import reversal_migration_stage as reversal
from app.services.blueprint import venture_definer_boundary as fixed
from app.services.blueprint import venture_definer_boundary_stage as st
from app.services.blueprint import venture_expense_authority_stage as expense
from app.services.blueprint import venture_migration_stage as prior
from app.services.blueprint import venture_selection_authority_stage as sel

BASE=Path(__file__).resolve().parents[2]


class SyntheticCatalog:
    def __init__(self):
        self.hardened=False;self.ddl=[];self.reads=[];self.mutations={}
        self.ctx=SimpleNamespace(as_sql=False,dialect=postgresql.dialect(),
            impl=SimpleNamespace(transactional_ddl=True),get_current_heads=lambda:(st.PREVIOUS,))
        self.phase=["venture_phase=definer_boundary"];self.target=st.REVISION;self.tx=True

    def get_bind(self):return self
    def get_context(self):return self.ctx
    def get_x_argument(self):return self.phase
    def get_revision_argument(self):return self.target
    def in_transaction(self):return self.tx

    def execute(self,stmt):
        sql=str(stmt);self.reads.append(sql)
        if sql in st.statements():
            assert tuple(self.ddl)==st.statements()[:len(self.ddl)]
            self.ddl.append(sql)
            if len(self.ddl)==2:self.hardened=True
            return None
        rows={
            expense._VERSION:[{"version":st.PREVIOUS}],
            sel._ROLES:[dict(name=r,login=False,inherit=False,superuser=False,createdb=False,
                             createrole=False,replication=False,bypass=False,no_memberships=True) for r in st.DELEGATES[:2]],
            sel._EFFECTIVE:[dict(name=r,no_create=True,no_financial_or_identity_root_access=True) for r in st.DELEGATES[:2]],
            sel._GUARD:[dict(function_name=sel.FUNCTION,definer=False,source=sel._FUNCTION_BODY,nargs=0,
                settings=["search_path=pg_catalog, public, pg_temp"],owner_only_execute=True,
                trigger_name=sel.TRIGGER,enabled="O",trigger_type=7,table_name=sel.TABLES[1])],
            st._METADATA:st.expected_metadata(),
            st._ACL:st.expected_acl(hardened=self.hardened),
            st._EFFECTIVE:st.expected_effective(hardened=self.hardened),
            st._EFFECTIVE_WITH_CREATOR:st.expected_effective(hardened=self.hardened,include_creator=True),
        }
        assert sql in rows,"unexpected synthetic statement"
        r=deepcopy(rows[sql]);change=self.mutations.get((self.hardened,sql))
        if change:change(r)
        return SimpleNamespace(mappings=lambda:SimpleNamespace(all=lambda:r))


@pytest.fixture
def catalog(monkeypatch):
    c=SyntheticCatalog();checks=[]
    # Previously reviewed stage 0009 and 0008/7 checks remain separate.
    # The narrow authority stage must preserve their pre/post contracts.
    monkeypatch.setattr(reversal,"_full_visibility",lambda conn:checks.append("visibility"))
    monkeypatch.setattr(reversal,"_catalog",lambda conn,**kw:checks.append(("catalog",kw)))
    monkeypatch.setattr(reversal,"_zero_anomalies",lambda conn:checks.append("anomalies"))
    def existing(conn,after,base_acl=None):
        assert conn is c and after is True
        checks.append(("expense",base_acl))
        return [{"exact_previous_acl":True}]
    monkeypatch.setattr(expense,"_check",existing)
    return c,checks


def test_inactive_exact_parent_and_two_public_revokes_only(catalog):
    c,checks=catalog
    p=BASE/"alembic/staged_ventures/0009a_venture_definer_boundary.py"
    spec=importlib.util.spec_from_file_location("staged_definer_boundary_test",p)
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
    assert m.revision==st.REVISION and m.down_revision==expense.REVISION and len(m.revision)<=32
    assert ScriptDirectory(str(BASE/"alembic")).get_heads()==["0006_written_quotes_and_barriers"]
    assert not (BASE/"alembic/versions"/p.name).exists()
    m.op=m.context=c;m.upgrade()
    assert c.ddl==[
        "REVOKE EXECUTE ON FUNCTION public.auth_lookup_founder_by_phone_hash(pg_catalog.text) FROM PUBLIC",
        "REVOKE EXECUTE ON FUNCTION public.public_lookup_storefront_menu(pg_catalog.text) FROM PUBLIC",
    ]
    assert checks[0]=="visibility"
    assert [x for x in checks if isinstance(x,tuple) and x[0]=="expense"]==[
        ("expense",None),("expense",[{"exact_previous_acl":True}])]
    assert c.reads.count(st._METADATA)==2 and c.reads.count(st._ACL)==2 and c.reads.count(st._EFFECTIVE)==2
    with pytest.raises(prior.MigrationHold):m.downgrade()


@pytest.mark.parametrize("query,mutation",[
    (st._METADATA,lambda r:r.pop()),
    (st._METADATA,lambda r:r.append(r[0])),
    (st._METADATA,lambda r:r[0].update(trusted_owner=False)),
    (st._METADATA,lambda r:r[0].update(app_delegates_not_owner=False)),
    (st._METADATA,lambda r:r[0].update(security_definer=False)),
    (st._METADATA,lambda r:r[0].update(settings=["search_path=pg_catalog"])),
    (st._METADATA,lambda r:r[0].update(body_sha256="0"*64)),
    (st._METADATA,lambda r:r[0].update(input_text=False)),
    (st._ACL,lambda r:r.pop()),
    (st._ACL,lambda r:r[0].update(grantable=True)),
    (st._ACL,lambda r:r[0].update(owner_grantor=False)),
    (st._ACL,lambda r:r.append(dict(r[0],grantee="unreviewed_role"))),
    (st._EFFECTIVE,lambda r:r[0].update(effective_execute=False)),
])
def test_predecessor_drift_holds_before_either_revoke(catalog,query,mutation):
    c,_=catalog;c.mutations[(False,query)]=mutation
    with pytest.raises(prior.MigrationHold):st.install(c,c)
    assert c.ddl==[]


@pytest.mark.parametrize("query,mutation",[
    (st._METADATA,lambda r:r[0].update(body_sha256="f"*64)),
    (st._ACL,lambda r:r.append(dict(r[0],grantee="public"))),
    (st._ACL,lambda r:r.pop()),
    (st._EFFECTIVE,lambda r:next(x for x in r if x["role"]==st.APP).update(effective_execute=False)),
    (st._EFFECTIVE,lambda r:next(x for x in r if x["role"]==st.DELEGATES[0]).update(effective_execute=True)),
])
def test_post_drift_holds_owning_migration_unit(catalog,query,mutation):
    c,_=catalog;c.mutations[(True,query)]=mutation
    with pytest.raises(prior.MigrationHold):st.install(c,c)
    assert c.ddl==list(st.statements()) # simulated uncommitted DDL only


@pytest.mark.parametrize("change",[{"phase":["wrong_phase"]},{"target":"wrong"},{"tx":False}])
def test_explicit_online_stage_required_before_ddl(catalog,change):
    c,_=catalog
    for key,value in change.items():setattr(c,key,value)
    with pytest.raises(prior.MigrationHold):st.install(c,c)
    assert not c.ddl


def test_optional_creator_after_boundary_and_exact_role_guard_sql(catalog):
    c,_=catalog;c.hardened=True
    st.check_boundary(c)
    st.check_boundary(c,include_creator=True)
    expected=st.expected_effective(hardened=True,include_creator=True)
    assert all(x["effective_execute"]==(x["role"]==st.APP) for x in expected)
    c.mutations[(True,st._EFFECTIVE_WITH_CREATOR)]=lambda rows:next(x for x in rows if x["role"]==st.CREATOR).update(effective_execute=True)
    with pytest.raises(prior.MigrationHold):st.check_boundary(c,include_creator=True)
    with pytest.raises(prior.MigrationHold):st.check_boundary(c,include_creator=1)
    q=fixed.RUNTIME_NO_DEFINER_EXECUTE
    assert "pg_catalog.count(*)=2" in q and "COALESCE(pg_catalog.bool_and" in q
    assert "CASE WHEN p.prokind='f'" in q and "NOT pg_catalog.has_function_privilege(current_user,p.oid,'EXECUTE')" in q
    assert "p.proargtypes[0]='pg_catalog.text'::pg_catalog.regtype" in q
    assert all(q.count("'"+n+"'")==1 for n in fixed.ROUTINES)
    assert "ELSE FALSE END" in q
    assert "prosrc" not in q and "FROM public." not in q
    # Stage metadata only returns body hash, never text or called result.
    assert "pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8'))" in st._METADATA
    assert "p.prosrc AS" not in st._METADATA
