# Future adult voice turn authority (default off)

This component is a prerequisite, not a released microphone capability. It is
separate from the approved synthetic fixture harness in SPEECH_TRIAL.md. There
is no microphone, audio upload, hosted provider, TTS endpoint, reasoning or
business write in this lane. No provider key is used. No actual recordings or
raw transcripts are stored. The ordinary app and Render do not mount this router.

## Durable authority

- Backend authority owns a single monotonically increasing revision per
  authenticated login. It is keyed to both founder and existing cookie session,
  with a composite FK and forced PostgreSQL RLS on both.
- For each operation, the database locks founder, session, then authority,
  verifies session expiry/revocation, current permission epoch, exact session
  hash and durable revocation barrier, and queries a server-owned approval
  projection. Approval requires independently verified adult status, permitted
  purpose, short expiry, verified current case/scope revision and a unique grant
  identity. Neither an adult header nor a UI checkbox proves adult status.
- Start is intentional per-recording consent and accepts only one of three
  priority locales. It atomically replaces the previous turn using the expected
  current revision; its opaque token is returned once (not recoverable via
  status). Token and exactly confirmed text are bound by separate keyed HMACs
  (including founder, login, epoch and token), not stored in plaintext. Caller
  keeps it in live memory only, never LocalStorage, analytics or service worker.
- Server-only claim_asr advances once immediately before the *separately
  approved* transport sends a validated bounded clip. A lost/retried send cannot
  be claimed again. Provider completion needs the same current revision,
  locale and authority; otherwise discard it. A request already dispatched
  cannot be unsent; cancelling retires the result and prevents further dispatch.
- After validated ASR, complete_asr transitions to review. Transport would
  return only the draft for local editing, *after* successful completion,
  not to a model. Confirmation requires exact edited UTF-8 text and explicit
  affirmative review. consume accepts only that exact text one time. No
  inference, whitespace trimming, normalization or translation is silently
  substituted. Future reasoning must be separately approved and recheck the
  scope/epoch on dispatch and result. This component does not call it.
- Cancel with the exact current revision retires the token; cancelled,
  consumed, expired, and superseded rows scrub grant/scope/locale and HMACs.
  A denied current processing check also retires the pending turn. Reload reads
  status, discards prior local state, explicitly cancels the returned revision
  and requires a fresh start. Old retries receive 409; status returns only phase
  and revision, not a transcript or token.
- Every row has a short 180-second maximum lease, bounded further by approval
  and login expiry. A newer grant, scope revision or policy revision invalidates
  it. Future activated approval storage MUST increment/rotate its durable grant
  identity even if consent is later reinstated. An emergency stop must rotate
  affected approval generations on re-enable. This prevents an unobserved
  stop/regrant from resurrecting authority. No old grant ID may be reused.
- A failure after dispatch or consume is an uncertain external result, not a
  reason to retry the old authority or make a real record. Do not automatically
  commit order/payment/finance actions based on a transcript.

## Interface (private integration, currently unmounted)

All are POST (including status) to enforce cookie CSRF; exact HTTPS Origin and
server-verified cookie, no bearer, no user-supplied founder/session IDs. Start
and confirm require explicitly adult audience as an additional gate.

| Path under /v1/voice-session | Body | Result |
|---|---|---|
| /status | {} | revision, state |
| /start | expected_revision, locale, purpose: transcribe_this_recording, confirmed: true | revision, state, turn_token |
| /cancel | expected_revision | revision, state |
| /confirm | expected_revision, turn_token, transcript, confirmed: true | revision, state |

No content/token resurrection on status. No external upload/ASR/consume route
exists. Transport must call claim_asr and complete_asr internally, with
authorization immediately before actual dispatch; a cancelled completion
must not be returned to a browser. Consume is an internal one-use gate.
Separate adult TTS consent, bound to exactly the reviewed safe response, is a
future step, not implicitly granted by ASR/edited transcript confirmation.

## Release dependencies

Migration 0007_voice_session_authority depends on 0006_written_quotes_and_barriers.
Migration 0008_voice_purpose_approval depends on 0007_voice_session_authority.
Both require reconciliation with any separately developed migration lineage before
integration; Render pins 0006 in both bootstraps. Do not advance their pinned migration, grants,
configuration or install any router until separately reviewed activation. No
Render change was made. Non-superuser runtime SQL was verified only in a disposable
local PG16 instance, not in production.

Before any real activation:
1. The persistent approval projection now exists, remains empty by default, and
   the app database role can only read its own-session row. Operator issuance
   requires an opaque, trusted, current verified-adult evidence reference and an
   exact existing voice_transcription consent record; no actual adult verification
   service exists today. Generic voice consent updates now take a founder-exclusive
   lock and assign strict monotonic timestamps; reads hold the shared founder lock
   and require the exact latest consent ID/policy. Historical timestamp ties or
   future-dated consent fail closed. Withdrawing on any same-founder login or
   regranting never resurrects the old operator approval. Fresh operator issue
   rotates generation; existing owned venture scopes recheck case revision under
   lock, and an unsaved discovery is login-scoped only. Review actual control-plane
   role provisioning, evidence verification and expiry/revocation, never interpret a
   browser audience header as proof. No public issue/revoke/upload routes exist.
2. Confirm updated data-retention/erasure policy, remove expired authority
   metadata even when a login never returns (scoped cleanup job), and integrate
   deletion/erasure. A logout/epoch change blocks use immediately; the row is
   removed when its auth session is deleted, but a revoked/expired login does not
   automatically delete the row now. Rotate authority key and approval
   generations after DB restore to prevent reusing previously consumed grants.
3. Verify provider account approval and budget as in SPEECH_TRIAL.md; approve
   *actual founder speech* separately, including minimized metadata/cleaning,
   privacy and purpose; no retry or alternate provider. Current actual provider
   egress remains closed, and the synthetic harness does not approve public mic.
4. Test multi-worker production privacy/revocation and native mobile UX, exact
   edit/readback → explicit send → decision, including denied mic, timeout,
   permission loss, skip to typing, stop playback, privacy, real account switch,
   and all EN/TE/HI target devices. Test successful real provider speech only
   with separate consent/scope, not generic fixtures or unstated voice claims.

## Local proof

The opt-in test file test_voice_session_authority.py refuses to connect unless
RUN_VOICE_AUTHORITY_DB_TESTS=1 and both connection URLs point to the exact
loopback-only high-port disposable voice_authority_synthetic database, using
sahayak_app and postgres respectively. Default tests never need this database.
Use existing PG16/pgvector image with no host mount and synthetic test credentials
only; create a restricted runtime role before applying migration. The tests use
real separate PostgreSQL connections, actual cookie+CSRF authentication in an
isolated ASGI app, synthetic transcript strings and mock wire transport only.

The separate test_voice_purpose_approval.py additionally requires the disposable
database at 0008. It proves actual runtime SELECT-only RLS, founder-wide consent
withdrawal/regrant from a second authenticated login, the case owner/revision
boundary and a blocked claim after committed withdrawal. It uses synthetic adult
evidence references as operator fixtures; that does not attest real user age or
provider-account approval.
