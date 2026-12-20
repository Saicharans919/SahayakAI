# Tamil Wave 10–14 copy review (private, offline)

Open `index.html` as a file in the existing checkout. Leave the repository’s relative folders intact. The fixture is not linked from the app and is not a Tamil language switch, release, or customer-facing demo. Use only its preset controls; there is no editable field.

- **Written quote:** choose either fictional sample, try an unrecorded fee versus explicitly written zero, change the area role or date, and check how the old review is dropped.
- **First order:** compare pending, cancelled and handed-over cases. Use a mismatched split, then review an uncounted cash box, counted zero, a short count, and a match. The digital and unpaid portions are not physical cash.
- **First-customer numbers:** the actual pinned Wave 12 pure parser handles preset Tamil/ASCII time and quantity. Try mixed digits and stale errors after a parser-mode change; reload the preset to make a deliberate correction. This does not test the active first-customer route, keyboard entry/IME or a live language switch.
- **Keep vs Clear:** open the mock dialog, keep the record or dismiss with Escape, then confirm clearing only its synthetic marker. The fixture does not run any typed-clear detector.
- **Delivery area:** try a synthetic invalid selection, leave it unknown, then indicate a fictional broad area and change it or its role. This is scripted copy review, not the app’s address validator or an actual location lookup.
- **Exact text:** expand the inventory for all 143 strings: 70+3 written-quote, 47+3 first-order, and 7+5+8 later additions. Surrounding Tamil scenario captions are fixture text rather than additional release copy.

From the repository root, using the existing Node, Playwright and installed Chrome:

```powershell
node frontend/locale-readiness/fixtures/tamil-late-review/smoke.cjs
```

The standalone smoke runner checks the exact three draft source commits and the pure parser against its Wave 12 pin before using a private offline Chrome context. Chrome’s temporary profile and scratch directory live inside this fixture and are removed after the run. No screenshots or recordings are written. Root font size is 32 px for the 360×800 / 200% text-size test and 16 px for 1280×800 / 100%; this is desktop browser emulation and text scaling, not a physical mobile device or native browser zoom measurement.

The fixture has no live provider, storage, geolocation or speech integration. Page instrumentation does not measure browser-process or OS network activity. Independent Tamil wording/comprehension, assistive technology, device/IME, native typed phrases and consented offline speech still need separate review.

Verified locally in headless Chrome 159.0.8154.112: all 143 strings matched the
committed drafts at both viewports. The five preset flows, keyboard focus,
Keep/Escape/Clear isolation and visible-width checks passed. The file page
requested only the allowlisted fixture and draft/parser scripts; no page
network, storage or speech access was detected. The separate Wave 10–14
source-draft tests passed 15/15. No Tamil speaker or physical device was used.
