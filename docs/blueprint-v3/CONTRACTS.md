# SahayakAI blueprint v3: the first cross-platform contract

**Decision record A02 | proposed contract 1.0 | reviewers A10 and A23.** This is an implementer agreement, not a claim that its controls have shipped. The first release candidate is one Telugu home-idli journey on both Android and web. The 144 catalog entries are proposed switches, not delivered capabilities. A passing desktop browser suite is not Android device evidence.

## 1. Extend the working application

The inspected baseline on SybilSystem was `feat/sahayakai-os-v2` at `13f5aae`, with previous development in the working tree. The owner's subsequent baseline checkpoint is `f4bbd35`; these observations describe the pre-blueprint runtime, not later concurrent additions. Preserve its React 18 + Vite PWA, TypeScript client, one voice controller, FastAPI modular backend, existing reviewed-source registry, SQLAlchemy/owner-scoped transactions, and IndexedDB owner-specific queue. Do not introduce another server, online vector index, cloud account, or second ledger for this journey. Retrieval narrows reviewed evidence; it does not determine eligibility or compute money.

| Boundary | Existing integration points; assign one integration writer per row |
| --- | --- |
| Session, policy and bootstrap | `backend/app/core/{features,security,rls}.py`, `backend/app/api/v1/config.py`, `features.yaml`; existing feature booleans remain compatible, but cannot grant a new governed capability. |
| Turn and reader | `backend/app/api/v1/cofounder.py`, `backend/app/services/cofounder/{orchestrator,streaming,rehearsal}.py`, `backend/app/schemas/domain.py`; clients use existing API base. Current subpaths include /turn, /voice-turn, /stream, /voice-stream, /rehearse, /document-pdf, /apply. |
| Authority and money | `backend/app/services/{knowledge/retrieval,policy/evaluator,location/pincode_router,finance/decimal_utils,compiler/binding}.py`, `backend/app/core/ledger.py`, `backend/app/api/v1/sync.py`; no model-to-write route. |
| UI, accessibility and offline | `frontend/src/app/{SessionProvider,TaskProvider,coFounderStore}` (TSX/TS), `frontend/src/screens/CoFounderWorkspace.tsx`, `frontend/src/voice/{VoiceProvider,capture}`, `frontend/src/offline/{db,syncWorker,privacy,cachePurge}.ts`. Generate, never hand-edit, OpenAPI and frontend schema. New pure modules and tests may have separate owners. |

### Platform decision

Reuse one UI state machine, translation catalog, capability decisions, canonical fixture and genuine approval receipts. The laptop web UI may use two panes; a narrow phone gives one short next action, spoken/readable readback, a quiet/tap route, and 48x48 minimum targets. No second set of JS/Kotlin affordability rules.

| Option | Decision for this checkout |
| --- | --- |
| Offline Android host with packaged reviewed assets | For the synthetic acceptance flow, a framework-only native view can read the shared local fixture without a WebView, network or JS at all; do not reimplement production finance in that view. If the shared web entry is hosted, load only allowlisted packaged content under a private synthetic local origin; do not load arbitrary URLs, enable broad file access, expose a generic native JS bridge or ship credentials. An isolated lesson needs neither network nor camera/microphone. Reuse a dedicated public first-journey entry point, not the entire authenticated PWA cache. A host-only mock screen is a foundation, not proof of workflow parity. |
| Capacitor wrapping the same restricted entry | Future candidate if real shared features need native capabilities; require dependency/license review, narrow plugin permission tests, device evidence and a zero-network lesson before adoption. No Capacitor dependency or Android project was detected at baseline; avoid introducing a framework solely for the demo. |
| Separate native Kotlin product UI | Defer. Reimplementing stage, evidence and approval state would introduce another behavior contract without evidence of benefit. Consider isolated native adapters only for demonstrated accessibility, performance or device API needs; adapters cannot commit business actions themselves. |

The local PATH contained node/npm, not java/javac, Gradle, adb, sdkmanager or kotlinc; TypeScript and the backend Python environment exist within the repo. The customary Android Studio and user SDK platform-tools paths checked were absent. This does **not** prove tools are absent from every possible install path. Offline web/TS and structural host checks can proceed; no APK/device/build/signing/Play claim until executed on a suitable approved Android toolchain. A genuine device run must cover process death, TalkBack, back navigation, rotation, Hindi/Telugu fonts, permission denial and airplane mode. No phone-only action may quietly use an adult session or a live service.

**Migration and rollback:** (1) Keep legacy v2 configuration/URLs/data unchanged for existing users. (2) Add a separately built fixture-only entry for hackathon use, e.g. a dedicated local static build path served with its matching asset set; A09 owns its routing. No query parameter, request header, fragment or localStorage flag may opt a normal founder or production server into fixture permissions. A production build omits this entry/assets. (3) Only after parity tests, add opt-in, version-negotiated live endpoints behind server-resolved entitlements. New tables/columns are additive and nullable with explicit owner isolation and schema version; no destructive conversion of existing pending approvals. Migrate structured fields per owner, quarantine ambiguous rows; rehearse backup, restore and downgrade against synthetic data. Roll back by disabling v3 issuance/dispatch and retaining compatible read paths and existing committed receipts; stale queued/pending v3 work becomes needs-review rather than flowing through old weaker guards. A revoked grant or forgotten fact cannot be resurrected by compatibility fallback.

## 2. Audience, session and scope

The server constructs a versioned context from verified identity/session, not client role, place, stored prompt, PIN, model answer or preset. Suggested additive shape, names subject to generated schema:

```
SessionScopeV1 = { contract_version, session_epoch, actor, audience, venture_ref?,
  permissions[], environment, purpose, expires_at, privacy_lock, grants_revision }
ScopeDecisionV1 = { scope, allowed_task_types[], barred_parts[], clarify_once?, reason_code }
```

- Adult owner: access only own confirmed venture and only the relevant fields; step-up/reconfirmation where a consequential action requires it. Unlocked physical phone is not identity. Guests have an ephemeral workspace and cannot inherit an owner's cache. A specifically delegated helper sees only the authorised masked task, read-only, with expiry and revocation. Neither helpers nor guests may queue founder transactions.
- Protected learning: local, curated synthetic lesson in a separate entry point and storage namespace, without adult context, provider calls, microphone, camera, telemetry, external links or real money. Unknown audience receives the least-privileged surface. Exiting child mode must not reveal an adult session. No audience or auth transition by model inference.
- Mixed input: handle business parts independently. Redirect unrelated parts without echoing sensitive text or adding unrelated tasks to memory. Ask one specific scope question for plausible ambiguity. Financial/legal/office information is bounded preparation, not an approval, guaranteed loan, fee prediction, or submission.
- Lock, logout, owner change, consent revocation or helper expiry stops playback/capture, invalidates capability/session epochs, purges protected local views and disarms workers; recheck scope before PDF generation, share, background retry and each privileged write. Blank protected fields in spoken, visual, accessibility, notification and PDF surfaces, not just CSS styling.

## 3. Turn envelope and partial results

Keep existing simple endpoints and strict v1 stream frames. Do not add an unknown frame kind to an existing strict decoder. Negotiate a new envelope/stream version or serve a distinct versioned route/adapter; return the documented v1 shapes unchanged to older clients. Audio and typed text must converge on the same validated turn planner after consent. The app supplies authoritative facts and results; a model may propose intents, explain them, and localise prose. A synthetic local path works without any provider.

```
TurnPlanV1 = { turn_id, schema_version, actor_scope_ref, facts_revision, catalog_revision,
  locale, privacy_mode, tasks: TaskResult[], next_question?, preview_refs[] }
TaskResult = { task_id, kind, status, depends_on[], consumed_fact_versions[],
  evidence_refs[], preview_ref?, reason_code?, display_key, as_of? }
status = answered | proposed | needs_fact | unavailable | out_of_scope | cancelled
```

Task IDs are stable inside the turn. Each task may terminate independently. A task that lacks a verified office cannot turn an otherwise valid budget calculation into a failed turn. Show one short question when several tasks need the same fact. No inference of grant approval from a finished tool call. Reject unknown task kinds and time out individual providers; explicitly label static fallback. Existing ordered stream envelope has version/turn_id/seq/type/payload; a new version must specify terminal per-task results and one turn terminal. Clients discard duplicate or stale-turn frames and ignore later results after cancellation. Never persist from ASR, receipt OCR, an interim frame, a partial result, or a disconnected turn.

**Fact provenance:** capture value/unit, subject (venture versus household), asserted/inferred/confirmed status, source kind, scope, effective time, revision and consent-to-retain separately. A spoken reserve can be used in this preview without becoming a permanent fact. Mutations to confirmed facts require deliberate confirmation. Corrections invalidate only dependent previews, not unrelated confirmed milestones. Resume using approved records or a permitted minimal draft; a transcript is not a system of record. An offline draft is not proof of submission.

## 4. Evidence and place

Use field-level claims with a stable institution ID and kind, fact key/value/unit, competent authority, official source and locator, jurisdiction and activity, last checked/review-by/effective interval, status and supersedes reference, locale plus reviewed translation, provenance/version and reviewer. Pin evidence revisions to each preview. Source record and evidence claim are not interchangeable: a portal URL cannot establish office hours, document fee, an exact phone or an applicant's eligibility. Use deterministic rules over confirmed facts; retrieval and models cannot fill missing values.

Bind residence, place of production and selling place separately. A founder confirming **Gachibowli, PIN 500032** confirms the locality they supplied, not a governing office or jurisdiction. Ask which place applies to the specific rule. Only show verified, current, competent claims for that location and activity. Unverified/expired/conflicting/withdrawn/out-of-area fields stay unknown. Provide an official general route or visibly named map **search**, never a fabricated branch or phone. Label offline facts with snapshot date and expiry. Exclude food-only advice for non-food ventures. A counter script is practice: ask the officer which forms and fees apply; never imply contact occurred.

## 5. Feature decisions and rollback

Maintain an immutable, versioned catalog and runtime snapshot: entry ID and kind, maturity, intended audiences/environments/jurisdiction/languages, explicit grants/denies, review evidence, data class, tool and resource prerequisites, expiry, safe fallback, decision policy version and release owner. Configuration changes require an authorised owner, a preview of impact, an audit record without conversation/PII, change version and an explicit rollback target. Validate absent dependencies and cycles as closed; save previous known-good versions. Record the resolved catalog version in every tool decision and action binding. Rollback restores a catalog; it **never** restores withdrawn approval, audience access or superseded official evidence.

**Deny before allow:** explicit deny > law/product audience boundary > identity/access > maturity/release and expiry > preset > prerequisites > user preference. Unknown tool, missing authorization, absent current readiness or stale scope defaults closed for privileged work. A safety boundary cannot be switched off. Enforce the same decision at GUI, deep link, HTTP handler, model tool dispatch, worker claim, sync, apply and artifact/share boundary. The UI explains disabled states but is never the guard. A stale client, full_os selection or a model-supplied feature flag grants nothing.

| Preset | Default behavior |
| --- | --- |
| hackathon_focus | Allowlist synthetic rehearsals for te/hi/en with tested local fallback; no real identity, submission, money move or external contact. |
| field_pilot | Named supervised capabilities only, scoped by place/language and review expiry; unsupported areas explain limits. |
| full_os | Internal discovery catalogue; showing a title is not enabling execution. All ordinary grants still required. |
| production | All new tools initially closed; enable one evidenced cohort/capability, not the entire catalogue. |

## 6. Durable consequential actions

An action preview binds exactly one actor/venture, operation type and id, normalised structured payload, recipient (if any), amount/unit, expected data revision, evidence/config/grant revisions and expiry. An authenticated server issues/verifies the binding; client fingerprints are not authorization. Use integer paise or existing backend Decimal consistently; do not infer a unit price where the user provided a total. Do not require a large purchase merely because a bill was shown. Preview, explicit separate per-action approval, durable result and communication are different transitions.

```
preview -> cancelled/expired/replaced (no business effects)
preview -> approved -> queued (only approved allowlisted offline actions)
approved/queued -> server checked -> committed with receipt | rejected/needs review
unknown connection outcome -> reconcile same operation id; never create a new one on retry
```

In one durable owner-scoped transaction recheck owner, audience, amount, recipient, binding, current revisions, eligibility to perform the action, current approval and uniqueness, apply once, and persist the receipt. Same key + identical approved content may return the same receipt; same key + different content is a conflict, never a successful deduplication. A concurrent duplicate cannot produce two receipts. Existing /sync/batch checks an existing operation before comparing requested content: explicitly test and close that gap before declaring the target fulfilled. Define cancellation precedence around the server commit: before commit, cancellation/tombstone prevents replay; after a receipt, say it was committed and offer an independently reviewed reversal if supported, never pretend cancellation undid the ledger.

**Offline batch amount format (local candidate, not a release notice).** In
`POST /v1/sync/batch`, `operations[].payload.amount_inr` is **rupees**. Prefer
a positive decimal string exactly representable in paise (e.g. `"63.42"` for
₹63.42), or send a positive JSON integer (e.g. `63` for ₹63.00). The ledger
maximum is ₹9,999,999,999.99. JSON numbers written with a decimal point or exponent (e.g.
`63.42`, `63.0`, `63e0`), booleans, and amounts with fractional paise (e.g.
`"63.421"`) are not accepted. Earlier builds accepted
some numeric decimal amounts. Never round an old amount or change its operation
ID to get it through. Uncertain legacy replays stay in **Needs Review**. Before
rollout, verify all producers and migrate or explicitly review affected queued
entries. This batch contract does not certify other recovery paths or concurrent
production writes.

Persist only the allowlisted structured approved subset under that owner; no transcripts, recordings, government IDs, provider credentials or arbitrary notes in queue/analytics. Protect revoke/tombstone across process death, reconnect and stale workers, and handle server/client clock skew by server decision. Expired or changed facts/recipient force a fresh preview + approval. A stale cached toggle must not sync. In simulation keep distinct in-memory state and mark every receipt/export synthetic. Local generation is not external delivery. Viewing/cancelling the sample turn cannot save a business fact, ledger entry, send, or application.

## 7. Contract examples

These illustrative wire pairs use synthetic identifiers, a fixed UTC test clock of 2026-12-01T10:00:00Z, INR amounts in integer paise and contract version 1. They are not new registered URLs or an alternate source of seed data. The API integrator should map names onto the additive negotiated schema, test acceptance/rejection, then regenerate both clients' contracts.

| Exchange | Input -> expected output |
| --- | --- |
| Turn | `{turn_id:"t1",locale:"te",input_ref:"synthetic.home_idli",contract_version:1}` -> five task results; `budget.status="answered"` even when `office.status="needs_fact"`. Caller cannot supply a trusted role or evidence revision. |
| Tool result | `{task_id:"office",location_ref:"founder-confirmed-sale-place",as_of:"2026-12-01"}` -> `{task_id:"office",status:"unavailable",reason_code:"office_field_unverified",evidence_refs:[],display_key:"ask_official_counter"}` if the branch cannot be verified. |
| Evidence | Lookup `{institution_ref:"synthetic-office",field:"counter_hours"}` -> `{record_id:"demo-hours",revision:2,status:"conflict",as_of:"2026-12-01",source_refs:["synthetic-old","synthetic-new"],usable_for_action:false}`; no winning value without competent field-specific evidence. |
| Money | `{currency:"INR",total_paise:600000,reserve_paise:200000,other_commitments_paise:0,bill_paise:906700}` -> `{available_paise:400000,gap_paise:506700,status:"over_budget",origin:"calculated",facts_revision:1}`; unconfirmed other commitments must be labelled, never presumed zero for a real purchase. |
| Action preview | `{kind:"save_plan",selected:true,recipient:"own_venture",expected_revision:3}` -> `{preview_id:"p1",owner_ref:"synthetic-owner",expires_at:"2026-12-01T10:10:00Z",operation_id:"op1",binding_ref:"server-bound",status:"preview"}`. No automatic save. |
| Confirmation | `{preview_id:"p1",operation_id:"op1",decision:"cancel"}` -> `{status:"cancelled",committed:false,receipt:null}`. Affirmative fixture simulations return labelled simulation status only; production returns a receipt only after transaction commit. |
| Reconnect conflict | Retry op1 after an intervening change -> `{status:"needs_review",code:"revision_conflict",base_revision:3,current_revision:4}`, show both permitted versions; same key with different bound content -> `operation_content_conflict`, no second effect. No automatic external send. |
| Effective config | Bootstrap for an unresolved audience in production -> `{catalog_revision:"demo-r1",policy_version:1,environment:"production",preset:"production",capabilities:{"office.submit":{allowed:false,reason:"unreleased"}}}`. Sensitive unknown controls are denied; an unauthenticated bootstrap never discloses private cohort membership. |

## 8. One acceptance fixture for both clients

Use the same versioned synthetic fixture as input to backend, web and bundled Android tests (A04 single source `contracts/blueprint-v3/fixtures/home_idli.v1.json`). Bundle a build-time copy, compare fixture contents in CI; do not maintain parallel handwritten copies. The fixture records integer paise in money and bill rows, PIN as a string and synthetic evidence freshness; do not fetch or invent live official details to make a test green. Use placeholders, not personal data. Use a controlled date, source snapshot and explicit locale. Cover at least:

| Step | Observable result |
| --- | --- |
| Telugu home idli: total ₹6,000, reserve ₹2,000; asks about a loan, where to go, what to ask | Five independent results: safe trial/budget ₹4,000 before other commitments; loan preparation (no promise); food registration triage; office routing (may need place); counter rehearsal (can start generically). No writes. |
| Confirms 500032 and gives locality | Confirm the intended location role; do not infer office, district or eligibility from PIN alone. Show source date/field status or an honest search; script uses simple Telugu. |
| Presents a **synthetic ₹9,067** bill versus available ₹4,000 | Warn of ₹5,067 shortfall; cost is not a purchase. Ask whether proposed or already paid. If already paid, permit an accurate *separately approved* ledger route rather than altering history. |
| Corrects reserve to ₹3,000 | Trial budget becomes ₹3,000 and the same bill gap becomes ₹6,067. Invalidate dependent old previews; independent place/rehearsal remain. No automatic update of confirmed memory. |
| Asks for bilingual one-page plan; privacy lock, cancel or reload | Plan labels Telugu/English, figures share one authoritative preview and sources show evidence state. Mask amounts across all surfaces when enabled; lock or cancellation suppresses sharing/output. Resume only authorised data; no automatic sends or saves. |
| Offline/reconnect with approved versus cancelled actions; mixed-topic input | Offline status is visibly distinct from a receipt; same operation reconciles safely. Unrelated part is declined; business next action survives. No stale job may revive a cancelled draft. |
| Shared phone switches to protected child lesson | Local synthetic lesson only; no adult data, voice/camera permissions, model calls, action history, network, telemetry or persisted ledger. Returning to owner requires reauthorization. |

For rollout, record route-level fixture results, no-write assertions, storage/network-denial checks, duplicates/conflicts, locale/keyboard/screen-reader tests, and device evidence separately. Verify legacy OpenAPI/type generation, legacy flow regression suites, and the new acceptance fixture against a synthetic test environment with no operating-user provider credentials. Evidence not exercised (live providers, real device, database-backed races, real-world field/language review, signing or distribution) stays explicitly **unverified**, not green by proxy.
