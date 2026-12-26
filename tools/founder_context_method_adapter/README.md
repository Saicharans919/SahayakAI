# Deterministic V2 adapter for the offline comparison study

This is a genuine proposal producer over the frozen deterministic raw-context
V2, not an invented model or a new broad intent parser. It intersects V2's
actual output with a second, deliberately narrow span-tracing pass. The
baseline manifest is labelled `fixture-deterministic-v2`, revision 1, kind
`offline-fixture` (the runner's transport label for synthetic submissions,
not a claim that proposals were manually created or came from a live model).
No provider, observer inputs, app imports, actual founder text, or policy,
location or price assertion.

    node --test tools/founder_context_method_adapter/method-adapter.test.mjs
    node tools/founder_context_method_adapter/method-adapter.mjs produce cases.json
    node tools/founder_context_method_adapter/method-adapter.mjs coverage cases.json

The CLI only reads existing synthetic files and prints. `produce` emits the
comparison method envelope. `coverage` emits source-pin and aggregate counts,
not candidate content. `buildV2Method` checks the raw V2 source hash before
running. Use fixtures in the comparison runner case format. The study
runner assigns exact case ID, revision, raw and locale; the bridge refuses
stale snapshots before V2. Source-pin checks are release reproducibility,
not model or publisher attestation.

## What maps and what is withheld

The bridge can only emit fields that really exist in the evaluated V2 row.
Their existing literal value ranges must be inside a traceable clause.
Role traces require an explicit owner, predicate and matching value span.
For first-customer acquisition or an actual existing-order cancellation,
required actor, ownership, polarity, speech and actuality assertions carry
original literal offsets. English, selected direct native TE/HI, and
selected Roman/mixed frames are supported on the same contract, not a claim
of coverage of those languages. UI locale is not used to infer script, place
or market. All code-point offsets here are ranges in the original UTF-16
string; aliases and coordinates are never emitted. Date types cannot be
borrowed across trade/publication or used as an as-of default.

Unsupported phrase variants, unlabeled ownership on historical requests,
quoted or complex multi-part clauses, unclear match boundaries, and
clarification without an explicit traceable alternative withhold proposal
even if V2 emits a value. A place phrase alone never becomes a clarification.
No gold or future candidate is accessible to `produce`. Grounding checks
in the bridge mean explicit literal provenance suitable for proposal,
never independent semantic confirmation.

## Replaying with an explicitly supplied offline alternate

`check-selection cases.json candidate.json selection.json` returns a
binding receipt only for an already supplied alternate offline file. To
approve a precise synthetic sample for replay, independently create:

    {
      "version": "founder-context-operator-selection-v1",
      "caseBytesSha256": "<sha256 of exact case file bytes>",
      "candidateBytesSha256": "<sha256 of exact alternate method file bytes>",
      "method": {"id":"fixture-operator-choice","revision":1,"kind":"offline-fixture"}
    }

The id, revision and kind must match the alternate method envelope and be
different from this baseline's id. The method must have exactly one row
per case with the exact revision. The selection cannot launch anything or
prove which system originated a file. No model/provider selection or run
is part of the bridge or this contract. The real future experiment is a
separate authorization. Apply the comparison runner's normal freeze/replay
procedure to the produced baseline and the operator-supplied alternate;
record the seal before the separately stewarded observer is opened.

Tests include an open sample where V2 returned three fields, the bridge
proposed two, neutral parsing accepted two, and separate hand-authored
synthetic review matched two while retaining an explicit known miss.
These labels exercise the separation, not blind independent human accuracy.
The alternate is an explicit offline abstaining fixture for calibration.
Do not treat the example, proposal coverage or parse count as a lead,
permission or proof of comparative usefulness on sealed turns.
