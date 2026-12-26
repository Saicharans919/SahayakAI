# Synthetic public observation release continuity preview

    node --test tools/public_observation_release_study/release-preview.test.mjs
    node tools/public_observation_release_study/release-preview.mjs inspect synthetic-review-request.json

Use only fictitious `fx-…` codes and the prescribed reserved `.invalid`
locators. The pure entry is `inspectReleaseCandidate(input)`; the CLI only
reads one explicitly supplied local JSON file and prints a fixed report.
There is no publish, apply, price, database, API or trusted-reader function.
No real record, personal detail, app import, permissions or outreach.

## Why this seam exists

`frontend/src/features/founder_local_journey/public-observation-handoff.ts`
checks one exact current, review-bounded release/record/request. It explicitly
does not issue a runtime reader or prove publisher authority. The existing
`backend/app/services/knowledge/blueprint_reconcile.py:358–387` already
previews generic scope release history, and retrieval V3 checks in-packet
governing lineage. This separate experiment exercises the missing immutable
**observation inventory and release predecessor**, not a new ranker, public
evidence picker or implementation of the earlier handoff.
It corresponds to the evidence lifecycle in `docs/blueprint-v3/EVIDENCE.md`
and the documented date, reuse and withdrawal boundaries of EVID-05/EVID-10.

## Local fixture contract

- Input is `{version:"public-observation-fixture-preview-v1",synthetic:true,
  asOf,catalog,previous,expectedPrevious,candidate}`. Civil dates are
  explicit Gregorian dates, never inferred from machine time, location or
  publication day. The stand-in authority catalog is separate from the
  candidate. It is fixed to an exact pin and fingerprint for this slice;
  changes/rotation require a separately stewarded process. It maps a closed
  fictional scope and review window to a single publisher, row reviewer and
  documented reuse reference. The declaring release reviewer differs from
  the row reviewer. None of this proves reviewer identity or authorization.
- Each `reviewedFixtureCandidate` release has its own exact pin, catalog
  stamp, publication and reviewed/expiry dates, reviewer/reference and full
  immutable record inventory. Bootstrap uses revision 1 and no predecessor.
  A transition requires the previous release object and a separately retained
  expected `{pin,fingerprint}`; the candidate's parent must exactly equal it.
  Copy the prior report's stamp only as an experimental checkpoint, never as
  permission. The fingerprint is SHA-256 over canonical semantic JSON with
  sorted object keys; array order remains part of the fingerprint. The local
  study does not authenticate an external predecessor or prove completeness.
- A reviewed candidate record supplies exact role/selling locality, market,
  channel, commodity, form, variety, grade, trade day, statistic, original
  publisher and row locator, document publication day, separate reuse
  reference/locator/checked/expiry and review reference/reviewer/due dates.
  Only explicit selling wholesale observations in INR appear in this scope:
  denominator and applicability each need a known, identical unit and an
  explicit number 1–500. No quantity scaling or implicit tax, delivered price,
  actual price values or reuse permission may be fabricated. No URL is
  fetched; the canonical fixture locator is not a market reference.
- Append new record revisions or an explicit dated, reviewed withdrawal.
  Every earlier entry including any ancestors or withdrawal must stay
  identical. Exact scope and original publisher authority cannot mutate under
  the same record family. Corrections must have exact consecutive lineage
  and not be backdated into the previously reviewed release. Duplicate
  revision, unknown issuer, or multiple families for the same observation
  subject abstain. Without an independently verified immutable original row
  identity, denomination, units and intended quantities do not distinguish
  separate subjects or let a renamed/alternate source reopen a withdrawn
  one. Full original numeric and unit terms still match exactly within a
  family; no conversion or substitute basis is accepted. Separately dated
  or exactly scoped other markets are independent. A withdrawal is terminal in this preview; an expired
  correction never revives a predecessor. A review window and reuse rights
  are inclusive only to their recorded last valid day; expiry returns no
  current metadata count for the affected family.
- Report `syntheticMetadataOnly` is a shape and continuity finding, not an
  approved observation or authority. It returns a fixture release stamp,
  aggregate current/expired/nonhistorical/withdrawn counts and an explicit real-steward
  requirement; no original locator, row IDs, quotes, rates or reader. Invalid
  inputs return one fixed reason and no snapshot.

Release transaction/promotion, independent publisher and original locator
verification, actual legal reuse clearance, reviewer ownership, genuine
withdrawal feed, warm-cache/UI invalidation and route-level revalidation all
remain outside this synthetic preview. An independent reviewer should rerun
the exact tests and new counterfactuals before this design is considered for
any separate real-data work. No record may be activated or inserted on the
basis of this tool.
