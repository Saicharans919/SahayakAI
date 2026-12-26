# Typed evidence admission V2 — synthetic benchmark only

This experiment changes the shared evidence gate, not either V1 ranking method, and is not application functionality. No model, API, account, price provider, app configuration, judge data or live source is accessed. The runner imports two frozen V1 rank functions and the original relevance scorer; it verifies the raw V1 SHA-256 before use. V2 places more typed metadata in the selected payload, so a byte-budget difference may be due to that metadata rather than better ranking.

## Run

From the project root:

    node --test tools/retrieval_eval_study_v2/admission.test.mjs
    node tools/retrieval_eval_study_v2/benchmark.mjs dev
    node tools/retrieval_eval_study_v2/benchmark.mjs retrieve typed-records.json typed-cases.json
    node tools/retrieval_eval_study_v2/benchmark.mjs score v2-run.json gold.json

The CLI writes only to stdout; capture raw runs separately before adding the gold file. The bundled fixtures are open development examples, not blinded or representative of real markets. The separate V1/V2 regression explicitly drops V2 qualifiers when projecting a case into V1; it does not say any earlier corpus had those missing fields.

## Input contract

- **Case:** an opaque synthetic ID, query, explicit asOf civil day, and claim requests. Every claim request has claim, type (observation/quote/rule/guidance), exact role-aware scope (catchment, place, jurisdiction, role, activity, channel, locale), purpose, list of applicable exception keys, and requirement (required or optional). An empty exceptions list means explicitly none, not unknown. Scope is provided, **not inferred from natural language**. Missing fields yield needsClarification, never a guessed match.
- **Reviewed evidence:** record/claim/source/version IDs, authority with ID and rank, separate review identity, finding (supports/blocks/context), use (decision, optional, conflict-only), separately dated publication, review, effective day and expiry, status, exact scope/purpose/exceptions, safe bounded title/snippet, and a supersedes list. All records must explicitly be synthetic. An observation has kind (trade/quote/field) and actual day; an observation request names the same kind and exact requested day. Publication and check dates never satisfy that request. This is a fixture-controlled review model, not verification of publisher authority, authorization, ownership or reuse.
- **Quote:** both sides must name the same item/spec, whole quantity, exact unit, delivery or pickup, destination and INR. A record states unit price or whole-lot price, charge mode (included/extra/unknown), and exact paise or explicit null where appropriate. A request states whether a landed amount is required. Unknown terms withhold a required amount; known zero is a result. Values never cross quote records; no unit, pack or grade conversion. Cases seeking only one specific base quotation can receive evidence without a landed total.
- **Rule lifecycle:** family and numbered revision with explicit predecessor IDs. Same issuer, authority, claim and exact variant are required for supersession. Time-effective reviewed replacements or tombstones retire referenced predecessors; a replacement's later expiry does not revive them. A malformed/cyclic, contradictory, duplicative or unknown record does not gain authority through similarity. Invalid rows quarantine with row number and reason, leaving valid neighbors. Equal top-authority incompatible findings report both evidence IDs, independently reviewed versus shared-origin status, and no candidate winner for the disputed claim. Optional and conflict-only context stay separate from the ranked decision fields.

## Result and limitations

Per claim and per request: approved (evidence admitted only, **not permission to act**), blocked (scoped reviewed blocker), needsClarification, conflict, or noVerified. For a multi-claim request, unrelated admissible claims can still return while the aggregate remains blocked/conflicted. Cases with no matching facts preserve abstention. Private-looking fixture text is screened locally; the runner does not echo raw query or quarantined record contents, and diagnostics are field/reason codes only. This is not a general PII classifier.

Rank scoring uses the same V1 gold shape and metrics. Retrieval and scoring are separate. Bytes are serialized candidate payload bytes; tokens remain explicitly rough (bytes/4), not a tokenizer. Local measurements do not describe index setup, device use or network latency. Neither dev nor held-out synthetic evidence is a live price, rule certification or catchment readiness judgment.

**Separate next research lane:** before anyone can claim identification works, build a blinded *scope identification* benchmark for ambiguous places, role, jurisdiction, code-mixed text, explicit correction, and abstention. Compare candidate extractor output to independently annotated field-level exact matches and unknowns; hold unclear geography or role out of evidence lookup. This V2 task does not implement that extractor or measure its accuracy.