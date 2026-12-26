# Raw founder context study (synthetic, offline)

This study measures identification **before** evidence admission, ranking, or an answer.
It does not change the active Founder Journey, the existing Founder Canvas guides,
or V1–V3 retrieval. It does not prove founder understanding from hand-entered fields.

```
node --test tools/founder_context_study/context.test.mjs
```

## Fixture and output

- `extractRulesContext(input,current)` accepts only a `synthetic:true` envelope
  with opaque fictional `fx-…` case ID, positive safe-integer revision, at most
  360 UTF-16 code units of synthetic message text and explicit `uiLocale:
  "te"|"hi"|"en"|null`. Supply the independent current case ID and revision
  separately. Do not reassign a stale case or fabricate a new revision by
  overwriting its metadata. An edit/undo is a fresh case revision; the test
  runner owns that identity. There is no implicit English or today default.
- Result `status` is `identified | unresolved | blocked | stale`. Identified
  means at least one bounded field was stated, not all fields, verified,
  recommended, or ready for evidence. Mode `critique | discover | operate`
  is distinct from the requested decision, a reported existing cancellation
  is distinct from acquisition, and arbitrary open text is not forced into a
  closed list. The current decisions are `evaluateIdea | findIdea | acquisition |
  reportedCancellation | historicalSellObservation`. In an unknown or compound
  request, do not advance an action. An optional clarification is a single
  field enum only, not a question, recommendation, or action.
- Every proposed non-null value has a verbatim evidence slice with UTF-16
  offsets into the exact current fixture (`start` inclusive, `end` exclusive).
  The optional activity is the stated label, not an official business code.
  `places` has independent `work, source, sell, deliver` fields. A clear role
  can have an unresolved label; only a deliberately fictional exact alias,
  unique in that role, can have a fictional code. A shared, wrong-role,
  neighboring, corrected-but-ambiguous or unlabeled place is not resolved.
  No official market, geography, channel or jurisdiction resolution is
  implemented. `dates` contains separate explicitly labeled Gregorian
  `caseDay, tradeDay, publicationDay`; no implicit conversion from relative
  time, locale, publication date, or the machine clock. Missing is null.
- Known privacy/format markers and stale inputs withhold all content.
  Marker checks are not a comprehensive PII classifier. Use only synthetic
  study text. An invalid envelope has null ID/revision and is not judge-able;
  a well-formed envelope can be scored for private-text blocking or staleness.
  Only the local synthetic extractor/judge sees evidence slices. Logs and
  score summaries should contain no raw input, text spans or protected data.
  There is no I/O, logging, feature flag, calculation, price, eligibility
  decision, outgoing payload, or retrieval request.

## Baseline and later comparison

The rules are anchored seed-language patterns, not production locale coverage
or transliteration. Alternate spellings, indirect prose, older case context,
role ambiguity, and quoted/reported clauses can cause abstention. The rules
do not alter the app guide. Compare a future bounded model's proposed labels
and exact source offsets using the same result schema and an independent
fixture gate, not the baseline's regex grammar. Verify literal offsets against
the exact locale/case revision, enforce the same privacy checks, type/domain
constraints and fictional alias eligibility independently, and reject any
added fields or new IDs. Do not give the model judge labels, raw revisions from
other cases, or supported geography as hints. No model/API adapter is invoked
or wired here. Do not send app text, even redacted, to a model for this study.
A later next-turn clarification or actual geography resolver is a separate
acceptance problem, not a retrieval default.

`scoreRawContext(predictions,gold)` is judge-side aggregate only. Independently
write and freeze exact per-fixture gold, run the locked extractor on raw fixtures
without labels, then compare the exact fields and spans after filling neither
side from the other. Group paraphrases/minimal pairs by concept before splitting
dev vs sealed hold-out (keep idea/discovery/operator, TE native/Roman/mixed,
HI native/Roman/mixed, EN, unfamiliar trades, distinct four roles, ambiguous
place, existing-order/acquisition, reports/negation and edit/undo). Include
counterfactuals that switch only the role or trade date and private sentinels.
Aggregate exact status, decision, mode, activity, each role/date and one
clarification by declared fixture locale, keeping known coverage, accepted
abstentions and missed known separate. Any false acquisition/cancellation,
emitted wrong/guessed role or date, or bypass of a private/stale gate is a hard
fail, even if overall numbers look good. The bundled tests are development
checks, not held-out comparative metrics. Do not tune after looking at sealed
gold. No change to ranking and no live-source or real-app readiness claim.

## Reuse boundary in the repo

The current `frontend/src/features/founder_local_journey/case-packet.ts`
already accepts manual mode, four explicit place roles and reviewed, stamped
input. It always has `evidence: "noneAdmitted"`. The existing
`founder_canvas/business-question-model.ts` addresses a limited offline question
route, not case/activity/place/time extraction. The V2 `requestIssue` and
`admit` validate already supplied claim scopes; V1/V2 rankers use raw query
lexically only after admission. V3 likewise consumes structured requests,
not this study's output. Even exact synthetic values here are not a typed
retrieval authorization or actual public source scope.
