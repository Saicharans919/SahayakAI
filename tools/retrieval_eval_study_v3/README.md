# SahayakAI evidence admission V3 (synthetic study only)

This directory adds an admission wrapper, not a search method, provider adapter,
database, release, policy verdict, or application entry. V1/V2 code and benchmark
results are untouched. Run with an existing Node installation, from the repo root:

    node --test tools/retrieval_eval_study_v3/admission.test.mjs tools/retrieval_eval_study_v2/admission.test.mjs

## Entrypoints and trust boundary

- prepareStudy(syntheticRecords, reviewedLineages).admit(syntheticRequest) is
  the public/candidate-side study entry. Set request.synthetic to true; each
  record has the unchanged V2 synthetic marker. The packet contains admitted
  rows and bounded per-claim statuses only, not raw requests, the catalog,
  rejected row IDs, conflict witness IDs, or quarantine ordinals.
- prepareJudgeStudy(...).diagnostics() returns only quarantine row positions,
  reasons, fields, and counts; no raw rejected text or identifiers are returned.
  Call it only in the local independent judge harness. The separate entry is a
  data-flow boundary, not a production authentication or permission system.
- The input is fixed synthetic JSON owned by a study steward. Never accept a
  founder- or model-provided lineage or review certificate. No live sources,
  personal identifiers, actual location/market facts, or real legal decisions
  belong in this fixture. An admitted row is evidence in the exercise only.

## Governing evidence

A request explicitly sets type: rule and purpose: governing_rule. Do not guess
that purpose from text, a title, ranking, or a numerical authority rank.
Supply one complete, reviewed lineage packet per exact claim, scope (all seven
V2 keys), purpose, and exception set:

    {
      synthetic: true, release, reviewedBy, reviewRef, checked, expires,
      type: "rule", purpose: "governing_rule", claim, scope, exceptions,
      versions: [recordRevisionId, ...],
      precedence: [{ winner, over: [recordRevisionId, ...],
                     reviewedBy, reviewRef, checked, effective, expires }, ...]
    }

The packet lists the complete matching synthetic inventory, including historical
predecessors, withdrawal records, pending candidates and precedence history.
V3 independently compares that membership with exact raw rows and V2-validated
rows. It does not prove external inventory completeness or verify an authority,
signature, or reviewer. No cross-release persistence is attempted; a steward
must carry forward tombstones and prior certificates rather than omit them.

Use the existing V2 lifecycle for validated same-source supersession. A
reviewed governing version may be replaced only by a reviewed decision edge
or explicitly withdrawn by a reviewed decision tombstone. An optional or
conflict-only successor that names such a predecessor as superseded holds the
family instead of retiring the predecessor. A future or unreviewed edge does
not take effect. Optional lead rows are not competing governing versions.
Multiple live decision versions
require one current, case-scoped proof covering every live alternative. Equal
wording, equal meaning, higher rank, a renamed revision or a fresh review date
does not resolve precedence. Conflicting, incomplete, stale, or expired
governing proof returns no governing rows for ranking. A recorded loser is not silently promoted when the preferred version
or certificate lapses, even if an older certificate remains current. This holds
for its successors through exact, validated, known governing revision edges
(including decision tombstones). A selected successor with an unreviewed or
otherwise unavailable governing predecessor holds its family as incomplete;
a precedence certificate cannot fill that gap. An unreferenced candidate is
not by itself a governing conflict. Matching text or publisher names alone do
not establish lineage, and unrelated sources or scopes do not inherit suppression.
A new current certificate for the surviving version can reverse that suppression
only if it explicitly covers the earlier winner, starts later and was checked no
earlier. A governing
block/conflict suppresses governing rows across the packet even when the
governing claim was optional. Exact optional advice and independently scoped
observations remain distinct.

V2 shape/safety checks, trade versus publication dates, exact quote unit,
quantity, destination, amount basis, and blank versus explicit zero still apply
to their own claim types. There is no national or neighboring fallback, market
rate, commercial or policy eligibility claim, or change to the original rankers.
Before any broader use, independently retest this exact source freeze; do not
treat the local tests or a passing synthetic packet as product evidence.
