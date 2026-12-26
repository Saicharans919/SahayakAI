"""Fixed known predecessor routine metadata boundary; never call the routines."""

ROUTINES=("auth_lookup_founder_by_phone_hash","public_lookup_storefront_menu")
# Fixed identifiers only; never derived from request/tenant data.
ROUTINE_NAMES=", ".join("'"+name+"'" for name in ROUTINES)

# Append to a checked, transaction-local current-role metadata SELECT.
# Both exact identities must exist and remain unreachable by the delegated
# current role. CASE avoids evaluating a privilege predicate for a wrong
# routine kind/signature. No function call, body, input, owner data or token.
RUNTIME_NO_DEFINER_EXECUTE=f"""
 AND (
    SELECT pg_catalog.count(*)=2 AND COALESCE(pg_catalog.bool_and(
        CASE WHEN p.prokind='f' AND p.pronargs=1
               AND p.proargtypes[0]='pg_catalog.text'::pg_catalog.regtype
               AND p.prosecdef AND p.proretset
               AND p.prorettype='pg_catalog.record'::pg_catalog.regtype
               AND p.proconfig=ARRAY['search_path=public']::text[]
             THEN NOT pg_catalog.has_function_privilege(current_user,p.oid,'EXECUTE')
             ELSE FALSE END),FALSE)
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname IN ({ROUTINE_NAMES})
 )
"""
