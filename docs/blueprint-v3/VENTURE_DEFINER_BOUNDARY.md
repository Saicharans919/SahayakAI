# Staged predecessor routine EXECUTE boundary (0009a)

Inactive source only. The ordinary active migration head remains 0003. Reviewed
staged 0009 remains unchanged, and 0009a is an intermediate, explicit migration
before any creation stage or separate delegated login provisioning.

An owned disposable PostgreSQL fixture showed both existing known SECURITY
DEFINER routines retained PostgreSQL's default PUBLIC EXECUTE despite exact
explicit non-grantable ordinary app grants. Delegated roles with schema USAGE
therefore had effective execution authority outside their intended table scopes.
The creation migration correctly held that condition. No routine was invoked
and no underlying protected record was accessed. This is a genuine authority
boundary, not a reason to weaken the creation or expense checks.

0009a is intentionally limited to the two pinned existing routines. Exact
schema, function/argument/result shape, trusted migration owner, security and
execution attributes, stored search_path, source-body SHA-256, and current
owner/PUBLIC/app ACL inventory must match the reviewed predecessor. The exact
two PUBLIC EXECUTE entries are revoked in one explicit migration transaction.
No routine is replaced or called, no credential or data is read, and no owner,
other ACL, default privilege, role membership, ordinary app grant, or active
migration is modified. The explicit non-grantable app EXECUTE remains present
and effective. The delegated reader, selector and expense writer must have no
effective EXECUTE on either routine afterward. A later creator stage checks the
same boundary before its DDL and including its exact new inactive creator role
afterward. Existing ordinary authenticated HTTP auth/storefront paths continue
to use the unchanged ordinary app grant, not PUBLIC database execution.

The selection and expense runtime role metadata guards additionally hold when
either known exact routine identity is missing, altered in its projected
signature/security settings, or executable by the transaction-local delegated
role. These are catalog metadata checks only; no routine input, body text,
result, protected record, or privilege change is requested. No new permission
or fallback. The prior frozen 0009 source and its domain/API contracts are
unchanged; the two repository guard additions are part of this successor.

Before activation a separately authorized owned synthetic database proof must
verify the exact known ACL and unchanged ordinary app function access by
metadata, exact post-boundary delegated role denial by metadata, and normal
legitimate selected service behavior. Do not invoke protected predecessor
functions as a test. No production/real-database migration or deployment is
authorized by this source.
