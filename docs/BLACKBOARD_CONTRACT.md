# SahayakAI v2: Blackboard contract

Status: Wave 0 freeze for implementation on local branch `feat/sahayakai-os-v2`. Baseline at audit: `13f5aae`. This specification is not a claim that the new routes or gates already run. The release lead arbitrates cross-lane changes before an incompatible edit.

## Baseline and sequencing

The existing API describes 71 paths at the audit baseline, with 19 backend test modules, 17 Vitest test files and 12 Playwright spec files. These are inventory counts, not results. The four existing Co-Founder routes, three built-in playbooks, PIN routing, Decimal finance, PDF, language packs and owner-scoped offline storage are starting points, not code to replace wholesale. The audio capture already exposes time-domain RMS through one microphone stream; visuals and optional VAD build on it, not a second microphone.

1. Freeze wire contracts, ownership and acceptance gates before production code.
2. Implement read-only streaming and rehearsal, policy/location, finance/PDF and opt-in provider or integration adapters. Gate backend compatibility before wiring the UI.
3. Build the voice-first interface, offline recovery and launcher actions against the generated API. Test real entry points at both viewports.
4. Run release gates and independent reviews; disclose live-provider, device, field-research and integration checks that could not be verified.

## Existing routes are stable

Keep these requests, replies, authorization, cancellation behavior, and semantics backward compatible, without new required fields:

| Method and path | Preserve |
| --- | --- |
| POST `/v1/cofounder/turn` | JSON `CoFounderTurnRequest` → `CoFounderTurnResponse`; same intent literals and proposal shape |
| POST `/v1/cofounder/voice-turn` | Existing multipart recording and optional context, JSON `CoFounderTurnResponse` |
| POST `/v1/cofounder/apply` | Existing explicit approval and authenticated persistence policy; verify exact preview/revision before saving |
| POST `/v1/cofounder/document-pdf` | Existing `CoFounderDocumentPdfRequest`, PDF media type, binary attachment, and failure statuses |

Never apply an action based on a streaming request, a rendered tick, a demo tap, or a network retry. An interactive profit change is a new server Decimal preview and must not reuse a stale approval or be saved automatically. Do not replace existing legacy expense/Entry Sheet handling with a second general chat listener.

## Streaming, version 1

### HTTP and schemas

`POST /v1/cofounder/stream` accepts JSON `CoFounderStreamRequest`, which extends `CoFounderTurnRequest` by precisely `hide_amounts: bool = False`. The inherited fields are:

| Name | Pydantic type and bounds |
| --- | --- |
| `message` | `str`, length 1–1000, required |
| `language_code` | existing `SupportedLanguageCode = "te"`; guarantee parity for Telugu, Hindi and English; retain legacy beta handling |
| `founder_context` | `CoFounderContextInput | None = None` |
| `history` | `list[CoFounderHistoryTurn]`, default empty, max 12 turns. Same effective history cap as the text orchestrator; redact before creating provider input. |
| `active_business` | `CoFounderActiveBusinessInput | None = None` |

Use the existing optional-founder, model-selection and language dependencies; preserve auth errors and rate-limit behavior without adding a bypass. Maintain a named per-route limit matching `/turn` (40 in the existing dependency). For validation/auth/rate-limit errors before headers, return regular FastAPI JSON errors. HTTP success is `200 text/event-stream; charset=utf-8`, with `Cache-Control: no-store`. Register the event DTOs in generated OpenAPI components and document the media type; the framed response is not a JSON array. The frontend connects via `fetch` POST with existing optional Authorization/model headers, `Accept: text/event-stream` and an `AbortSignal`; native EventSource cannot send this request body and headers.

Define `CoFounderStreamEvent` as a Pydantic discriminated union on `type`; each record has `version: Literal[1] = 1`, `turn_id: str` (one generated opaque ID, not a founder ID), `seq: int` (starts at 1, increases by one for each emitted event), literal `type`, and the corresponding typed `payload` below. Model types in generated TS must match this union, not an unconstrained record.

| Type | Payload |
| --- | --- |
| `stage_update` | `stage: Literal["received","routing","verifying","ready"]`. Generic progress only. |
| `tool_start` | `tool: CoFounderStreamTool`, where that literal union is `"location" | "economics" | "schemes" | "playbook" | "document"`. |
| `tool_result` | Same `tool`; `status: Literal["ok","skipped","unavailable"]`. No raw outputs, prompt, or counterparty response. |
| `assistant_delta` | `text: str`, nonempty; only checked, localized user-facing copy, preferably approved deterministic copy or buffered content after validation. Never token-stream bare model output. |
| `final_turn` | `turn: CoFounderTurnResponse | None = None`, `error: CoFounderStreamError | None = None`, `proposals: list[CoFounderProposal] = []`, `founder_case: FounderCaseV1 | None = None`. Exactly one of `turn` or `error`. On error do not include proposals or case information. Legacy-compatible `turn.proposal` is the primary card; `proposals` contains ordered secondary cards, excluding the primary by ID. |

`CoFounderStreamError` is `{code: Literal["turn_failed","timed_out"], retryable: bool}`, deliberately without free text or original exception. Client maps code to a localized message.

`FounderCaseV1` is a bounded **response** read model. It does not accept trusted financial claims, inferred eligibility, prior raw turns, or identity from the client.

| Member | Type |
| --- | --- |
| `version` | `Literal[1] = 1` |
| `business_key` | `str | None = None`, at most 64 chars |
| `workflow_stage` | existing `CoFounderWorkflowStage` |
| `completed_stages` | `list[CoFounderWorkflowStage]`, default empty, unique, maximum 5 |
| `pincode` | `str | None = None`; only confirmed/entered six-digit Indian PIN, not inferred from a country or state default |
| `state` | `str | None = None`; at most 80 chars, null if unknown |
| `area_type` | `AreaType | None = None`; null if unknown, not silently metro |
| `area_source` | `Literal["curated_pin","postal_directory","user_reported","unknown"] = "unknown"` |

When no source supports geography, do not use the legacy schema defaults `Telangana` or `metro` as affirmative evidence. Treat curated PIN metadata as a referral/routing hint, not an eligibility finding; one PIN may cover differing settlement types. Do not make provider or postal calls for the sole purpose of enriching a cancelled turn. Compound work uses dependencies in order (e.g., location evidence before jurisdiction, verified Decimal inputs before threshold advice). De-duplicate tool/intent results, bound the plan to the five approved tools, and use no irreversible tools. Rich owner-scoped context is assembled from existing founder/profile/pricing state, not a new raw-transcript store.

### Framing examples

UTF-8 SSE. Every frame ends with a blank line; `event` matches JSON `type`; `id` is `{turn_id}:{seq}`. Payload fields may use defaults as defined above; the sample includes all terminal fields. These are sample protocol messages, not a description of the recommendation for a real founder.

~~~text
id: sample-1:1
event: stage_update
data: {"version":1,"turn_id":"sample-1","seq":1,"type":"stage_update","payload":{"stage":"routing"}}

id: sample-1:2
event: tool_start
data: {"version":1,"turn_id":"sample-1","seq":2,"type":"tool_start","payload":{"tool":"location"}}

id: sample-1:3
event: tool_result
data: {"version":1,"turn_id":"sample-1","seq":3,"type":"tool_result","payload":{"tool":"location","status":"ok"}}

id: sample-1:4
event: assistant_delta
data: {"version":1,"turn_id":"sample-1","seq":4,"type":"assistant_delta","payload":{"text":"మీ ప్రాంతానికి దగ్గరలోని సహాయ కేంద్రాలను చూశాను."}}

id: sample-1:5
event: final_turn
data: {"version":1,"turn_id":"sample-1","seq":5,"type":"final_turn","payload":{"turn":{"turn_id":"sample-1","transcript":"","language_code":"te","intent":"locate_office","assistant_reply":"మీ ప్రాంతానికి దగ్గరలోని సహాయ కేంద్రాలను చూశాను.","spoken_reply":"మీ ప్రాంతానికి దగ్గరలోని సహాయ కేంద్రాలను చూశాను.","proposal":null,"next_suggestions":[],"provider":"mock","workflow_stage":"S4_PAPERWORK_OFFICE","completed_stages":[],"resolved_state":"Telangana","resolved_pincode":"500020","resolved_area_type":"metro"},"error":null,"proposals":[],"founder_case":{"version":1,"business_key":null,"workflow_stage":"S4_PAPERWORK_OFFICE","completed_stages":[],"pincode":"500020","state":"Telangana","area_type":"metro","area_source":"curated_pin"}}}

~~~

On post-headers timeout or exception, send one safe terminal envelope if transport still works, e.g. `{"version":1,"turn_id":"sample-1","seq":2,"type":"final_turn","payload":{"turn":null,"error":{"code":"timed_out","retryable":true},"proposals":[],"founder_case":null}}`; exactly one terminal event for a normally delivered stream and none guaranteed on connection loss. No event is emitted after terminal. If needed, use SSE heartbeat comments, not a sixth JSON event type. Do not invent progress for tools that did not run. Negation takes precedence over model, network/location lookup and money/proposal tools: only safe terminal cancellation content, zero draft and zero LLM calls.

Best effort on client abort or server-detected disconnect: cancel unfinished coroutine/provider work and release local stream resources. A provider or proxy may already have received or buffered a request and late disconnect detection is possible. Do not claim cancellation retracts a provider request, that a frame was heard, or that transport provides exactly-once delivery. The stream cannot persist venture, ledger, document, or external submission state regardless of disconnect; minimal privacy-safe run metrics are distinct from application data. No replay/automatic switch to legacy after ambiguous completion; transport retry requires a new explicit user action. Ignore late data after abort/lock or when it belongs to a stale client request generation. Buffer split UTF-8 and multi-line frame data; parse/validate before display, finish once, and show a clear retry state on truncated/non-terminal delivery.

## Three-step counter rehearsal

`POST /v1/cofounder/rehearse` consumes `CoFounderRehearsalRequest` and returns `CoFounderRehearsalResponse`. Use the same language and optional founder scope as text. It is a deterministic simulation, not a lender/office contact or application. The caller explicitly advances one step at a time with spoken or typed input; step state is local to the rehearsal rather than a persisted visit/case. Do not solicit identity digits. Do not announce eligibility, sanctions, or approval; present a real next step outside the practice loop without promising outcomes.

| Request member | Type |
| --- | --- |
| `language_code` | `SupportedLanguageCode = "te"` |
| `role` | `Literal["bank","block_nrlm","csc"]` |
| `step` | `Literal[1,2,3]` |
| `founder_context` | `CoFounderContextInput | None = None` |
| `active_business` | `CoFounderActiveBusinessInput | None = None` |
| `utterance` | `str | None = None`, max 1000 chars, redact before use; do not echo |
| `hide_amounts` | `bool = False` |

The response contains `turn_id: str`, the same `role` and `step`, localized `prompt: str`, `coaching_tip: str`, `anti_scam_tip: str`, `complete: bool` and `next_step: Literal[1,2,3] | None`. Step 1: state the purpose; step 2: practice what to ask/bring; step 3: confirm next step and warning signs, then `complete=true,next_step=null`. Steps 1/2 return `complete=false,next_step=2/3`. A negation stops the rehearsal safely, with `complete=true,next_step=null` and a localized stop message, no side effects. First step example:

~~~json
{"language_code":"en","role":"bank","step":1,"active_business":{"business_key":"home_tiffin"},"hide_amounts":true}
~~~

~~~json
{"turn_id":"sample-r1","role":"bank","step":1,"prompt":"Tell me what you sell and what help you need.","coaching_tip":"Start with one sentence about your business.","anti_scam_tip":"Never share your OTP or pay anyone who promises a guaranteed loan.","complete":false,"next_step":2}
~~~

## Integration boundary

Use modular, typed adapters under `backend/app/services/integrations/` and existing gateway interfaces for voice. The result envelope is `IntegrationAdapterResult[T]`: `mode: Literal["sandbox","live"]`, `operation: Literal["voice_recognize","voice_synthesize","ondc_catalog_draft","upi_receipt_parse","jansamarth_prep","udyam_prep"]`, `status: Literal["not_configured","draft","prepared","completed","unavailable"]`, `warnings: list[str]` default empty, `payload: T | None = None`. Provider implementations own operation-specific schemas and return redacted results. No new public integration URL is implied by this internal envelope.

ONDC is a local catalog draft, never an advertised submission or a validated catalog without evidence. UPI/SMS parsing is an attributed draft, not accounting truth or a payment. JanSamarth/Udyam is a user handoff, not filing. Plainly label mock providers and unavailable features. Only report a mode as live when the configured adapter actually executed the stated operation; initialization or presence of credentials alone proves nothing. The existing `/qa` gate remains non-production; Arena summaries can report aggregate latency/error/circuit state, never raw request, user content, secrets, guessed cost, or provider errors that may echo inputs. No third-party submissions or real payment actions are authorized by this contract.

~~~json
{"mode":"sandbox","operation":"ondc_catalog_draft","status":"draft","warnings":["Local draft only. Not submitted."],"payload":null}
~~~

## Privacy and UX constraints

- Apply existing government-identifier redaction at input boundaries, before prompts, logs, persistence, PDFs and user-facing content. Accept synthetic QA fixtures only. Mask personal identifiers in unstructured text and reject unsupported private request fields. Pincode and verified public office helplines are distinct and may be shown in their appropriate structured fields; this does not allow personal numbers. Never invent contact information. Keep paused PMEGP status and never issue FSSAI advice to non-food categories.
- `hide_amounts=true` for new routes is a server response mode as well as a frontend UX mode: omit financial proposals, never send raw transcript, use fixed localized nonnumeric reply/suggestions if content cannot be safely masked, and emit no amount-bearing deltas. Founder case contains no figures. On all legacy or cached flows enforce `hideAmounts` before paint, TTS/playback, aria labels, clipboard, WhatsApp/share links, Canvas/poster export, rehearsal, and PDF initiation. Do not just blur or CSS-hide source value markup. Do not enqueue hidden export actions. PIN lock and owner changes abort in-flight network/audio, clear display transient state/object URLs, and never cross owner boundaries. Do not replay stale suggestions or clips after unlocking.
- Preserve idempotent offline mutation identifiers for approved work. Reconnect can reconcile already-approved records; it cannot silently apply a draft, re-run a stream, replay stale earnings, or retry a private export. The service worker must not cache personalized streaming/API/PDF responses.
- Maintain a single microphone owner and clear pending/released states; legacy VoiceDock is confined to the explicit expense/money safety flow. User may barge in to stop local playback and keep typed/upload fallbacks. Show one clear next action, a labeled voice affordance and textual alternative. Use minimum 48×48 CSS px controls, readable localized labels, sufficient contrast with reduced motion, no clipping at 360×800 and 1440×900, and no color-only messaging. Demo content explicitly says example; click does not mutate real accounts.
- Preserve Decimal strings for money at the wire boundary; no JavaScript/float arithmetic may present an unverified ledger/profit amount. Use deterministic calculation, zero/fraction/negative boundary tests and approval/preview hash checks. A labelled illustrative split must not be represented as actual savings. Keep the finance kernel stdlib-only.
- PDF generation uses printable output, bounded localized text, Indic font shaping when valid bundled/detected fonts and shaping support are available, and a legible truthful ASCII fallback when not. Do not claim bilingual shaping tests ran without an actual rendering check; preserve identifier redaction in both paths.

### Mandatory cross-cutting UX regressions

- Navigate directly to `/qa` with a locked session: the PIN lock takes priority over the QA view. For unlocked non-production QA, use synthetic fixtures and assert that no personal identifiers, real founder data, or raw provider inputs appear. Production QA gating remains in force.
- Deny microphone permission or simulate a missing recording API: audio upload and typed alternatives remain discoverable and usable. An unavailable microphone never leaves the primary action spinner stuck.
- Feed a suggestion containing human-entered amounts, identifier-like strings, or internal tokens through both stream and legacy fixtures. Sanitize every rendered chip, its accessible label, and the text dispatched on tap. Do not resurrect muted chips from cache or speech playback.
- With `prefers-reduced-motion: reduce`, test the journey drawer, auto-scroll, and orb: no forced smooth scroll, unnecessary spring motion, or loss of focus. At 360×800, a locked or error state cannot crowd out the exit and fallback actions.

## Ownership and verification

| Lane | Exclusive write scope and obligations |
| --- | --- |
| Release lead | Arbitration, Wave 0 dossiers/contract with their named authors, reconciliation and release findings. No concurrent edits in a file held by another lane. |
| Schema steward | Sole product owner for `backend/app/schemas/domain.py`, `backend/openapi.json`, `frontend/src/api/schema.d.ts` and `frontend/src/api/client.ts`. All wire proposals converge here; backend owns internals, frontend consumes reviewed generated contracts. |
| Policy/location | `policy_corpus/`, `backend/app/services/policy/`, `backend/app/services/location/`, and `backend/app/services/cofounder/playbooks.py` plus agreed adjacent playbook data. Document provenance/fallback. |
| Core backend | Co-Founder `orchestrator.py` and API route, `backend/app/services/docs/`, `backend/app/services/finance/`. No unilateral schema edits. Confirm safety before returning proposals. |
| Gateways/integrations | `backend/app/services/gateways/`, new `backend/app/services/integrations/`; obtain explicit file lease on `backend/app/api/v1/qa.py` for diagnostics. No existing live Gemini configuration changes. |
| UI | `frontend/src/components/`, `frontend/src/screens/`, `frontend/src/styles/`, `frontend/src/i18n/`. |
| Voice/offline | `frontend/src/voice/`, `frontend/src/offline/`, `frontend/src/app/`, `frontend/src/App.tsx` and service-worker configuration only under explicit lease. |
| QA/judges | `backend/tests/`, `frontend/src/__tests__/`, `frontend/e2e/`, Playwright config under agreed lock. Judges report findings; designated code owners fix them. Defensive test fixtures only. |

The authoritative boundary is FastAPI + Pydantic; regenerate OpenAPI using `backend/scripts/export_openapi.py` then regenerate TypeScript using `npm run generate:api`. Never hand-edit generated files. If additional manifest or lockfile updates are needed, coordinate one writer per file and review the complete dependency and licensing change.

Use an isolated project copy that does not carry any `.env` (the stock settings class will read root/current dotenv even when provider env overrides are set), with mock provider and synthetic data defaults. Do not run live services or test modes that reach production unless separately authorized. Record exact command, exit status and count; approval blocked, skipped tests and unavailable browsers are not passes.

| Gate | Required check |
| --- | --- |
| Backend | `uv run pytest -q` in backend. Preserve A09/A16/A21, all-language negation, orphan-draft checks, priority/readability, structured evidence, amount boundaries, generated PDF bytes and existing route contracts. |
| API | Generate backend OpenAPI then `uv run python scripts/export_openapi.py --check`. Validate DTO snapshots/SSE media type and per-event exact shape, order, terminal/error, split Unicode frames, masking, timeouts and client abort. |
| TS | `npm run generate:api` in frontend and show no drift when regenerated; matching hand-written API client only where transports require it. |
| Frontend | `npm test` and `npm run build`. Observe actual masking, accessibility/focus restoration, voice cancellation, single-flight, rehearsal, fallback and offline state. |
| Playwright | `npm run e2e` where browsers are available, on 360×800 and 1440×900, te/hi/en; assert no clipping/overflow, state changes, no stale caption or lock leakage, and UI actions functional. Synthetic audio does not prove recognition on a low-end handset or native-language usability. |
| Worktree | `git status --short` (metadata only) and narrowly scoped diff/whitespace checks. No staged changes, secret reads or temporary artifact clutter. Report exactly what remains unverified and integration modes. |

Source anchors: `AGENTS.md`; `backend/app/api/v1/cofounder.py`; `backend/app/schemas/domain.py`; `backend/openapi.json`; `backend/scripts/export_openapi.py`; `frontend/src/api/client.ts`; `frontend/src/voice/capture.ts`; `frontend/src/app/coFounderStore.ts`; `frontend/src/offline/`; `frontend/package.json`; and the user-approved v2 charter. External research decisions belong in `docs/RESEARCH_DOSSIER.md`.


## Addendum: spoken compound turns and masked PDF exporter

Voice is a primary entry point, not a post-processing simulation. POST `/v1/cofounder/voice-stream` accepts multipart `file`, `language_code="te"`, optional `founder_context_json`, `history_json`, `active_business_json`, and `hide_amounts=false`. Authorization/consent uses the existing optional-founder voice policy, with a separate 30-request rate limit. Validate bounded request context and audio (8 MiB max); transcribe once, then run the same screened proposal-only SSE procedure with at most one structured Co-Founder gateway call. Do not send `/voice-turn` and `/stream` for the same utterance. ASR occurs **before** SSE headers: stage events describe turn processing, not live recognition. No unchecked raw ASR event, audio logging, or automatic file resubmission. An ASR provider processing a consented recording necessarily receives that audio; the backend cannot remove spoken identifiers before recognition. The transcript and all user-visible outputs pass the same ID checks as typed input.

Existing auth/rate statuses apply; before headers: invalid/empty input 422, oversized clip 413, unsupported media 415, unavailable or timed-out recognition 503 with safe text. Mock/dry-run ASR does not claim to understand a real binary recording; only explicit synthetic text/plain fixtures can use that simulation. Clients retain a typed fallback and do not retry into another model silently. A cancellation heard through ASR invokes no language model or proposal tool. The v2 founder case does not mark previewed tasks as completed. Without independent persisted milestone evidence, completed stages remain empty.

The legacy document-PDF request accepts optional `hide_amounts=false`; when true, reject before invoking the renderer (403, no PDF bytes). Guest/practice `/apply` responses with `persisted_remotely=false` do not claim a verified device write.
