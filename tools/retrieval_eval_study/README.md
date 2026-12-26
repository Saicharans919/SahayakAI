# Synthetic retrieval decision study

Local benchmark, not SahayakAI application functionality. Every record is deliberately synthetic, including place labels, statuses, dates, rule/market conditions and issuer names. The five proposed catchment names are test buckets, not evidence of real geography, markets, permits, or merchant coverage. No model, weights, network, SDK, app flags or configuration are used.

## Run with Node

From repository root:

    node tools/retrieval_eval_study/benchmark.mjs dev
    node --test tools/retrieval_eval_study/benchmark.test.mjs

For blinded judging, keep the held-out corpus and queries separate from the dev files, freeze evaluator sources, and pass cases without labels. Capture stdout as a candidate manifest in an authorized new path. Commands only read and print.

    node tools/retrieval_eval_study/benchmark.mjs retrieve records.json cases.json
    node tools/retrieval_eval_study/benchmark.mjs score candidate-run.json gold.json

Do not tune after viewing held-outs. Candidate run provides input digests; scorer requires an exact gold label per case and emits a separate gold digest. Cases are not population samples.

## One admission policy, candidate methods

- Exact catchment, place, jurisdiction, role, activity, channel and interface locale. Missing scope abstains. Dates and reviewed status gate inclusion; withdrawals, scoped supersession and conflicting claims do not return. A later real system would additionally verify publisher authority and reuse.
- **Exact lexical + BM25:** Unicode word/mark/number tokenizer and an exact title bonus, descending BM25 with deterministic ties. Zero lexical overlap abstains. No translation or transliteration. Apply the scope gate before scoring.
- **Retrieval-light packet:** query-independent within exact scope; latest reviewed record per exact scoped claim, bounded by the same top-K/result-byte limit. A stand-in for versioned packet lookup, not a measured distributed index or an evidence selector for real decisions.
- **Optional plug-in:** pure retrieve API accepts a ranker and unique IDs of admitted records. CLI loads none; no embeddings available in this exercise. The tests use artificial IDs only to check the interface, never as a measured hybrid. A real hybrid test would pin its models/index, measure cost and use the same blinded cases and hard gates.

Record rows contain ID, claim, meaning, source/version and scope, effective/checked/expires dates, disposition (reviewed/withdrawn/candidate), supersedes IDs, synthetic=true, title and snippet. Scope keys: catchment, place, jurisdiction, role, activity, channel, locale. Roles: selling, operating, procurement, delivery, onboarding. Locales: te, hi, en. Case rows: id, query, asOf (civil day), scopes (possibly empty). Judge rows: id, relevant IDs, critical IDs (subset), abstain, and unsafe lists for wrongScope, stale and unsupported. Candidate inputs reject embedded judge labels.

## Interpret results

- Precision@K is fixed-K on answerable rows; precision of returned records divides by items emitted. Critical recall uses independently curated required IDs. Score expected/actual abstention, false abstentions and false answers separately. Unsafe rates count explicit independent labels per returned item and case; null means zero denominator.
- UTF-8 bytes measure the selected JSON payload array. Estimated tokens = bytes/4 rounded up, not a tokenizer or pricing claim. Timings measure the local gate and repeated ranking + serialization only, not model/network/index/real-production latency. Keep counts attached to the corpus and test revision.
- Development results diagnose the tradeoff; they do not select an architecture. The synthetic corpus is not a publisher registry, live source, quoted cost estimate, permit judgment or evidence that any pilot site is ready.