"""Pure, offline preflight of externally pinned, normalized catalog observations.

This is not a catalog reader, migration runner, installation attestation, or writer
checkpoint producer. Caller-supplied observations cannot establish their own trust.
There is NO production collector here. Even a final match grants no write ability.
"""
import json
from dataclasses import dataclass
from datetime import UTC, datetime
from hashlib import sha256
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, PrimaryKeyConstraint, UniqueConstraint
from sqlalchemy.dialects import postgresql as pg

from . import venture_storage_preview as store

HEAD = "0003_archetypes_and_udhaar"
PHASES = ("before_index","after_separate_index","after_additive_tables")
FORMAT = "venture-migration-observation-v1"
MAX_BYTES = 196608
DIALECT = pg.dialect()


def _hash(data):
    return sha256(data).hexdigest()


def _encode(val):
    return json.dumps(val,sort_keys=True,ensure_ascii=True,separators=(",",":"),allow_nan=False).encode()


def _equal(a,b):
    # JSON booleans must not satisfy integer 0/1 observations.
    return _encode(a)==_encode(b)


def _pin(val):
    return isinstance(val,str) and len(val)==64 and all(x in "0123456789abcdef" for x in val)


def _unique_pairs(pairs):
    out={}
    for key,val in pairs:
        if key in out: raise ValueError("duplicate key")
        out[key]=val
    return out


def _parse(raw):
    def no_fraction_or_special(_): raise ValueError("non-canonical number")
    return json.loads(raw.decode("utf-8"),object_pairs_hook=_unique_pairs,parse_constant=no_fraction_or_special,
                      parse_float=no_fraction_or_special)


def _moment(val):
    if not isinstance(val,str) or len(val)!=20: raise ValueError("non-canonical time")
    parsed=datetime.strptime(val,"%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=UTC)
    if parsed.strftime("%Y-%m-%dT%H:%M:%SZ")!=val: raise ValueError("non-canonical time")
    return parsed


def _backing(columns):
    return {"keys":list(columns),"method":"btree","immediate":True,"unique":True,"valid":True,
            "ready":True,"live":True,"predicate":None,"expressions":[],"include":[]}


def _base():
    # Narrow EXISTING contract inspected in 0001..0003, not an inventory of business values.
    cols={"founders":[["id","UUID",False]],
          "transactions":[["id","UUID",False],["founder_id","UUID",False],["operation_id","VARCHAR(120)",False],
                          ["txn_type","VARCHAR(24)",False],["committed_status","VARCHAR(24)",False],["reverses_txn_id","UUID",True]],
          "audit_events":[["id","UUID",False],["founder_id","UUID",False],["event_type","VARCHAR(64)",False],
                          ["entity_type","VARCHAR(64)",False],["entity_id","VARCHAR(120)",True],["operation_id","VARCHAR(120)",True],
                          ["payload_json","JSONB",False],["created_at","TIMESTAMP WITH TIME ZONE",False]]}
    return {"projected_columns":cols,"base_tables":[["public",x,"ordinary_table"] for x in sorted(cols)],
            "transaction_primary":{"type":"primary","deferred":False,"validated":True,"backing":_backing(["id"])},
            "transaction_operation_key":{"name":"uq_transactions_founder_operation","type":"unique",
                "deferred":False,"validated":True,"backing":_backing(["founder_id","operation_id"])}}


def _target_index():
    idx=store._PRE
    return {"schema":"public","name":idx.name,"on":["public",idx.table.name],"object_kind":"index",
            "key_opclasses":["pg_catalog.uuid_ops","pg_catalog.uuid_ops"],"sort":["asc","asc"],
            **_backing(c.name for c in idx.columns)}


def _constraint(c):
    name = c.name if c.name is not None else (c.table.name+"_pkey" if isinstance(c,PrimaryKeyConstraint) else None)
    base={"name":name,"validated":True,"deferrable":False,"initially_deferred":False}
    if isinstance(c,(PrimaryKeyConstraint,UniqueConstraint)):
        return {**base,"type":"primary" if isinstance(c,PrimaryKeyConstraint) else "unique",
                "backing":_backing(x.name for x in c.columns)}
    if isinstance(c,ForeignKeyConstraint):
        return {**base,"type":"foreign","local":[x.parent.name for x in c.elements],
                "target":["public",c.referred_table.name],"remote":[x.column.name for x in c.elements],
                "match":"simple","on_update":"no_action","on_delete":c.ondelete.lower()}
    if isinstance(c,CheckConstraint):
        return {**base,"type":"check","normalized_expression":str(c.sqltext)}
    raise ValueError("unexpected proposed constraint")


def _tables(bundle):
    result=[]
    for i,t in enumerate(store._PROPOSED):
        clauses=bundle.read_policies[3*i:3*i+3]
        start=f"CREATE POLICY {t.name}_selected_read ON {t.name} FOR SELECT USING ("
        if clauses[:2]!=(f"ALTER TABLE {t.name} ENABLE ROW LEVEL SECURITY",f"ALTER TABLE {t.name} FORCE ROW LEVEL SECURITY") or not clauses[2].startswith(start) or not clauses[2].endswith(")"):
            raise ValueError("unknown policy intent")
        cons=sorted((_constraint(c) for c in t.constraints),key=lambda c:(c["type"],c["name"] or ""))
        result.append({"namespace":"public","name":t.name,"kind":"ordinary_table",
            "columns":[{"name":c.name,"type":str(c.type.compile(dialect=DIALECT)),"nullable":c.nullable,
                        "default":None,"identity":None,"generated":None} for c in t.columns],
            "constraints":cons,"rls_enabled":True,"rls_forced":True,
            # A COMPLETE inventory; a sibling permissive policy is not harmless.
            "policies":[{"name":t.name+"_selected_read","roles":["public"],"mode":"permissive","command":"select",
                         "normalized_using":clauses[2][len(start):-1],"with_check":None}]})
    return result


def intent_digests():
    b=store.ddl_intent()
    return (_hash(b.prerequisite.encode()),_hash(_encode(list(b.proposed_tables))),
            _hash(_encode(list(b.read_policies))))


@dataclass(frozen=True, slots=True)
class Verdict:
    phase: str
    reason: str
    checked_observations: int
    ddl_sha256: tuple[str,str,str]
    last_checked_sha256: str | None
    # No role/privilege, writer checkpoint, committed financial action, or reversal authority is returned.


def inspect_phases(observations: tuple[bytes,...], *, approved_pins: tuple[str,...], target: UUID,
                   duplicate_check_pin: str | None):
    """Validate the ordered A, A→B or A→B→C evidence prefix for ONE separately chosen target.

    The separate external duplicate-check digest is diagnostic only. Neither an absence of
    duplicates nor valid catalog shapes establishes ongoing unique-edge enforcement. No rows
    are requested or returned. A missing/unknown diagnostic holds (do not clean data here).
    """
    bundle=store.ddl_intent();digests=intent_digests();checked=0;previous=None;time=None
    def result(phase,reason): return Verdict(phase,reason,checked,digests,previous)
    if (not isinstance(target,UUID) or not isinstance(observations,tuple) or not isinstance(approved_pins,tuple)
            or not 1<=len(observations)<=3 or len(observations)!=len(approved_pins)
            or not all(_pin(x) for x in approved_pins)): return result("hold","missing_independent_pins")
    expected_keys={"format","phase","namespace","target","alembic_head","seen_at","previous_sha256","ddl_sha256",
                   "resolution_conflicts","base","index_phase","sidecar_tables","duplicate_check"}
    for i,(raw,pin) in enumerate(zip(observations,approved_pins)):
        if not isinstance(raw,bytes) or not 0<len(raw)<=MAX_BYTES or _hash(raw)!=pin:
            return result("hold","observation_pin_or_size_mismatch")
        try:
            obj=_parse(raw)
            if not isinstance(obj,dict) or set(obj)!=expected_keys:
                return result("hold","unexpected_observation_shape")
            if (obj["format"]!=FORMAT or obj["phase"]!=PHASES[i] or obj["namespace"]!="public"
                    or obj["target"]!=str(target) or obj["previous_sha256"]!=previous or obj["alembic_head"]!=HEAD
                    or not _equal(obj["ddl_sha256"],digests) or not _equal(obj["resolution_conflicts"],[])):
                return result("hold","wrong_scope_order_or_schema_lineage")
            moment=_moment(obj["seen_at"])
            if time is not None and moment<=time: return result("hold","observation_time_not_increasing")
            if not _equal(obj["base"],_base()): return result("hold","existing_contract_mismatch")
            # This is a separately pinned report observation, never a SELECT over founder data.
            diag={"scope":"owner_and_nonnull_reverses_txn_id","diagnostic_sha256":duplicate_check_pin,
                  "duplicates":"none_observed","target":str(target)}
            if not _pin(duplicate_check_pin) or not _equal(obj["duplicate_check"],diag):
                return result("hold","separate_reversal_diagnostic_missing_or_inconclusive")
            idx={"capture":"confirmed_absent","objects":[],"completed_index_phase":None} if i==0 else {
                    "capture":"inspected_after_separate_concurrent_index","objects":[_target_index()],
                    "completed_index_phase":{"intent_sha256":digests[0],"before_observation_sha256":approved_pins[0]}}
            if not _equal(obj["index_phase"],idx):
                return result("hold","index_absent_or_incompatible_manual_review")
            if not _equal(obj["sidecar_tables"],[] if i<2 else _tables(bundle)):
                return result("hold","sidecar_shape_constraints_or_policies_mismatch")
        except (ValueError,TypeError,UnicodeError,RecursionError,OverflowError):
            return result("hold","invalid_observation")
        previous=pin;time=moment;checked+=1
    return result(("base_observed","index_observed","schema_observed")[checked-1],(
        "separate_index_phase_still_needed","complete_sidecar_observation_still_needed",
        "shape_only_no_writer_or_reversal_authority")[checked-1])
