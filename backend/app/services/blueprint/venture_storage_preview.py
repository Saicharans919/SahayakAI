"""PostgreSQL design preview. Compile statements; never connect or execute them.

This metadata is private to this module. Existing-table mirrors are compile-only.
Nothing here registers app models, grants privileges, installs settings or runs Alembic.
"""
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKeyConstraint,
    Index,
    MetaData,
    PrimaryKeyConstraint,
    String,
    Table,
    UniqueConstraint,
    and_,
    bindparam,
    case,
    cast,
    func,
    literal,
    or_,
    select,
)
from sqlalchemy.dialects import postgresql as pg
from sqlalchemy.schema import CreateIndex, CreateTable

_META = MetaData()
_U = pg.UUID(as_uuid=True)
_T = DateTime(timezone=True)


def _uuid(name):
    return Column(name, _U, nullable=False)


# Mirrors of existing tables: never pass these to CreateTable or create_all.
_FOUNDERS = Table("founders", _META, Column("id", _U, primary_key=True))
_TX = Table("transactions", _META, Column("id", _U, primary_key=True), _uuid("founder_id"),
            Column("operation_id", String(120), nullable=False), Column("txn_type", String(24)),
            Column("committed_status", String(24)), Column("reverses_txn_id", _U),
            UniqueConstraint("founder_id", "operation_id", name="uq_transactions_founder_operation"))
_AUDIT = Table("audit_events", _META, Column("id", _U, primary_key=True), _uuid("founder_id"),
               Column("event_type", String(64)), Column("entity_type", String(64)),
               Column("entity_id", String(120)), Column("operation_id", String(120)), Column("payload_json", pg.JSONB))
_PRE = Index("uq_tx_attribution_founder_id_id", _TX.c.founder_id, _TX.c.id,
             unique=True, postgresql_concurrently=True)

_OWNER_VENTURE = ("founder_id", "venture_id")
_SCOPE = (*_OWNER_VENTURE, "selection_id", "selection_version")


def _fk(local, target, cols, name):
    return ForeignKeyConstraint(local, [target + "." + c for c in cols], name=name, ondelete="RESTRICT")


_V = Table("venture_identities", _META, _uuid("founder_id"), _uuid("venture_id"),
           PrimaryKeyConstraint(*_OWNER_VENTURE),
           _fk(["founder_id"], "founders", ["id"], "fk_venture_owner"))
_S = Table("venture_selection_history", _META, _uuid("founder_id"), _uuid("venture_id"),
           _uuid("selection_id"), Column("selection_version", BigInteger, nullable=False),
           Column("root_version", BigInteger, nullable=False),
           Column("scope_state", String(8), nullable=False),
           Column("issued_at", _T, nullable=False), Column("expires_at", _T, nullable=False),
           PrimaryKeyConstraint(*_SCOPE),
           UniqueConstraint("founder_id","selection_id","selection_version",name="uq_venture_selection_version"),
           CheckConstraint("selection_version > 0 AND root_version = 1",name="ck_selection_versions"),
           CheckConstraint("scope_state IN ('active','revoked')",name="ck_selection_state"),
           CheckConstraint("selection_version <> 1 OR scope_state = 'active'",name="ck_selection_root_active"),
           CheckConstraint("issued_at < expires_at",name="ck_selection_window"),
           _fk(_OWNER_VENTURE, _V.name, _OWNER_VENTURE, "fk_selection_venture"),
           # Every revision points to its own venture's v1. With owner+selection+revision
           # uniqueness it cannot rebind the same selection history to a second venture.
           _fk((*_OWNER_VENTURE, "selection_id", "root_version"), "venture_selection_history", _SCOPE,
               "fk_selection_stable_root"))
_L = Table("venture_expense_links", _META, _uuid("founder_id"), _uuid("transaction_id"), _uuid("venture_id"),
           _uuid("selection_id"), Column("selection_version", BigInteger, nullable=False),
           PrimaryKeyConstraint("founder_id","transaction_id"),
           CheckConstraint("selection_version > 0",name="ck_expense_scope_revision"),
           _fk(("founder_id","transaction_id"), _TX.name, ("founder_id","id"), "fk_attribution_owner_tx"),
           _fk(_OWNER_VENTURE, _V.name, _OWNER_VENTURE, "fk_attribution_owner_venture"),
           _fk(_SCOPE, _S.name, _SCOPE, "fk_attribution_explicit_selection"))
_PROPOSED = (_V, _S, _L)


@dataclass(frozen=True, slots=True)
class DDLIntent:
    prerequisite: str
    proposed_tables: tuple[str, ...]
    read_policies: tuple[str, ...]


def ddl_intent() -> DDLIntent:
    """Review-only strings. Concurrent-index lock/validity and privileges are deployment gates."""
    dialect = pg.dialect()
    guard = ("founder_id::text = NULLIF(current_setting('app.current_founder_id', true), '') AND "
             "venture_id::text = NULLIF(current_setting('app.current_venture_id', true), '')")
    policies = tuple(sql for table in _PROPOSED for sql in (
        f"ALTER TABLE {table.name} ENABLE ROW LEVEL SECURITY",
        f"ALTER TABLE {table.name} FORCE ROW LEVEL SECURITY",
        f"CREATE POLICY {table.name}_selected_read ON {table.name} FOR SELECT USING ({guard})"))
    return DDLIntent(str(CreateIndex(_PRE).compile(dialect=dialect)),
                     tuple(str(CreateTable(t).compile(dialect=dialect)).strip() for t in _PROPOSED), policies)


def _count(table, *conditions, outer):
    return select(func.count()).select_from(table).where(*conditions).correlate(*outer).scalar_subquery()


def receipt_statement(*, owner: UUID, venture: UUID, selection: UUID, revision: int,
                      receipt: UUID, server_time: datetime):
    """Compile-only query inputs from trusted auth + server selection, never from settings chosen by a client.

    Return at most the requested ID/status; zero rows is one non-disclosing hold. No totals.
    Server time and authenticated visit must be independently established by a future adapter.
    PK/FKs, checked sidecar writer and complete owner-visible audit/edge evidence are prerequisites.
    A restricted role that cannot see the required competing evidence must not certify this query.
    Do not bypass RLS or reuse this compiled preview as a production permission check.
    """
    if not all(isinstance(i, UUID) for i in (owner,venture,selection,receipt)):
        raise ValueError("opaque references required")
    if type(revision) is not int or not 1 <= revision <= 2**63-1:
        raise ValueError("invalid selection revision")
    if not isinstance(server_time, datetime) or server_time.utcoffset() is None:
        raise ValueError("timezone-aware server clock required")
    o,v,sel,rid = (bindparam(name,value,type_=_U) for name,value in (
        ("owner",owner),("venture",venture),("selection",selection),("receipt",receipt)))
    rev = bindparam("revision",revision,type_=BigInteger)
    now = bindparam("server_time",server_time,type_=_T)
    req, exp, edge = (_TX.alias(n) for n in ("requested_tx","original_expense","target_edge"))
    audited = _AUDIT.alias("attribution_event")
    link, current, attached, later = _L, _S.alias("current_selection"), _S.alias("link_selection"), _S.alias("later_revision")
    out = (req,exp,link,current,attached,_V)
    all_links = _L.alias("owner_receipt_link")
    link_count = _count(all_links,all_links.c.founder_id==o,all_links.c.transaction_id==exp.c.id,outer=out)
    # Look at every marker for this owner/type/receipt before validating its payload.
    # Extra wrong-venture or malformed dedicated markers cannot be hidden by a best-match filter.
    issuer = (audited.c.founder_id == o, audited.c.entity_id == cast(exp.c.id,String),
              audited.c.event_type == "venture_expense_linked_v1")
    expected = func.jsonb_build_object(
        "venture_id",cast(link.c.venture_id,String),"selection_id",cast(link.c.selection_id,String),
        "selection_version",link.c.selection_version)
    events = _count(audited,*issuer,outer=out)
    matches = _count(audited,*issuer,audited.c.entity_type == "venture_expense_link",
                     audited.c.operation_id == exp.c.operation_id,audited.c.payload_json == expected,outer=out)
    target = (edge.c.founder_id == o, edge.c.reverses_txn_id == exp.c.id)
    edges = _count(edge,*target,outer=out)
    valid = _count(edge,*target,edge.c.txn_type=="reversal",edge.c.committed_status=="reversed",
                   edge.c.id != exp.c.id,edge.c.operation_id != exp.c.operation_id,outer=out)
    edge_link = _L.alias("unexpected_reversal_link")
    edge_join = edge.join(edge_link, and_(edge_link.c.founder_id==edge.c.founder_id,
                                          edge_link.c.transaction_id==edge.c.id))
    direct_reversal_links = _count(edge_join,*target,outer=out)
    # Revocation of a selection identity is terminal; deliberate reselection needs a fresh identity.
    revoked = _count(later,later.c.founder_id==o,later.c.selection_id==sel,
                     later.c.selection_version<=rev,later.c.scope_state=="revoked",outer=out)
    newer = _count(later,later.c.founder_id==o,later.c.selection_id==sel,
                   later.c.selection_version > rev,outer=out)
    original = and_(req.c.txn_type=="expense",req.c.committed_status=="committed",
                    req.c.reverses_txn_id.is_(None),req.c.id==exp.c.id)
    reversal = and_(req.c.txn_type=="reversal",req.c.committed_status=="reversed",
                    req.c.reverses_txn_id==exp.c.id,req.c.id!=exp.c.id,edges==1,valid==1)
    join = (req.join(exp,and_(exp.c.founder_id==req.c.founder_id,
                              or_(exp.c.id==req.c.id,exp.c.id==req.c.reverses_txn_id)))
            .join(link,and_(link.c.founder_id==exp.c.founder_id,link.c.transaction_id==exp.c.id))
            .join(_V,and_(_V.c.founder_id==link.c.founder_id,_V.c.venture_id==link.c.venture_id))
            .join(attached,and_(*(attached.c[k]==link.c[k] for k in _SCOPE)))
            .join(current,and_(current.c.founder_id==link.c.founder_id,current.c.venture_id==link.c.venture_id,
                               current.c.selection_id==sel,current.c.selection_version==rev)))
    status = case((req.c.txn_type=="reversal",literal("reversal_of_attributed_expense")),
                  (edges==1,literal("expense_reversed")),else_=literal("expense_recorded")).label("relation")
    return (select(req.c.id.label("receipt_id"),status).select_from(join).where(
        req.c.id==rid,req.c.founder_id==o,link.c.venture_id==v,
        exp.c.txn_type=="expense",exp.c.committed_status=="committed",exp.c.reverses_txn_id.is_(None),
        link_count==1,attached.c.scope_state=="active",attached.c.issued_at<=now,current.c.scope_state=="active",
        current.c.issued_at<=now,current.c.expires_at>now,newer==0,revoked==0,direct_reversal_links==0,
        events==1,matches==1,or_(and_(original,or_(edges==0,and_(edges==1,valid==1))),reversal)))
