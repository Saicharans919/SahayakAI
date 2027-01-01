# SahayakAI | A co-founder for India's micro-enterprises

Starting a business should not require fluency in English, spreadsheets, or navigating a maze of forms. SahayakAI helps a founder describe their skills and constraints in ordinary language, compare different business models, check what they still need to establish, and work through practical next steps without confusing advice with a financial commitment.

**Priority journey:** Telugu, Hindi, and English. The goal is simple, accessible interaction for new and existing small-business owners; additional language catalogs are not a claim of equivalent end-to-end quality.

## Judge walkthrough (start here)

Open the [hosted guided guest practice (invented examples only)](https://sahayakai-auth-test.onrender.com/) for a quick look. After inactivity, allow at least a minute for the free Render instance to wake and refresh once if needed; if it is still unavailable, use the local walkthrough below. The hosted guided/fictional demo is separately controlled: this link does not certify the exact source candidate, live GenAI or voice, or real owner data.

**On a phone, no sign-in:** choose English → **I want to start or check a business (adult)** → **I have a business idea** → enter a fictional idea, such as repairing school bags → **Check what buyers need without spending**. Compare the buyer question and the decision before optional quantities or costs. This is the hosted guided practice, not a live-model response.

### Evidence at a glance (1 January 2027)

| Surface and revision | What it demonstrated |
|---|---|
| Hosted guided practice, Render g2 `2567cfb` | Signed-out English buyer rehearsal, separately scoped official referrals and a clean reset on Leave. Practice uses fictional replies, not public AI or live voice. |
| Approved main `35b1ca1` | [Ordinary CI](https://github.com/Saicharans919/SahayakAI/actions/runs/53027593374) and [dedicated mock planner browser CI](https://github.com/Saicharans919/SahayakAI/actions/runs/53027593352) passed. Browser tests exercise real screens with synthetic inputs or responses; they are not fresh Gemini calls. |
| 31 December private Run4 | Three of three genuine, **typed** Gemini turns: a Hindi follow-up, two choices, then a no-spend task and 12 provisional roadmap phases (0 founder-reviewed). Zero business writes. Worktree provenance corroborates `7fd33b8`; the original report does not embed the SHA. This was not a combined voice run or proof on the January revision. |
| Run4 cash preview | A **separate**, reviewed, unsaved deterministic calculation: ₹2,000 opening, ₹200 left after day 1, −₹500 after day 2. A possible ₹900 on day 4 is not spendable on day 2. Not a model calculation or a saved/linked business transaction. |
| 30 December private operator rerun | [Recorded results](docs/handoffs/LOCAL_FOUNDER_BROWSER_DEMO.md#recorded-results-on-30-december-2026): synthetic clip recognized in 2,109 ms; typed and voice-originated planner sends held with HTTP 503 and no mock fallback. Distinct from Run4 and earlier private runs. |

The [QA2 evidence summary](evals/qa2_readiness_report.md) distinguishes verified behavior from outstanding field and stewardship work. The [text regression](evals/arena_report.md) and [unrecorded voice scripts](evals/telugu_benchmark_template.json) are not a provider comparison.

**Run the local guided demo without paid API keys or real founder data.** Use Node.js 22+ and an installed Chrome browser. From a fresh checkout:

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Open the localhost address Vite prints. Choose English, Telugu or Hindi, then the adult exploring-business path. Try a business idea or discover an option from your skills; review the customer check before committing money. This ordinary route is deliberately guided and safe — it is **not the private live-model test**, and does not need a real account.

### Connected React replay

To see the current connected planner journey end-to-end with reproducible **invented HTTP fixtures**, stop the dev server if desired and run from `frontend/`:

```sh
node e2e/planner-mobile-replay.cjs --all-sizes
node e2e/planner-private-session-replay.cjs --aggregate-proof --cash-proof
node e2e/planner-private-session-replay.cjs --voice --aggregate-proof
```

These launch real Chrome against a local build and controlled intercepted synthetic responses. They exercise the actual app screens, not separate slideware. The first covers normal planner entry / conversation / reviewed record across the three priority languages and viewport sizes. The second covers a private synthetic question, option comparison, current task, provisional 12-step establishment map and a reviewed no-write cash preview; it also exercises stale, owner mismatch and cancellation holds. The third exercises speech review and explicit playback with a synthetic fixture. **Fixture outputs are not new live model or speech results.** No provider key, real founder account, real microphone or external inference is needed. The temporary private test modes are excluded from ordinary and both Render builds.

## What we actually demonstrated with GenAI

Earlier authorized private local engineering runs (reported by 28 December 2026) used fixed invented Hindi/Hinglish shop scenarios and disposable synthetic PostgreSQL accounts. These historical successes are separate from the 30 December provider holds linked above. No unrestricted user input, real founder data or business transaction was sent or saved.

| Private observed run | Demonstrated outcome |
|---|---|
| Conversational planner | Three real pinned **Gemini 3.5 Flash-Lite** turns were admitted in the browser: a contextual question, two distinct options, then a current task after deliberate choice. Unknown demand/costs stayed unknown; a model suggestion was not automatically accepted, saved, or a permission to spend. |
| Integrated speech + planner (separate run) | A fixed synthetic opening clip was recognized by **Gemini Transcribe**, reviewed and corrected for script/meaning, then separately sent. Three genuine planner turns completed. One explicitly selected admitted reply rendered via **Gemini 3.8 Flash-Lite TTS**, with native browser playback, stopping and revocation. This proves the bounded synthetic speech journey; it is not a real microphone test or an unrestricted live voice feature. |
| Roadmap + deterministic cash (separate run) | Three genuine planner turns and the actual task's 12 provisional establishment phases were visible; **0/12 independently founder-reviewed**. On the same task surface a separate explicit read-only cash review used the existing deterministic finance API: ₹2,000 opening cash, ₹1,800 due day 1 and ₹700 due day 2, with a possible ₹900 day 4 **excluded**. First and peak shortfall ₹500 on day 2; ending balance −₹500. Neither the model nor the preview saved, paid, ordered, borrowed or changed a business record. |

Each live run was bounded by an explicit per-run cap, server-bound synthetic permission, exact case/revision readback, and explicit close. An earlier provider/validation hold was not presented as a successful result. Actual proofs were isolated developer diagnostics; the public application remains deny-by-default for live planner/voice and real founder data. The local fixture commands above intentionally do not recreate external calls.

### Optional actual local Gemini API proof (adult operator only)

The browser fixture commands above **never call a provider**. To reproduce the genuine planner contribution separately, use a fresh local checkout with Python 3.12 + backend dependencies, an installed **local** Docker Engine (Linux/WSL with `/var/run/docker.sock`), and the already cached official `pgvector/pgvector:pg16` image. The proof does not pull images or use an existing database. Do not run it with a repo-root or backend `.env`, a hosted/CI environment, or an operational egress stop. It is explicitly off by default.

After verifying your own approved Gemini key's current free quota/spend limit (the tool caps attempts, not provider billing), run in a private interactive terminal:

```sh
cd backend
uv sync --all-extras
.venv/bin/python scripts/prove_synthetic_gemini.py --actual-synthetic-gemini
```

Read the egress notice, explicitly approve **only the fixed fictional kirana scenario**, then enter the key at the hidden prompt. No key is written to source, logs, Docker, a command argument or a file. Choose a relevant numbered server-allowed utterance/option after each admitted reply; choose 0 to stop if the question is inappropriate. There is no arbitrary text field and no automatic retry or repeat run. Up to three real attempts per explicitly authorized disposable run are reserved durably, and every admitted turn must match the exact pinned model, STOP finish, verified tokens, current lease, snapshot and case readback. A selected establishment task may display its 12 proposed phases with zero founder-reviewed steps. These are suggestions, not business approval.

This is an **in-process canonical HTTP/ASGI API** proof, not a new Chrome, voice, hosted, or real-founder proof. Output is admitted planner projection plus safe model/usage and direct database count evidence, not raw provider replies. The actual auth-cookie/CSRF, server consent, synthetic scenario, attempt budget, and provider gateway are used. Business writes are stopped; edit/save/finance/operations routes are excluded. A non-200, incomplete, stale, or unauthorized response ends the run, even if a retry might otherwise be possible.

The script creates a uniquely named disposable PostgreSQL container and prints its exact ID; it closes the synthetic lease where possible, removes that container including its anonymous volume on normal completion or hold, and leaves existing databases untouched. If the process is forcibly killed or cleanup is unconfirmed, use the printed exact ID to inspect and remove only that newly created proof container (`docker --host unix:///var/run/docker.sock rm -f -v <exact-proof-container-id>`); never delete a pre-existing database/container. The script was checked offline with canonical app routes, a mocked provider HTTP transport and simulated container lifecycle; a fresh actual run requires separate operator authorization and working local Docker/Gemini access.

### Optional actual local speech + planner API proof (separate opt-in)

The same operator CLI can additionally exercise the existing private speech fixture with **one independently reviewed synthetic opening WAV** and its known SHA-256. No such verified recording is bundled; **do not use a real person's voice, a microphone, downloaded recording, or an unreviewed generated substitute**. Obtain and listen to the separately authorized fixed synthetic recording first, and verify its exact digest and spoken text:

> mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai.

Then, in the same clean, local and disposable environment described above, run the following only with the exact reviewed clip path and digest (replace both placeholders):

```sh
cd backend
.venv/bin/python scripts/prove_synthetic_gemini.py \
  --actual-synthetic-gemini --actual-synthetic-voice \
  --reviewed-voice-wav /path/to/approved-fixed-synthetic-opening.wav \
  --reviewed-voice-sha256 <exact-reviewed-sha256>
```

The runner reads only that bounded, regular WAV and holds on a digest/PCM mismatch. It creates a distinct, newly owned disposable voice database inside its own loopback Docker container, not the planner-only database or any existing one. Explicitly approve the synthetic clip/egress, then `RECOGNIZE` for the one **Gemini Transcribe** attempt. The exact draft is shown as unconfirmed. Correct it manually to the fixed approved opening if needed; `CONFIRM READBACK` does not send anything. Only the separate `SEND` triggers the first **Gemini 3.5 Flash-Lite** planner attempt. Stop if the recognized amount, negation or meaning cannot be confirmed.

After an admitted planner reply, `LISTEN` authorizes one **Gemini 3.8 Flash-Lite TTS** attempt for that exact checked reply, not arbitrary text. If a trusted preinstalled local `aplay` is available, separately type `PLAY`; Enter stops that player process and revokes speech. If no player is installed, the WAV is validated in memory but no audible playback is claimed. Audio is never saved beyond the private owned temporary playback file, removed after use. Revocation removes the process permit and requests exact current fixture revocation; on any uncertain result no further speech/model request is made. No automatic retry or microphone recording. One STT and one TTS immutable local fixture reservation, separate from the at-most-three durable planner attempts per explicitly authorized disposable run.

This command proves **local canonical ASGI** speech-admission/readback/send/checked-reply synthesis and, only if explicitly requested and locally supported, player process playback/stop. It is not a browser-native voice, real-speaker, microphone, accent/noise, hosted live, or pricing proof. Offline contract tests use explicitly labeled mock transport/PCM and verify that a mock response is not admitted as genuine; **the new actual operator command has not been run**. A genuine reproduction still requires separate authorization, a reviewed synthetic WAV, an eligible key, and a working local Docker environment. The prior independently observed actual private browser journey is distinct evidence.

## Architecture

One **feature-flagged modular monolith**, with React/TypeScript/Vite PWA, FastAPI, PostgreSQL 16 + pgvector and RLS, deterministic integer-paise/Decimal economic services, and swappable provider gateways. Core responsibilities remain separate:

- **Founder context + planner:** explicit founder intent, versioned case/snapshot and one next question/choice; provider proposes hypotheses, the app validates and admits typed replies and evidence references.
- **Evidence and policy:** provenance and freshness, separate unknowns, dated supporting material; unreviewed regional research is not treated as verified local demand, supplier price, regulatory permission or scheme eligibility.
- **Finance:** deterministic dated-cash, stock/credit/ledger and estimate services. Future expected money does not finance an earlier confirmed obligation; previews are separate from persistence/approval.
- **Identity and operations:** owner/session/CSRF and RLS boundaries, shared-phone privacy, explicit review for business records, no automatic transaction.
- **Speech review:** provider-neutral review and playback controller with explicit confirmation before using recognized text, separate Send, and Stop/revoke. The Google speech wire adapter and fixture-only integration are not public voice transport; no automatic audio fallback.

The canonical planner turn remains the exact nine-key `founder-planner-ui-v1` contract. Its server-owned synthetic lifecycle is open -> read current allowed actions -> deliberately send one admitted action -> read exact current case and telemetry -> explicit close. Known private operations require the exact run lease; current owner, cookie session, CSRF, consent/permission epoch, case, snapshot, revision, civil day, budget, and allowed action must match. A mismatch/hold is not retried automatically. Case readback exposes unconfirmed suggestions separately from founder facts; model-proposed roadmap statuses do not certify completion. Forecasting checks and reviewed persistence remain separate capabilities. The generated [OpenAPI](backend/openapi.json) and [TypeScript API contract](frontend/src/api/schema.d.ts) are the authoritative wire definitions.

The established [Blueprint revision](docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md) and [architecture decision register](docs/blueprint-v3/SahayakAI_Architecture_Decision_Register.md) describe the wider product scope. The Model Arena remains an operator/development tool, not a founder-facing model picker or proof that all providers/languages perform equally well.

## Full local development (optional, isolated only)

Use Python 3.12, uv, Node.js and a **fresh disposable development PostgreSQL 16 with pgvector**, never a real or shared founder database. Keep API keys blank and all provider models on mock. Copy the example environment only for a new development checkout; don't overwrite an existing configuration.

```sh
# From the repository root, only against a fresh isolated dev compose project:
docker compose up -d postgres
cd backend
uv sync --all-extras
uv run alembic upgrade head
uv run uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a separate terminal run the frontend from `frontend/` as above. Do not point these commands at a production database. The guided frontend and intercepted tests require no seed reset; follow the isolated development setup before creating synthetic accounts. Do not use the outdated live acceptance helper: the previous direct-bearer driver switched live flags and cleaned database rows, and is deliberately excluded from this release candidate. Maintained canonical contract, disposable private fixtures and browser replays replace it for offline verification. Contributor operational handoff notes and private diagnostic credentials/logs/artifacts are not included.

### Verification commands

```sh
cd backend
uv run ruff check app tests scripts
uv run python scripts/export_openapi.py --check
uv run pytest -q
cd ../frontend
npm run generate:api
git diff --exit-code src/api/schema.d.ts
npm run typecheck
npm run test
npm run build
npx playwright test e2e/responsive_themes.spec.ts
```

The standard backend suite skips tests requiring a live disposable DB unless explicitly enabled. The repository CI config includes PostgreSQL migrations, RLS, release drills and browser verification. Real-provider tests are not ordinary verification. Keep the three Planner environment switches off (`FOUNDER_PLANNER_ENABLED`, `FOUNDER_PLANNER_LIVE_MODEL_ENABLED`, `FOUNDER_PLANNER_ALLOW_REAL_FOUNDER_DATA`), and use the default public frontend build modes; don't enable private build flags for a deployment.

## Honest limits and next work

This is a hackathon source candidate, not an invitation to connect real data or financial accounts. A production rollout needs independent verification of durable multi-worker permission/revocation and safe shared-device authority, real-founder consent and retention policy, localized native-speaker comprehension, diverse microphone/accent/noise tests, a reviewed and current geographic/market/policy evidence corpus, and broader decision/outcome evaluation. Speech migration 0009 is not part of this release. No public live-voice, live business-launch approval, scheme eligibility, local price/demand verification, loan, payment, order, or automatic write is asserted. The product's long-term aim is a practical co-founder; the current evidence demonstrates a constrained journey, not completion of the entire blueprint.
