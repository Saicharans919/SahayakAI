# Track 2 — Frontend implementation and verification handoff

## Scope and governing requirements

Track: `track2/frontend-ux-i18n-jargon`. This document reports only frontend implementation and synthetic verification. No backend, generated API schema, policy corpus, domain packs, external models, founder data or production deployment is included.

The superseding Contributor 2 handoff is [the revision at 4f97a80](https://github.com/Saicharans919/SahayakAI/blob/4f97a80c7b2ec8f236cb4008c241ceaf854f2f4e/docs/handoffs/HANDOFF_TRACK2_FRONTEND_UX_I18N.md), not merely the original translation checklist. Read it with [revised product blueprint](../blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md) and [decision register](../blueprint-v3/SahayakAI_Architecture_Decision_Register.md). The product remains voice-first in intent; typed review is the first locally verified journey. The newly added local voice features do not establish production speech readiness.

## What works through the actual frontend

1. **Entry and guided practice:** the initial language chooser offers Telugu, Hindi and English; a fresh neutral audience choice precedes private adult guidance or isolated child learning. The adult path has one guided intake for work/offer, quantity/time, and place/money. It accepts exact founder-entered words, including tested Roman/mixed-script literals, without inventing semantic facts. Start with an idea, compare feasible service and goods starting points when independently supported by entered facts, or begin with an existing operating problem. Missing prerequisites lead to a check, not forced two-option output or assured demand.
2. **Review and choices:** places are separate, current time/cost/cash reviews guide the next decision, quoted and estimated values remain distinct, customer observations are not market proof, and founder edits retire dependent answers. Hypothetical purchase and simulated handover/payment/cancellation are not transactions. Open business records is a separate deliberate owner path; it copies no practice details. A no-spend route remains available when costs or cash are unknown.
3. **Signed-in UI:** an approved venture (not a provisional title or budget cap) identifies returning-founder actions. Intent tiles, quick questions and follow-ups stage editable founder questions for deliberate Send. Worked examples are separate and cannot trigger personal operations. Legacy personalized endpoints require founder-confirmed jurisdiction and time. Profit recording requires explicit mandatory inputs; authored optional comparison assumptions remain estimates. Credit and receipt controls hold ambiguous or stale results, and navigate to the actual relevant record tab only once. No new backend API or automatic founder transaction was added.
4. **Local voice experiment:** behind explicit default-off frontend flags, EN/TE/HI local recognition is offered only when browser capability and existing local language data can be confirmed. User opt-in, editable transcript, visible exact target or closed intent/Next/Back/Pause, then explicit confirmation. No provider fallback, automatic action approval, numeric dictation, overwrite of existing text or language-pack download. Local read-aloud uses approved fixed decision words and exact local voice; it does not read names/amounts. Hide/exit/locale/target changes revoke old actions. Typed fallback is always available. This is a synthetic browser capability experiment, not verified physical speech recognition or open-language command understanding.

## Revised handoff: Keep / Remove and task disposition

| Revised item | Status on reviewed frontend | Evidence/limits |
| --- | --- | --- |
| Preserve `fa2c578` copy, masked receipt references, plain safe errors, action/status labels, dock wrapping, updated scheme copy and translation drafts | Preserved | Source and boundary tests. No raw API/error diagnostics shown as founder advice. |
| Finish line-height, min touch targets, tabular amounts and disabled-beta font loading | Implemented | 320px + 200% browser layouts, 360px / 1440px paths, theme and keyboard tests; default draft fonts not fetched by language startup. |
| Earlier recommendation to restore eager imports because of test timeouts | Superseded with measured and verified lazy paths | `34fa054` uses stable route types and bounded real async test waits. Corrected duplicate audience tree and early display CSS, no blanket test skip. Full joined suite below. |
| Stop broad legacy inline map sweep; retain beta as inactive assets | Respected as final scope | Six structurally matching catalogs, extra authored UI coverage in bounded signed-in paths. Default phase remains EN/TE/HI. Remaining old inline beta-language gaps are not release claims or reasons to expand phase one. |
| 2A shared-phone privacy and guest authority | Implemented and synthetically tested | Crash sign-out purge, no PIN-less authenticated unlock, no guest-owned queue/persisted business draft, exact owner/revision and retry guards, Hide DOM/audio, request `no-store`, no invented seed/guest calculation or auto-filled credit balance. Consent withdrawal boundary and slow voice behavior tested. Not real production session revocation or storage certification. |
| 2B neutral audience and isolated learning | Implemented | Actual default `BlueprintApp` gates direct business/auth/bill links before adult choice; child example and adult practice load offline after caching. Browser no-private-read/write, no network-to-service and no mic probes. |
| 2C default no-write typed bridge, paid/unpaid receipt, source lifecycle | Implemented in local practice | Real default guided route and explicit owner entry. Local fixture adapter supports source withdrawal and expiry and retires related quote, cost and receipt authority without destroying unrelated founder facts. Production reader remains `undefined`: no verified/stewarded runtime quote is admitted. |
| 2D browser QA proof | Main mock suite passed; dedicated synthetic evidence-lifecycle browser proof added | Actual mixed/Roman literal inputs, separate work/sell roles, handover/payment, edit/undo, Hide, reload/reconnect, returning operator and layout matrix. Test-only isolated quote harness adds review/receipt withdrawal/expiry; not a public production path or live evidence. |

The earlier eager approach was a workaround for fragile test timing. The corrected implementation restores the original bundle-splitting goal while preserving the exact safety behavior, including discarding an unconsumed Ledger handoff when navigating away before its actual lazy destination mounts.

## Verified baseline (pinned, not a live release)

[Tested source commit `34fa054`](https://github.com/Saicharans919/SahayakAI/tree/34fa054fa9e6da45d39535bfbcaf73bb59b19227): final joined archive from `16669cc` with the independently reviewed 19-file operating-copy and 11-file lazy/proof changes, then committed without source alteration.

| Check | Verified result |
| --- | --- |
| TypeScript | 0 errors |
| Complete Vitest | 3,134/3,134 tests, 226/226 files; zero failed |
| Complete Chromium mock | 81 passed, 0 failed, 1 intentionally skipped (requires live owner backend); zero flaky |
| Default and QA production builds | Passed; separate flag variants checked |
| Six base catalogs | 641 string leaves in each of EN/TE/HI/KN/TA/ML; zero missing/extra/blank or placeholder-occurrence mismatches |
| Default cold lazy routes | Child and adult private paths each opened **offline on first selection** after online selector/SW caching alone, 42 cached asset paths, no account read/write, service call, mic/recognition/speech under independent instrumentation |
| Entry JS | 147,631 raw bytes / 48,113 gzip bytes |
| Language selector's foreground static JS dependency closure | 606,085 raw bytes / 165,752 gzip bytes, down from 1,260,390 raw bytes before the corrective split |
| Selector plus signed-in CoFounder closure | 1,050,445 raw bytes / 294,168 gzip bytes |

The original under-500 kB **entry-chunk** target is satisfied. The complete raw first-selector JavaScript closure is not under 500 kB; gzip, CSS, fonts, background Workbox precache and first-install total network transfer are different measures. Do not conflate them. Workbox intentionally precaches same-origin static chunks for offline practice; this is not founder-data egress. Default bundles exclude opted-out voice/read-aloud and developer inspector UI. Production tests explicitly mock provider/device behavior.

Evidence fingerprints from the frozen candidate:
- Source-overlay manifest SHA256: `0d69b3755260e32e6b66966f1e25b34ef509f4f706675e41b87df0245a877305`.
- Full test report SHA256: `4f01cbca994fab4e976ce1476f6edb95551d751b3312ad3d2a29579011716e55`.
- Browser mock report SHA256: `4295c181b6fdc4934866313272e52fc6a1eb28f9910366ad24a64e1196c44948`.
- Default HTML SHA256: `122ff7935ba857876f11fd7aba049f2300462619cede71e45fdad0d49a185201`; QA HTML SHA256: `183ab934f89f75e43129afdc092be7a31e76e06b6440b2928ef529ba06a1deb2`.

These fingerprints identify local generated reports and artifacts; the generated output is not committed. Do not imply they are a production monitoring result or a checksum of a later changed build. The subsequent isolated evidence-browser test is committed at [8bbd129](https://github.com/Saicharans919/SahayakAI/commit/8bbd129e17106c2b6422b88ad7b675c07ca6600c) and adds no shipped runtime feature. Four of four cases independently reproduced. Script SHA256 `a2806c018c1a4aec910f8dc94dc64651a6b7ad20fe763bdf519b4047245423e8`; original successful browser receipt SHA256 `2f15a1de2a23d94be16589a38e3626a73e52dbd521836ef0698eb3d6813e2488`. The last bounded inactive-beta display slice is [7a31f91](https://github.com/Saicharans919/SahayakAI/commit/7a31f91eee372394bf0a897a7573ee1746ae11e1), four files covering the already-authored F01 profile and F03 recorded-unit/quantity controls. It preserves priority-language copy and server-content selection; native beta alternate quantity uses the existing exact number grammar and limit. TypeScript and 84 focused builder tests passed; independent QA passed 73 mounted, 46 structural and 68 focused checks. These counts are separate and overlapping, not additional whole-suite totals. No further broad legacy copy sweep is planned. A final exact `7a31f91` TypeScript, default production-build and cached first-open browser smoke also passed: both child/adult routes entered offline, 42 cached assets, zero observed mic/recognition/storage writes or prohibited service requests. Entry remained 147,631 raw bytes (48,109 gzip); selector closure 606,085 raw (165,754 gzip); selector + CoFounder closure 1,050,446 raw (294,184 gzip). Default HTML SHA256 `ce59f50342965cee9565c4a8d63cd9baef1ba4383f16b6a41c93919a67b59a7d`, smoke report SHA256 `819e2963729de40b331b49d23dbdaae1bc7775944abb263747af0c7d71bf7596`. The full 3,134-case Vitest and 81-browser receipts remain pinned to `34fa054`; this later smoke is not another full-suite run.

## Build/reproduce with synthetic data

From the Track 2 checkout, install existing repo-pinned frontend dependencies using `npm ci`. Run all checks from `frontend`. Do not set real API credentials or connect a real business session. The mocked test suites use a synthetic local origin; no live backend on these ports is needed.

```powershell
$env:VITE_API_BASE_URL = 'http://127.0.0.1:8000'
npm run typecheck
npx vitest run --minWorkers=1 --maxWorkers=2 --testTimeout=16000
$env:VITE_API_BASE_URL = 'http://127.0.0.1:48123'
$env:VITE_ENABLE_QA_INSPECTOR = 'false'
$env:VITE_ENABLE_LOCAL_OPENING_VOICE = 'false'
$env:VITE_ENABLE_LOCAL_DECISION_READ_ALOUD = 'false'
npx vite build --manifest --outDir node_modules/.cache/track2-offline-check
# With Playwright's local Chromium installed:
node e2e/blueprint-route-cache.cjs node_modules/.cache/track2-offline-check
$env:VITE_ENABLE_QA_INSPECTOR = 'true'
$env:RUN_LIVE_OWNER_READ_E2E = '0'
npm run build
npx playwright test --workers=2 --retries=0 --timeout=70000
```

The browser fixture uses an isolated generated build under `frontend/test-results`, the real guided component and a fictional exact fixture-quote port. For its standalone proof run `node e2e/local-evidence-browser.cjs` with local Chromium installed. Four cases exercise withdrawal/expiry both after a reviewed over-cap cycle (before any receipt) and after an unpaid practice receipt, with mixed Telugu/Hindi literal offers, separate work/sell places, edit/undo, revoked-source recheck and Hide. It denies all non-static transport and probes Storage methods, IndexedDB opening/deletion, fetch/XHR, microphone and speech playback; native SpeechRecognition is disabled by the build flag, not independently instrumented by this lab. The generated HTML/JS and fictional steward buttons are not linked from any production route; never ship this fixture output.

## Integration boundaries and next real work

- **Local evidence / Track 3:** the production `currentProcurementQuoteReader` is intentionally undefined; there is no admitted quote or authoritative current local scheme/price/demand. Real release needs source rights, exact work/sourcing/selling/delivery scope, date/version authority, withdrawal and freshness provenance. The synthetic fixture demonstrates response to source retirement, not live data availability.
- **Decision services / Track 1:** use confirmed case/venture identity and current reviewed inputs, not a label or budget-as-cash. Server-side identity, persistence, migration, exact transaction idempotency, current policy and finance contracts must be separately integrated with the responsible track. Client-side safeguards and mocked success do not replace actual service authorization or operational acceptance.
- **Finance:** `service_time` possible recovery after materials bought affects returned committed cancellation loss; the current engine does not credit it to projected costs, profit or cash. The UI distinguishes potential recovery from the returned loss. Monthly EMI is a separate returned debt-pressure flag, not a deduction from today's modeled cash; false is only "not flagged," malformed/unknown is unconfirmed. No ledger entry/payment or borrowing decision inferred. Backend owner must resolve expanded economic semantics before the UI claims more.
- **Language and voice:** EN/TE/HI is the active default. KN/TA/ML catalogs and selected controls are inactive draft assets, not an assertion of full beta coverage. Native-speaker copy review, real-device local ASR/TTS capabilities and language packs, recognition quality with noise/code-switching, broad semantic understanding/negation/correction and open vocabulary are outstanding. Do not use an unapproved model/provider as a workaround.
- **Product/release:** performed synthetic and actual browser UI verification, not a deployed live founder service, loan/scheme approval, local demand validation or production-load certification. Before rollout, join the approved backend/evidence releases, verify real physical-device privacy/accessibility and end-to-end operations, and re-run exact-source acceptance.

## Commit trace

Primary baseline and UX: `d6bc8ba`, `338aef4`, `73f4878`, `66d19ef`. Voice experiments: `8fb1c91`, `fbfdce2`, `17dbafe`, `345486f`, `9ed3ad8`, `3c78a28`. Signed-in safeguards/journeys: `0934574`, `da435d2`, `d6ceecf`, `c3d7188`, `9531184`, `180b5a7`, `64f039f`, `6ace96f`, `69dff94`, `2254f1a`, `2f51b77`. Copy and deterministic verification: `dd57bba`, `16669cc`, `6ccb3d5`, `34fa054`. Synthetic browser source-retirement proof: `8bbd129`; bounded inactive-beta authored controls: `7a31f91`. The Track 2 diff from `d6bc8ba` through `7a31f91` has 127 changed files, none in the generated API schema, backend, policy corpus, domain packs, evaluation assets or public audio. Use the pinned branch diff for exact files rather than broad claims or unrelated track merges.
