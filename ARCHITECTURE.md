# SahayakAI architecture and evidence boundaries

SahayakAI is a modular monolith: a React/TypeScript client, a FastAPI service, and PostgreSQL with pgvector and row-level security. Start with the [Blueprint-v3 decisions](docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md) and [decision register](docs/blueprint-v3/SahayakAI_Architecture_Decision_Register.md) for the full design. They describe the target; the [dated evidence table](README.md#evidence-at-a-glance-1-january-2027) describes what actually ran.

## From a founder's question to a next step

1. **Intake:** A founder can bring an idea, start with a skill, or rehearse a problem in a running business. The typed no-write bridge produces a decision receipt: what is known, what is assumed, the binding constraint and a low-cost next check. A fictional buyer reply is practice, not evidence of demand.
2. **Planner:** In the private synthetic mode only, a provider can propose a structured reply. The app checks the case, revision, scope, source references and consent before displaying it. Suggestions and provisional roadmap phases are not founder-reviewed facts. A provider error or validation hold is not a successful turn.
3. **Evidence:** Separate residence, work jurisdiction, supplier, market and delivery roles. An official link helps the founder ask a question; it does not establish an entitlement, price, registration, or current service coverage. A citation or seed row alone is not admission. See the [regional research register](docs/blueprint-v3/REGIONAL_EVIDENCE.md) and [QA2 status](evals/qa2_readiness_report.md).
4. **Finance and operations:** Economic services use deterministic integer paise or Decimal arithmetic. A dated cash preview excludes uncertain future receipts; it does not save a ledger entry. Separate authenticated operational paths require their own authority. Neither a model reply nor a tap in guest practice places an order, borrows, or pays.
5. **Speech:** The bounded private proof uses a reviewed synthetic clip, transcript review, explicit Send, then optional playback and Stop/revoke. Text/tap remains usable without speech. The public guided demo does not enable live inference, mic input, or remote voice.

## What changes meaning across surfaces

| Surface | What it establishes | What it cannot establish |
|---|---|---|
| Hosted guided guest flow | A person can rehearse a fictional founder decision without login. | Model quality, demand, business writes, or public live voice. |
| Intercepted browser replay | Real components render controlled synthetic responses; interaction and language paths can be checked repeatedly. | A real provider round trip, native speaker review, or a field trial. |
| Bounded private operator run | Only the approved inputs, model and mode on the recorded revision. | An unrestricted remote judge service, or the same result on a later build. |
| [Mock Arena](evals/arena_report.md) and [voice scripts](evals/telugu_benchmark_template.json) | One deterministic compiler regression and a separate **unrecorded** speaker-review plan. | A cloud model ranking, ASR error rate, speech latency, or dialect parity. |

The application prioritizes Telugu, Hindi and English. At entry the client imports variable **Anek Telugu, Anek Devanagari and Anek Latin** fonts. Extra catalogs or dependencies do not imply equal comprehension. There is no bundled library of recorded card prompts. Private browser/PDF shaping and real-device audio need their own verification.

## Inspect the implementation

- [Domain packs](domain_packs/), [feature settings](features.yaml) and [rule seed](policy_corpus/rules_seed.json) are configuration and candidate data, not release authorizations.
- The [OpenAPI schema](backend/openapi.json) and [generated TypeScript types](frontend/src/api/schema.d.ts) define the wire contract. The app validates planner output; arithmetic, persistence and authority remain outside the model.
- [Coverage report generator](docs/blueprint-v3/coverage/report.py) distinguishes proposed work, observed fixtures and full implementation. On the 1 January baseline its 144 switches had **7 web-fixture-verified and 137 not evidenced**; the full-implementation tier showed **7 in progress and 137 proposed**. Those are register counts, not a percentage of product completion, production readiness or a new browser run.
