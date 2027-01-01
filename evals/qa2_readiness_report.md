# QA2: what the submission can demonstrate

**Evidence snapshot: 1 January 2027.** This curated report is not a database dump or certification. No customer records, provider credentials, audio, private screenshots or raw provider responses belong here.

| Question | Evidence | Limit |
|---|---|---|
| Does the integrated code pass CI? | On approved main `35b1ca1`, [ordinary CI](https://github.com/Saicharans919/SahayakAI/actions/runs/53027593374) and the [mock planner browser proof](https://github.com/Saicharans919/SahayakAI/actions/runs/53027593352) passed. | Mock browser responses are not live model output. |
| What did the hosted check cover? | Render g2 `2567cfb`: signed-out English guided rehearsal; separate confirmation for municipal work area and food questions; Leave clears practice. | Not a live model, personal account, physical-device voice test, or a fresh hosted check in all three languages. |
| Did the planner ever complete a genuine run? | **31 December private Run4:** 3/3 admitted typed Gemini turns; 12 provisional phases, 0 founder-reviewed, zero business writes. The separate unsaved cash preview found a ₹500 day-2 shortfall. | Worktree evidence corroborates `7fd33b8`; the original report lacks an embedded commit ID. The cash calculation is not a model result or a linked transaction. Not a new combined voice proof on January main. |
| How did the prior attempt differ? | [30 December private run](../docs/handoffs/LOCAL_FOUNDER_BROWSER_DEMO.md#recorded-results-on-30-december-2026): the reviewed synthetic clip was recognized; two planner attempts held with HTTP 503. | A speech success did not make either held planner request a success. |
| Is policy or an office listing verified? | The tracked seed at this baseline has **11 rows** with placeholder source hashes and null review dates. The five-catchment register holds research observations; some official URLs support deliberate navigation. | Status names, vector counts, entry names and URL availability do not verify current legal applicability, reuse rights, office contact, open intake or benefits. No normative rule is signed off by this report. |
| How good are the language and voice paths? | The [mock Arena](arena_report.md) scores text fixtures. The [Telugu voice plan](telugu_benchmark_template.json) contains 49 synthetic test cases including controls. | No new ASR/TTS, WER, latency, accent, human comprehension, or native quality measurements. |
| What does the Blueprint coverage inventory say? | At this snapshot, 7 of 144 switches have a verified web **fixture**, 137 have no recorded fixture. Full-scope states: 7 in progress and 137 proposed. | Running the generator reads existing receipts. It does not authorize a pilot or rerun a browser. |

## What remains for a broader release

- Independent stewardship of exact source versions, applicable fields, rights, expiry, withdrawal and local scope before admitting a policy conclusion.
- Native-speaker review of draft scripts, then separately consented speech/device checks. Report the denominator, conditions, unsupported paths and holds instead of claiming parity.
- Final actual submission footage and portal checks are separate from CI. Any new live private voice run requires its own operator approval and evidence.

For a repeatable inventory, run `python -B docs/blueprint-v3/coverage/report.py` from the repository root. For decision logic, use the [Blueprint-v3 revision](../docs/blueprint-v3/SahayakAI_Blueprint_Revision_Decision_and_Operations.md). The optional disposable-DB counter exporter produces a **private** diagnostic, not this public report.
