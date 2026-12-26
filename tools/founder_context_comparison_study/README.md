# Frozen offline founder context comparison

Run the local test:

    node --test tools/founder_context_comparison_study/comparison.test.mjs

This fills a missing orchestration step: the raw context studies V1/V2 score
already-paired projections, and the neutral adjudicator scores one fixture.
Neither freezes an exact multi-method batch before label access or verifies
its complete roster when replayed. V1/V2 stay frozen. Their outputs do not
contain the neutral contract's independent qualifier assertions, so no shim
fabricates them and this runner does not turn those baselines into measured
model calls. This first runner accepts **offline-fixture** submissions only.
Bundled tests use newly authored, open synthetic fixtures, not the independent
sealed sets. No network, application import, provider/model, rollout or
commercial facts enter this work.

## Separate files and phases

Supply real local UTF-8 JSON files only when running your own synthetic
experiment. No data files need to be committed for the included tests.

- `cases.json`: `{version:"founder-context-comparison-cases-v1",cases:[...]}`,
  with the neutral checker's synthetic `{synthetic:true,id,revision,raw,uiLocale}`
  per case. One row per unique case ID, exact revision; no gold, output,
  private or real founder messages. To compare edit/undo variants in one
  batch, use different fixture IDs; independently stale check is per row.
- Each method file has `{version:"founder-context-comparison-method-v1",
  method:{id:"fixture-…",revision:<positive-integer>,kind:"offline-fixture"},
  rows:[...]}`. Rows are the existing neutral
  `founder-context-proposals-v1` envelopes, including the case ID and
  revision (empty suggestions is an explicit method abstention). A method
  identity is a declared opaque fixture label and revision plus its exact
  bytes hash. It is not an execution/model attestation. At least two method
  files, distinct method IDs, and exactly one method row per current case.
- Observer labels are held separately:
  `{version:"founder-context-comparison-observer-v1",reviews:[...]}` with the
  neutral checker's `founder-context-synthetic-review-v2` rows, including
  exact private-to-the-study `snapshot:{raw,uiLocale}` and independent expected
  field annotations. Review scope must be exactly the same roster and
  revision, never copied through the method envelope or freeze output.
- `freeze` opens no observer file. Its small output contains a manifest and
  the canonical manifest digest. That manifest identifies exact raw case
  and method-bytes hashes, stable method identities, and source hashes for
  this runner and its frozen checker/study stack plus the Node version.
  Changing harmless JSON whitespace, candidate values, method revision,
  engine bytes or Node version makes this a different experiment.
- Save the freeze JSON and **record the printed `sealSha256` independently
  before unblinding**. `replay` requires both seal file and that separately
  recorded digest. It first validates exact roster/revision and sealed bytes,
  then opens the observer once. This is an audit/checkpoint procedure, not
  trusted time, authenticated provenance, or proof that the person who ran
  it did not already have access to the labels.

From repository root (shown with placeholder synthetic inputs):

    node tools/founder_context_comparison_study/comparison.mjs freeze cases.json method-a.json method-b.json
    node tools/founder_context_comparison_study/comparison.mjs replay <recorded-seal-sha256> seal.json observer.json cases.json method-a.json method-b.json

Commands only print output or a fixed error reason. They do not create files.
Keep input cases, method artifacts, and observer labels out of ordinary logs.
Use only author-controlled, benign synthetic files; the prior checker's
format/marker checks do not protect production or detect arbitrary PII.
The aggregate records the observer bytes digest for replay provenance. A
different observer file is a different judgment; it does not change the
candidate freeze.

## Reading results

The result contains only overall metrics per method and per supported field,
no case ID, raw/locale, review label, literal grounds, or per-row decision.
Keep proposed rows, parse-valid rows, explicit synthetic semantic matches,
safe unknown, missed known, hard rejects and hard failure cases separate.
The targeted clarification field has its own count. A broken method
envelope, blocked case, ambiguous duplicate or skipped known field is not
successful abstention. Review validation is independent of method presence.
No calculation here claims local evidence, permission, policy or a winner.
