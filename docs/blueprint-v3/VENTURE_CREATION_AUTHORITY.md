# Staged founder-created venture identity and name

Source-only candidate. Separate inactive `0010_venture_creation_authority` follows
the independently reviewed 0009 expense authority and separate 0009a_venture_definer_boundary; active Alembic remains
0003. The migration requires explicit online phase `venture_phase=creation_authority`,
exact predecessor and PostgreSQL 16 catalog/role/constraint/ACL checks. It does not
activate a migration, create credentials, provision logins, register an API or
change the existing application role.

The existing F01 checked profile and co-founder approved-plan setup save
owner-wide profile/household ceiling facts, not a stable business identity.
Neither a plan title nor approval timestamp is a venture ID. Old expenses and
existing opaque venture identities remain as they are; an unnamed identity
has no inferred label or creation date.

## Immutable creation pair

* `venture_creation_receipts`: owner plus creation UUID primary key, unique
  owner plus venture UUID, exact nonempty bounded label, DB UTC creation time,
  and SHA-256 of the exact server review key. Composite owner/venture FK to the
  existing identity is deferred until transaction commit.
* A fixed **SECURITY INVOKER** receipt AFTER INSERT trigger inserts exactly
  the new owner/venture identity. No conflict fallback, update, old-ID
  adoption, name matching or role escalation. Concurrent/preexisting same-owner
  identity PK collision rolls back the receipt. The creator-specific deferred
  identity AFTER INSERT constraint trigger requires the matching receipt in
  the same command scope; direct identity-only inserts fail at commit. Legacy
  admin-created opaque identities do not acquire naming receipts.
* New NOLOGIN/NOINHERIT/NOSUPERUSER/NOBYPASSRLS creator permission role:
  projected SELECT/INSERT only for the exact selected owner/venture identity
  and exact owner/creation command receipt. Cannot supply creation time,
  update/delete either table, select or write expense/history/ledger/profile,
  grant memberships, or assume the application-wide role. New receipt FORCE
  RLS reader projection is owner-bound ID, exact label, and actual creation
  time only; binding/command are not naming catalogue fields.
* No old role/grant changes beyond this explicitly projected new reader table.
  Prior selector/expense projections and old identity columns remain exact.
  Shared 0009a must already have removed PUBLIC execution of the two pinned
  predecessor SECURITY DEFINER routines while preserving the explicit app
  grants and exact routine definitions. Creation does not repeat the revokes.
  0010 checks that exact shared metadata boundary before any creation DDL
  and again after adding the creator; all four dedicated roles must have no
  effective execution of those routines. No routines are invoked.
  Verify predecessor catalog without assuming the expense namespace remains
  empty (creation must not inspect or rewrite prior expenses).

## Explicit review and exact recovery

Trusted separate creator and reader session factories, an independently
observed pinned creation-specific checkpoint, and a trusted signer are required
and disabled by default. The signer is not invented or stored by source.
The current selected creator/reader role uses the same fixed no-definer-execute
catalogue privilege predicate as the other scoped repositories; drift holds
before a private read or write. No dedicated login may be provisioned before
the shared hardening and the intended staged authority checks are verified.
The authenticated owner is provided by the trusted server, not a request body.

`preview(owner,label)` uses only a verified server database clock and returns
fresh server-generated creation and venture UUIDs, exact original label,
five-minute expiry and a purpose-separated HMAC review key binding all of
those to the authenticated owner. No writes, selection or spending permission.
Label must be manually authored and explicitly reviewed, with conservative
Unicode/length/control/contact/likely-ID holds; detection normalization is
never stored, and the filter does not claim general personal-data detection.

`confirm(owner,preview,confirmed=True)` checks the original owner, command,
venture, label and signature/expiry for new creation in a dedicated READ
COMMITTED role-bound transaction. A purpose-separated exact owner+command
transaction advisory lock, one receipt insert, database-created pair and full
exact readback precede the acknowledged commit. Exact durable replay returns
the original receipt even after expiry; changed identity, command, label or proof
holds. No silent alternative ID or automatic retry. An attempted write with
unconfirmed rollback/commit is unknown completion, never assumed absent.
`status(owner,creation_id,venture_id,review_key)` is a separate exact
READ ONLY lookup using the durable proof digest, supporting recovery after
preview expiry or signer rotation without new writes. Missing/ambiguous
evidence is held, not a claim of rollback.

`catalogue(owner)` is a complete owner-projected repeatable-read snapshot of
existing identities left joined to immutable naming receipts. Max 100, no silent
truncation. Null label/time on legacy opaque identities; duplicate display names
are legal but the server UUID differentiates identities. No profile, finance,
selection, receipt binding, or inferred business metadata.

## Remaining gates

The source/pure/synthetic SQLAlchemy tests do not establish PostgreSQL trigger
ordering, privileges, actual concurrency, deferred integrity or real commit
semantics. Independently gate on disposable PostgreSQL 16 with exact staged
predecessors: creator-receipt pairing, prior opaque identity retrofit denial,
identity-only orphan rollback at commit, concurrent same-command/venture
collision, mismatching owner/command/venture GUC, reader and creator projection,
ordinary/selector/expense role denial, app role unchanged, actual replay and
lost ACK recovery, exact legacy unnamed and no finance or selection writes.
Then review separate least-privilege login provisioning, route contracts,
explicit owner consent UI, and release/activation. Do not enable, auto-create,
auto-select, allocate funds or backfill from existing plans/history.
