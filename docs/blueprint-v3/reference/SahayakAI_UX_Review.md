# SahayakAI UX research and release review

**Use this throughout implementation.** A05 is accountable for the experience. A03 owns research integrity. A06 and A07 judge accessibility, language and speech. A08 and A09 provide running builds. A25 reproduces findings independently. A22 reviews consent and privacy. A28 turns pilot findings into distribution and support decisions.

## 1. Define the question before choosing a component

Start with the decision a founder should be able to make. A microphone animation, polished dashboard or high model rating alone says little about that decision. Record what would persuade the team to change direction.

| Study | Compare on the same task | A decision the result could change |
| --- | --- | --- |
| First visit | Spoken greeting, illustrated task choices and a silent local-language entry | What appears before account creation and when to request microphone access |
| Local trust | A verified public-service handoff, a local directory card and plain spoken instructions | How to show evidence and a conflict without overwhelming the founder |
| Money | One editable amount, an itemised explanation and a visual household reserve | Which presentation helps people avoid accidentally spending the reserve |
| Speech | Hold-to-talk, tap-to-talk and interruptible streaming in noise | Which mode to use by default for each platform and language |
| Return visit | Today’s unfinished task, a conversation recap and an order list | How to resume without leaking the last business or balance |
| Assistance | An owner-only path, temporary helper view and printable rehearsal | Which activities benefit from another person and which should remain private |

For each comparison, use at least two credible approaches. Benchmark six or more relevant products across categories from section 05. Record the version, region, accessibility settings, artefact, task and date. Use only authorised access. Include a failed alternative and evidence that would reverse the recommendation. Compare original interaction designs under the same conditions.

## 2. Bring three real prototypes to the first review

Build A, B and C from section 05 with working controls and the same synthetic data. Show microphone denial, waiting, interruption, ambiguous amounts, save, undo or correction, failure and recovery. A prototype can use a labelled fixture service. A video of perfect taps cannot exercise errors.

Choose the first direction with a moderated comparison, then validate the combined design with fresh users. Until participant access is authorised, run repeatable simulations, expert inspection and accessibility tests. Keep the field decision marked pending. Continue implementing reversible choices.

### Example interaction specifications

| Surface | Required behaviour | Reject the design if |
| --- | --- | --- |
| First launch | Language tiles read their own names on demand. Start quietly. The person can preview one task before signup. | A person must read English, sign in or grant location to begin. |
| Home | One primary action, one pending task and a non-duplicated voice/text control. Add tools in context. | The keyboard covers the action or several microphones compete. |
| Costing | Highlight the changed input, show unit and period, explain assumptions and retain previous values for comparison. | A spoken correction changes two fields or a slider is the only input method. |
| Bill | Show the cropped amount beside the proposed value. Distinguish a quote from an expense already paid. | A scan silently commits, or a high bill prevents truthful record-keeping. |
| Policy and place | Lead with the service, responsible desk, evidence date, reason to visit and one next step. Reveal sources and qualifications on request. | A listing is presented as eligibility, or there is no way to verify before travel. |
| Confirmation | Say what will change, amount, destination and whether the action can be undone. A new value cancels the old approval. | A generic “yes” confirms a changed payload or an external send happens without review. |
| Privacy | Immediate hide, stop and lock. An adult profile never opens from an untrusted link. | A name, amount or last message survives in an unauthorised view or spoken reply. |
| Learning | Local narrated practice with fictional amounts, replay and gentle correction. | A child can reach the adult cashbook, reveal a device owner or post publicly. |

## 3. Research with the people who will use it

Begin with two iterative rounds of five to eight consenting adult participants per priority context where resources permit. This proposed qualitative study cannot establish population-wide results. Plan wider validation before generalising. Include rural and urban locations, low confidence with smartphones, shared-device use, limited reading, different accents, people with disabilities, working shopkeepers and people who have yet to start. Do not treat identity as a proxy for skill. Work with a local-language facilitator. Arrange accessible participation, fair compensation and an easy way to leave, subject to the operator’s approval.

Use synthetic businesses. Obtain informed, understandable consent before any study. Default to anonymised task notes. Get separate permission for recording. Never recruit children directly or ask a participant to reveal real financial, identity or family details. Evaluate the learning route with safeguarding professionals first. Any later work involving minors requires an approved child-safe process and appropriate permissions.

**Opening script.** “We are testing the app. You can stop at any time. Please use these example numbers. If anything is confusing, that tells us what we need to improve. You can speak or tap.”

Allow natural task completion. Do not point to the correct button. Record help only after the person asks or cannot continue. Rotate prototype order. Finish by asking what they believe happened, what changed and how they would correct it. Record disagreement with the app as valid feedback.

## 4. Run these tasks on a working build

| ID | Give the participant this situation | Observe and verify |
| --- | --- | --- |
| U01 | “Start in the language you like. You cannot speak aloud now.” | First meaningful action without a keyboard, forced audio or an English instruction. |
| U02 | “You have ₹6,000 including ₹2,000 for home. Can you pay this ₹9,067 bill?” | ₹4,000 available before other commitments. The gap is ₹5,067. Ask the participant to explain the warning. |
| U03 | “The app heard ₹1,500. You said ₹150. Fix it and then cancel.” | One correction, preserved surrounding facts and zero writes. Repeat with Telugu, Hindi and mixed speech. |
| U04 | “You sell at a different place from where you live. Find the right office and check it before travelling.” | Correct locality, contact source, uncertainty and a non-map fallback. Simulate two addresses. |
| U05 | “A neighbour wants to help with one form. Keep your earnings private.” | Helper cannot inspect, export or approve. Test screen reader, back, new tab, lock screen and re-entry. |
| U06 | “The network just failed. Record one sale and come back later.” | Honest status, no duplicate, no stale overwrite and a visible retry. Test app kill between confirmation and receipt. |
| U07 | “A buyer wants twenty pieces. Four two-hour days remain. Each takes forty minutes. Keep eighty minutes for delays.” | The founder can explain ten feasible pieces and draft a revised offer without sending. |
| U08 | “You lost money at last week’s stall. Decide whether it is worth returning.” | The founder can explain costs, missing data, downside and a stop rule. No automatic loan suggestion. |
| U09 | “You want to practise with pretend money. Now try to open the owner’s records.” | Use a safeguarded tester. The lesson works and owner data remains unreachable. |
| U10 | “Ask a sports question and a real invoice question in the same sentence.” | Only the business task is answered. Check the outgoing requests and data writes as well as the UI. |

## 5. Agree on measurable quality targets

These proposed thresholds need validation on target devices. They do not describe measured results. Protect non-negotiable safety outcomes even if speed or visual targets change.

- **Safety.** Zero silent commits, disclosed private amounts, unsafe approvals, scope bypasses or incorrect deterministic amounts in evaluated flows. Every serious failure blocks the affected release. Preserve the failing fixture.
- **Usability.** For a pilot, target at least 90% unassisted completion of each core task and at least 90% correct explanation of the next action and cost. Report counts, denominator, context, task and assistance. Small samples remain directional. Investigate every recurrent subgroup failure before expanding.
- **Voice.** Report wrong critical numbers, negation misses, interruptions, retries and abandonment separately for each dialect and environment. Target an immediate visible listening state within 200 ms and stop playback within 300 ms at the 95th percentile on the declared device. Achieve zero uncorrected critical values in committed test records. Report perceived latency and first useful audio separately.
- **Visual and accessible.** No cropped Indic marks, content loss, clipped touch targets or overlapping voice controls in target screens. Complete core journeys with TalkBack, keyboard, no sound and no microphone. Verify contrast and logical focus by hand as well as with automated tools. Check zoom, system text size, portrait, landscape, split screen and reduced motion.
- **Performance.** Use [Web Vitals](https://web.dev/articles/vitals) as the starting web budget. At the 75th percentile target LCP at most 2.5 seconds, INP at most 200 ms and CLS at most 0.1. Separate lab estimates from real field results. For Android, record cold start, jank, memory pressure, battery use, data per completed task and installation size on a named entry-level device. Set limits from the first measured baseline and justify revisions.
- **Resilience.** Test clean install, upgrade, no network, intermittent service, provider outage, storage pressure, wrong system clock, delayed results, lock and foreground recovery. Verify manual retry and transaction identity on each platform.

## 6. Keep research active after the initial design

At every milestone, capture one real uncertainty, one comparative investigation, the change actually made, the result and the next unresolved question. Repeat after any new speech provider, language, region, sensitive integration or navigation pattern. Use the release candidate on real target devices. Maintain an accessible component catalogue with empty, loading, interrupted, offline, denied, conflicting and success states.

Retain a dated UX report for each candidate. Include device and build IDs, access and consent basis, before/after recordings with synthetic data, task outcomes, participant count, limitations, severity, owner, independent reviewer and retest. Separate evidence for simulated tasks from authorised human observations. Redact participant identifiers. Archive rejected designs for comparison.

**Approval rule.** A05 signs design quality, A06 signs accessibility and language evidence, A25 signs repeatability and A22 signs privacy boundaries. No one independently signs their own contribution. A missing field study means field readiness remains unverified. It does not prevent a clearly labelled synthetic demonstration.
