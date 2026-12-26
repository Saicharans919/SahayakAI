# SahayakAI v2 release readiness

**20 December 2026 IST | feat/sahayakai-os-v2 | baseline commit 13f5aae**

**Verdict: local demo candidate; do not deploy publicly yet.** The isolated test gates passed. The implementation is in the working tree at `D:\Projects\SahayakAI`; nothing was staged, committed, pushed, or deployed. Existing secret environment files were not opened or changed. Neither Docker build context now includes environment files.

## Verified gates

| Gate | Final result |
| --- | --- |
| Backend: `uv run pytest -q` | 232 passed, 17 skipped; the skips require a real PostgreSQL environment. One upstream deprecation warning. |
| OpenAPI exporter and drift check | Export and both drift checks passed. 78 routes; the 71 original route definitions remain unchanged. New optional body fields preserve existing callers. |
| API generation: `npm run generate:api` | Passed; regenerated TypeScript schema was byte-identical. |
| Frontend: `npm test` | 93 passed across 22 files. |
| Frontend: `npm run build` | TypeScript, Vite and PWA build passed. JS entry chunk: 921.40 kB minified, 261.03 kB gzip; large-chunk warning remains. These are build sizes, not measured device latency. |
| Playwright, isolated real headless Chrome | 53 passed, 0 failed, 0 flaky, 1 skipped (live mutating database scenario); 54 discovered. Tested Telugu, Hindi and English at 360 × 800 and 1440 × 900. |
| Working tree / whitespace | Reviewed non-secret change paths, target branch and unstaged state; tracked diff whitespace check passed. Test builds and browser profiles were isolated from the checkout. |

Browser checks included six localized skill-to-sale-draft flows, keyboard navigation through the wider shell, entry upload without an extra microphone request, no upload when consent is declined, lock-before-QA, offline mock recovery, and amount masking across rendered text, clipboard and a pending PDF response. These are synthetic-data browser checks, not live provider, real database, physical device, printing, native-speaker or accessibility certification.

## Design choices

- Keep a voice-first working daybook, not a chatbot clone. Give each screen one immediately useful next action, a spoken explanation where appropriate, and a reachable text or tap alternative. Use familiar form factors, warm paper, deep teal and a distinct mic accent. Use the existing React/FastAPI stack instead of transplanting a framework from a demo.
- Add proposal-only streaming; a separate explicit approval is required for a write. Evidence, example figures, and confirmed household reserves have different meanings. Existing endpoint shapes stay compatible. Confirmed server-side reserves beat stale phone state, and a PIN alone does not prove eligibility.
- Expand through validated playbook and evidence data. Use versioned official sources, jurisdiction, locale and freshness; abstain when evidence is missing or conflicting. Deterministic program rules and Decimal calculations still decide eligibility and money; retrieval does not. Local IDs, audio and raw utterances are not evidence queries.

## Capability matrix

| Capability | What the branch provides | Not a verified production capability |
| --- | --- | --- |
| Founder guidance | Typed and voice streaming; source-backed optional guidance; approval separated from preview; bookkeeping case continuity | Open-ended or nationwide market research, guaranteed outcomes, all districts and language varieties |
| Voice | Existing Gemini configuration preserved; explicit BHASHINI adapter configuration, isolated transport/contract checks | Real microphone quality, regional accents, live Gemini or BHASHINI provider results |
| ONDC | Editable food/produce starter draft; separate local education draft | Validated or published network listing; seller onboarding or submission |
| UPI and AA | Local parse of pasted receipt into an uncommitted preview | Payment initiation, settlement proof, inbox access, regulated AA access |
| Civic handoff | Static official JanSamarth/Udyam links and local checklists | Submission, registration, loan or policy approvals |
| Identity and privacy | Device PIN and display masking; demo tooling denied in production and off by default on staging | Verified account ownership and recovery, revocable production sessions, operator MFA, end-to-end privacy rights and retention proof |
| Bilingual PDF | Single-page synthetic renders; no invented default figures; tested native shaping and labeled fallback | Physical printer checks or all device/font configurations |

## Suggested two-minute walkthrough (use a synthetic account)

- **0:00–0:20:** Open Home on mobile; choose Telugu, Hindi or English. Use Speak or the text alternative: “I’m good at cooking. What can I try before spending much?” Show the suggested first step, not a completed milestone.
- **0:20–0:45:** Try the rural tiffin prompt with PIN 271831 and “20 plates at ₹50, ₹35 direct cost.” Show actual progress, dated source or office referral if available, and ₹300 contribution before overhead. Contrast an office search in Hyderabad with an unverified map-only fallback; do not imply PIN proves scheme eligibility.
- **0:45–1:15:** On desktop, show the venture view; open counter rehearsal and advance through the practice prompts, then download the one-page packet with synthetic details. Open the local poster/rate card only after approving the display price. Do not send it externally during the demo.
- **1:15–1:40:** Say or type “I sold two tiffins for ₹120.” Show the draft and separate approval. Explain “preview”, “on this device” and “synced” as distinct states. Show reconnect behavior only on an isolated demo endpoint with approved synthetic data.
- **1:40–2:00:** Turn on Hide amounts and demonstrate masking, disabled share/download, and the shared-device PIN. Close with what is sourced today and what still needs a live pilot.

## Public launch gates

1. Use a managed identity provider and verified recovery. Prefer phishing-resistant MFA for operators, and risk-appropriate step-up for sensitive customer actions. Add revocable sessions and review shared-device access, retention and privacy-rights response. A local PIN is not MFA.
2. Verify real PostgreSQL, backup/restore, trustworthy ingress, abuse limits, logs and maintenance/incident procedures in a dedicated environment. Never use the local demo as a production deployment.
3. Test actual entry journeys with willing native Telugu/Hindi/English speakers on low-end Android, poor connectivity and noisy shops. Measure task completion and error recovery before widening coverage.
4. Assign curation ownership, evidence review dates, source and schema versioning, and rollback before adding districts or languages. Keep non-food exclusions and the paused policy marker verified.

## Workstream scorecard

| Workstream | Main implementation | Independent review disposition |
| --- | --- | --- |
| Research, policy, location | Research dossier; validated playbook registry; existing curated office facts and deterministic policy preserved; dated evidence catalog with locale and scope | Corrected Hyderabad-biased chips and exact-office claims; distinct current venture context now wins over stale venture classification. PMEGP remains paused and non-food flows cannot get FSSAI merely from the earlier venture. |
| Orchestration, finance and documents | Text and voice streams, transparent tool progress, rehearsal, confirmed server cap, canonical sale receipts, one-page packet | Reviewer holds on mapped saves, future/retry ambiguity and explicit authenticated voice consent addressed. Production PostgreSQL verification and legacy clients without operation keys are separate gates. |
| Model and civic adapters | Bounded process-local provider health, explicit speech binding, local catalog/receipt/portal helpers | Startup-cycle and privacy coverage checked. No provider, settlement, real catalog publication or government submission signoff. |
| Product and interface | Home, My Business, entry/ledger, bill review, language and settings with adaptive layouts; accessible alternatives and local founder tools | Real browser reviewed both specified viewport classes. Corrections included touch size, Indic line spacing, and no misleading remote save. Real Android, assistive technology and outdoor field performance are not witnessed by desktop Chrome. |
| Voice, offline and shared devices | One capture owner, owner-scoped storage, pending/confirmed distinction, visible lock before protected routes, cross-tab local protection | Synthetic consent, cancel, duplicate sync and logout checks. Local lock/logout is not production session revocation. |
| Verification and release | Backend, OpenAPI, TypeScript build, synthetic browser and targeted reviews | Local demo/pilot candidate only. Public release remains closed. |

## Additional deployment notes

- Stock Compose is a development environment. Its read-only policy-corpus mount includes the source catalog; a standalone backend image without that mount does not. The five records (four national signposts and one Hyderabad district referral) are not exhaustive. The first scheduled data-review date in the records is 19 March 2027; assign a maintainer before public use.
- Windows synthetic tests verified actual Telugu and Hindi shaping. Stock Linux without appropriate fonts and shaping support uses labeled English fallback; verify the eventual deployment image rather than assuming native rendering in it.
- An updated client supplies a stable operation ID for approval and reconciles ambiguous outcomes instead of guessing. Older profit callers without that key retain legacy semantics, and the current UI key is not persisted across reload. Verify real PostgreSQL concurrency, row-level ownership and recovery before inviting founders.
- No production settings were changed, no live providers/assets were provisioned, and no external submission was made. The team used GPT-6.2 Astra Ultra for the implementation and separate reviews.

Supporting files: `docs/RESEARCH_DOSSIER.md`, `docs/BLACKBOARD_CONTRACT.md`, `docs/INDIA_KNOWLEDGE_ARCHITECTURE.md`, and `docs/SECURITY_PRIVACY_READINESS.md`.
