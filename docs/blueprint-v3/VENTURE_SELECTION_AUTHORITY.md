# Staged venture catalogue and explicit visit authority

## State

This is source-only remediation, not a deployed database change. Active Alembic remains at 0003. The 0004–0007 files remain inactive and unchanged; 0008 is a separate, inactive successor. No login, credential, role membership, factory, route, database connection, founder identity creation or expense attribution is enabled. No legacy expense is assigned to a venture.

The 0005 selected-venture SELECT policy intentionally hid other venture rows and denied nonowner grants. That is not sufficient to certify a complete owner+selection history; nor does the normal app founder-only GUC authorize sidecar locks or appends. 0008 introduces strictly narrower purpose-specific permission roles rather than widening the existing application role.

## Boundary and transactions

* Catalogue: existing opaque venture identities for the already authenticated owner, in one reader-role REPEATABLE READ READ ONLY transaction. Verified empty is distinct from held; a catalogue exceeding the explicit 100-identity bound is held, not silently truncated. No names, phone/profile data, totals, transactions, expense links or audit events.
* Selected read: exact venture, selection ID and revision from a deliberate, server-issued visit; all owner+selection history is checked together against exact venture identity and database clock in one snapshot. No latest-by-owner inference and no expiry renewal. Any active result is only a snapshot; later mutation must revalidate under its own authority.
* Selection transaction: the pre-existing SelectionService validates venture then selection root locks; entire owner+selection history, then database clock; one append; entire history and clock again; only an acknowledged outer commit yields recorded. Rollback acknowledgement is distinguished from unknown completion. No retry or regenerated fresh visit for lost ACK. Multiple deliberate visits may exist; this is not a global default/current venture.
* Repository accepts trusted **separate** reader and selector session factories plus an independently verified selection-only checkpoint. It reconstructs exact closed SQLAlchemy statements from the existing planner shapes, checks every phase, qualifies sidecar tables, and binds fixed role plus founder/venture transaction-local GUCs from authenticated server actor. It never executes a caller-supplied SQL string. Typed DB UUID subclasses are normalized; text is not treated as a UUID authority.
* The selection-only checkpoint cannot authorize finance or reversal. The existing broader ledger checkpoint checks remain intact.

## Permission model

Two NOLOGIN, NOINHERIT, NOSUPERUSER, NOCREATEDB, NOCREATEROLE, NOREPLICATION, NOBYPASSRLS permission roles start with no memberships: sahayak_venture_reader and sahayak_venture_selector. 0008 verifies exact predecessor, catalog columns/constraints, forced RLS, policy/ACL state, role absence, then postconditions in the migration transaction. Any drift holds rather than alters/adopts old roles.

Both roles receive projected-column SELECT for identities and selection history only, with role-targeted owner-only SELECT policy so a competing venture/version of the same owner and selection cannot disappear. No links or ledger/audit/base-founder permissions. Selector gets only the ID-column UPDATE privileges needed for SELECT FOR UPDATE, with chosen-venture+owner USING and WITH CHECK(false); actual edits remain forbidden. Selector append restricts owner, chosen venture, root1, active v1 or revoked v2, checked by the invoker trigger for exact 15-minute issuance or matching same-root expiry and monotonic time. No UPDATE, DELETE, identity creation, later renewal or link/financial grants. Foreign/absent IDs are held, not disclosed.

## Deployment gates (not performed)

1. Separate approved, owned disposable PostgreSQL 16 proof of the exact staged chain, catalog/deparser checks, distinct least-privilege roles, actual row-lock access and forbidden ordinary UPDATE/DELETE/INSERT cases, grant and pooled transaction-local GUC isolation, concurrent conflicts, cross-owner and cross-venture complete-read behavior, rollback and expiry. No existing or production database. Source tests intentionally use in-process fakes and prove source wiring, not database enforcement.
2. After independent approval, a tightly reviewed deployment of the staged chain and role retirement/rollback policy. Provision dedicated login principals **outside the application-wide role**, one per permission role, no superuser/bypass/administration/inheritance or other role memberships; grant only explicit role-setting capability, no admin option. Provision/read credentials separately and securely outside this source. Do not add membership to sahayak_app. Pin independently observed selection-specific constraints, complete reads, narrow lock/append authority, local actor/GUC binding and database-clock proof. The repository verifies current role/session separation each unit; a digest is not its own attestation.
3. Only after verified authority should the app compose the trusted factories and SelectionService and expose an authenticated route. There is no server-backed business catalogue/creation API today. UI must use server-issued opaque IDs, not local plan title/timestamp guesses; owner-wide old records stay unassigned, and the app must not silently filter them into a selected venture.
4. Selection is not expense-link or ledger authority. New business creation/name binding and durable scoped financial writes/reads require their own reviewed paths; no legacy backfill or silent rebinding.

No action or deployment instruction here grants permissions or activation by itself.
