"""Inactive exact existing-routine EXECUTE isolation, after staged 0009.

No routine invocation, body retrieval, definition/owner change, grant,
application role activation or automatic downgrade. Only two pinned PUBLIC
EXECUTE revocations in an explicitly approved migration transaction.
"""
from hashlib import sha256
from pathlib import Path

from . import venture_migration_stage as prior
from . import reversal_migration_stage as reversal
from . import venture_selection_authority_stage as sel
from . import venture_expense_authority_stage as expense
from .venture_definer_boundary import ROUTINES,ROUTINE_NAMES

REVISION="0009a_venture_definer_boundary"
PREVIOUS=expense.REVISION
PREDECESSOR_SHA256="8d4828e0ca42d77f9967e83cfd9346adb317ca85546709c3882555d2c46ad9ee"
MigrationHold=prior.MigrationHold
APP="sahayak_app"
DELEGATES=(sel.READER,sel.SELECTOR,expense.WRITER)
CREATOR="sahayak_venture_creator"
SOURCE_PINS={
    "0001_initial_schema_and_rls.py":"ee8f9a9f3a2209fa02e92e46a76801729f6653b85eb04afe53c0841dff4b2247",
    "0002_public_storefront_fn.py":"bbd97976fc6decc2d4008a81dd992d7580c6af03a5e645f5b6739a115d96cfbf",
}
# Digest the unchanged exact SQL bodies from the pinned active source.
# Do not query, send, or print their body text. Pin signature including
# TABLE argument/result metadata and trusted migration function owner.
_ROUTINE_SPEC={
    ROUTINES[0]:(
        "b3d26bf5402cf6d02655a482853f2a87cc8b270c2f510d847fa7137c3e353345",
        ["text","uuid","character varying","character varying","text","text","integer","timestamp with time zone","boolean"],
        ["p_phone_hash","id","display_name","preferred_language","password_hash","pin_hash",
         "pin_failed_attempts","pin_locked_until","practice_mode_enabled"]),
    ROUTINES[1]:(
        "0606c8540c82ef14e241dd6123f1100b77b726c32dc8a4948df8adc90f98a470",
        ["text","character varying","character varying","jsonb"],
        ["p_slug","storefront_slug","display_name","menu_payload"]),
}


def _source_pin():
    if expense.REVISION!=PREVIOUS or sha256(Path(expense.__file__).read_bytes()).hexdigest()!=PREDECESSOR_SHA256:
        raise MigrationHold("reviewed_0009_source_required")
    active=Path(__file__).resolve().parents[3]/"alembic"/"versions"
    for name,digest in SOURCE_PINS.items():
        if sha256((active/name).read_bytes()).hexdigest()!=digest:
            raise MigrationHold("reviewed_predecessor_routine_source_required")


def statements():
    return tuple(f"REVOKE EXECUTE ON FUNCTION public.{n}(pg_catalog.text) FROM PUBLIC" for n in ROUTINES)


# No body value returned: exact SHA-256 of pg_proc source metadata only.
# Any extra named overload, missing exact routine, unexpected owner, flags,
# language, default/search-path or signature changes cause a hold.
_FILTER=f"n.nspname='public' AND p.proname IN ({ROUTINE_NAMES})"
_METADATA=f"""
SELECT p.proname::text AS name,p.prokind::text AS kind,p.pronargs::int AS nargs,
       p.prosecdef AS security_definer,p.proretset AS returns_set,
       pg_catalog.format_type(p.prorettype,NULL) AS return_type,
       p.proargtypes[0]='pg_catalog.text'::pg_catalog.regtype AS input_text,
       ARRAY(SELECT pg_catalog.format_type(arg.oid,NULL) FROM pg_catalog.unnest(p.proallargtypes)
              WITH ORDINALITY AS arg(oid,ord) ORDER BY arg.ord) AS all_types,
       ARRAY(SELECT mode.val::text FROM pg_catalog.unnest(p.proargmodes)
              WITH ORDINALITY AS mode(val,ord) ORDER BY mode.ord) AS arg_modes,
       p.proargnames AS arg_names,p.proconfig AS settings,l.lanname::text AS language,
       p.provolatile::text AS volatility,p.proparallel::text AS parallel,
       p.proisstrict AS strict,p.proleakproof AS leakproof,p.pronargdefaults::int AS defaults,
       pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p.prosrc,'UTF8')),'hex') AS body_sha256,
       p.proowner=(SELECT oid FROM pg_catalog.pg_roles WHERE rolname=current_user) AS trusted_owner,
       NOT EXISTS(SELECT 1 FROM pg_catalog.pg_roles r WHERE r.rolname IN
          ('{APP}','{DELEGATES[0]}','{DELEGATES[1]}','{DELEGATES[2]}','{CREATOR}')
          AND pg_catalog.pg_has_role(r.oid,p.proowner,'MEMBER')) AS app_delegates_not_owner
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
JOIN pg_catalog.pg_language l ON l.oid=p.prolang
WHERE {_FILTER}
"""

_ACL=f"""
SELECT p.proname::text AS name,
       CASE WHEN a.grantee=0::oid THEN 'public' WHEN a.grantee=p.proowner THEN 'owner'
       ELSE pg_catalog.pg_get_userbyid(a.grantee)::text END AS grantee,
       a.grantor=p.proowner AS owner_grantor,a.privilege_type::text AS privilege,
       a.is_grantable AS grantable
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN LATERAL pg_catalog.aclexplode(COALESCE(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
WHERE {_FILTER}
"""


def _effective_sql(*,include_creator=False):
    # Only a trusted internal bool selects one of two fixed metadata queries.
    roles=(APP,*DELEGATES,CREATOR) if include_creator else (APP,*DELEGATES)
    names=", ".join("'"+r+"'" for r in roles)
    return f"""
SELECT p.proname::text AS name,r.rolname::text AS role,
       CASE WHEN p.prokind='f' AND p.pronargs=1 AND p.proargtypes[0]='pg_catalog.text'::pg_catalog.regtype
            THEN pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE')
            ELSE FALSE END AS effective_execute
FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
CROSS JOIN pg_catalog.pg_roles r
WHERE {_FILTER} AND r.rolname IN ({names})
"""


_EFFECTIVE=_effective_sql()
_EFFECTIVE_WITH_CREATOR=_effective_sql(include_creator=True)


def expected_metadata():
    return prior._sorted([
        dict(name=name,kind="f",nargs=1,security_definer=True,returns_set=True,return_type="record",
             input_text=True,all_types=types,arg_modes=["i"]+["t"]*(len(types)-1),arg_names=names,
             settings=["search_path=public"],language="sql",volatility="v",parallel="u",strict=False,
             leakproof=False,defaults=0,body_sha256=digest,trusted_owner=True,app_delegates_not_owner=True)
        for name,(digest,types,names) in _ROUTINE_SPEC.items()])


def expected_acl(*,hardened):
    grantees=("owner",APP) if hardened else ("owner","public",APP)
    return prior._sorted([dict(name=name,grantee=r,owner_grantor=True,privilege="EXECUTE",grantable=False)
                          for name in ROUTINES for r in grantees])


def expected_effective(*,hardened,include_creator=False):
    roles=(APP,*DELEGATES,CREATOR) if include_creator else (APP,*DELEGATES)
    return prior._sorted([dict(name=name,role=r,effective_execute=(r==APP or not hardened))
                          for name in ROUTINES for r in roles])


def _check(conn, *, hardened,include_creator=False):
    if type(hardened) is not bool or type(include_creator) is not bool or (include_creator and not hardened):
        raise MigrationHold("routine_boundary_exact_phase_required")
    prior._expect(prior._sorted(prior._rows(conn,_METADATA)),expected_metadata(),"predecessor_routine_identity_drift")
    prior._expect(prior._sorted(prior._rows(conn,_ACL)),expected_acl(hardened=hardened),"predecessor_routine_acl_drift")
    effective=_EFFECTIVE_WITH_CREATOR if include_creator else _EFFECTIVE
    prior._expect(prior._sorted(prior._rows(conn,effective)),expected_effective(hardened=hardened,
                  include_creator=include_creator),"predecessor_routine_effective_execute_drift")


def check_boundary(conn, *, include_creator=False):
    """Read-only exact hardened predecessor check for staged 0010.

    Caller must already own the trusted migration transaction. Creator is
    explicitly included only after its inactive role has been created.
    """
    _source_pin()
    _check(conn,hardened=True,include_creator=include_creator)


def install(op,env):
    _source_pin()
    conn=prior._phase(op,env,previous=PREVIOUS,target=REVISION,phase="definer_boundary")
    reversal._full_visibility(conn)
    prior._expect(prior._rows(conn,expense._VERSION),[{"version":PREVIOUS}],"predecessor_required")
    reversal._catalog(conn,has_index=True,installed=True)
    reversal._zero_anomalies(conn)
    base_acl=expense._check(conn,True)
    # Exact predecessor grants/roles are maintained; no dedicated test/real
    # login provisioning or historical backfill is part of this stage.
    selected={q:prior._sorted(prior._rows(conn,q)) for q in (sel._ROLES,sel._EFFECTIVE,sel._GUARD)}
    expected_roles=prior._sorted([dict(name=r,login=False,inherit=False,superuser=False,createdb=False,
         createrole=False,replication=False,bypass=False,no_memberships=True) for r in DELEGATES[:2]])
    prior._expect(selected[sel._ROLES],expected_roles,"predecessor_selection_role_drift")
    prior._expect(selected[sel._EFFECTIVE],prior._sorted([dict(name=r,no_create=True,
         no_financial_or_identity_root_access=True) for r in DELEGATES[:2]]),"predecessor_selection_grant_drift")
    prior._expect(selected[sel._GUARD],[dict(function_name=sel.FUNCTION,definer=False,source=sel._FUNCTION_BODY,nargs=0,
         settings=["search_path=pg_catalog, public, pg_temp"],owner_only_execute=True,trigger_name=sel.TRIGGER,
         enabled="O",trigger_type=7,table_name=sel.TABLES[1])],"predecessor_selection_guard_drift")
    _check(conn,hardened=False)
    # The two exact already-existing routine identities only. No new grant,
    # default-PUBLIC privilege change for other functions, or signature/body
    # mutation. Transaction failure rolls back both revocations.
    for sql in statements():op.execute(sql)
    check_boundary(conn)
    expense._check(conn,True,base_acl)
    for q,rows in selected.items():
        prior._expect(prior._sorted(prior._rows(conn,q)),rows,"prior_selection_authority_drift")
    reversal._catalog(conn,has_index=True,installed=True)
    reversal._zero_anomalies(conn)


def refuse_downgrade():
    raise MigrationHold("retain_predecessor_routine_exec_isolation_no_automatic_downgrade")
