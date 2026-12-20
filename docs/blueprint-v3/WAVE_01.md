# Wave 1: offline browser jury handoff

## Runnable now

- Pinned browser source: `1cb50266c5bcdb92dfcb10e340ae6ff9e75041a8` on `feat/sahayakai-os-v2`.
- Artifact: `SahayakAI-web-1cb50266c5bc.zip` (89,929 bytes). SHA-256: `a1eae531ff977666354583f6e9388e9179f77bb2e3151c72629484d17891cd4a`.
- Extract it completely. Open `web/index.html` in Chrome. Read `START-HERE.txt` and `WALKTHROUGH.txt`. No backend, Internet, database, account, or Android toolchain is required.
- To reproduce from the repo root with existing Node/Playwright dependencies and desktop Chrome: `python -B release/blueprint-v3/package.py build --revision 1cb50266c5bcdb92dfcb10e340ae6ff9e75041a8 --out-dir "<output folder>"`. Use the verifier and rollback procedure in [OPERATIONS.md](OPERATIONS.md).

## Recorded evidence

| Lane | Owner / independent review assignment | Result |
| --- | --- | --- |
| Shared journey and release | A04/A09/A27, independent A25/A26 | Four isolated offline Chrome runs against the exact archive after fresh extraction (Telugu laptop and narrow, Hindi narrow, English laptop); all 15 member checksums validated. Explicit reserve correction, alternate arithmetic, quote gap, cancel, masked bilingual export, opt-in step resume, reset and separated protected lesson. |
| Design comparison | A03/A05/A06, independent A25 | 27 browser runs and 162 checked states across three designs, three languages and three viewport/text combinations. Desk-informed hypothesis only; no field winner. |
| Android source | A08, device review pending A23/A25 | `6592704`: 6 host tests and three 320px, 200%-text Chrome rehearsals. Java source syntax parsed using JDK 17. SDK preflight stopped before producing an APK; no signing, emulator, install, TalkBack or Android runtime evidence. |
| Cash, evidence and feature policy | A13/A14/A16 with local integration review | `b757a63`: 90 isolated tests, no live route or database wiring. `5e592e9` adds public capability projection and 12 focused tests (102 isolated tests total); no grants conveyed by the hints. |
| Inherited money handling | Independent A25/A26 | 26 pure compiler fixtures passed both local extraction and contradictory stub-provider paths. Extra checked examples: 10 tiffins for Rs 100 total records Rs 100, Rs 100 each records Rs 1,000, and Rs 120 ingredients is an expense, not revenue. These were v2 compiler tests, not production or v3 speech tests. |
| Operations and launch | A24/A28 | `b6a026a`: [operations runbook](OPERATIONS.md) and [consented adult pilot plan](PILOT.md). No outreach, field trials, payments, or deployment occurred. |

Chrome viewport emulation is not an Android or physical phone test. The supplied receipt, office information and business scenarios are fictional. Microphone input, live OCR, live government/provider calls, real financial/approval writes, person-tested native-language copy, hosted release and release-signed Android package are not part of this release. The downloadable plan is local text, not a submission or verified PDF. The older v2 system was not replaced.

## Next gate and backout

Run the [coverage report](coverage/README.md) before proposing the next activation. The 144 proposed switches are not a completed inventory of shipped features. Do not enable a new feature by changing the preset or by treating a consumer's display hint as authorization. The next integration is an independent staging-only exercise for server-authoritative capability decisions and durable approval receipts using disposable data, together with an approved local-only Telugu voice readiness trial. Keep the checked ZIP pinned while developing either workstream. A licensed SDK, authorised signing and real devices remain prerequisites for the Android release.

Back out the rehearsal by closing the failing archive and using the last independently verified archive or text walkthrough; do not reset the existing checkout or change the application's database. Git push remains unattempted: no remote is configured, and no hosted destination was inferred.
