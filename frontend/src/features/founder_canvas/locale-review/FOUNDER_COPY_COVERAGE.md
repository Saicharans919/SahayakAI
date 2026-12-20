# Founder Canvas: actual React copy inventory

**Source pin:** `709e9b82f0bf94d13a692e7cbc2e90b7611f7347`. This is not the earlier offline ZIP inventory, the app-wide language menu, or a release-readiness assessment. The existing Telugu, Hindi and English internal Canvas is still opt-in/default-off and the other nine locales are not enabled on this route. All twelve have the same release standard.

**Prior scoped copy coverage (241 each, at `afeb8b0`):** The 196-key table below is the immutable baseline. The first checked review overlay (`current-delta-south` and `current-delta-east`) adds 16. The novice overlay (`novice-delta-south` and `novice-delta-east`) adds 29 and replaces two existing bindings: the direct written-quote cue and the primary Trial Review label. Telugu, Hindi and English have internal runtime bindings. The other nine remain disabled; none of their review files is imported by the app. The separately gated, sample-only Telugu transcript panel is outside the shared scope.

**Later wording:** The internal build changes `planReview.pickBuyer` and `planReview.pickSignal` at `21da493` without adding a binding. The checked `recap-next-step-delta` pair covers these two replacements in all nine inactive drafts; it is not imported by the app.

**Writer and solo rehearsal overlay (249 shared bindings at `b358dce`):** `writer-delta-east` and `writer-delta-south` add eight blank-editor wording-help bindings and replace `firstCustomer.noSpend` with the solo rehearsal wording from `82c26e9`. Review-only drafts, not available in the runtime.

| Locale | Copy status | Home (1) | Intake/cost (57) | Customer (18) | Written quote (44) | Plan review (24) | Question (23) | Operating (29) | Present | Missing |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| as (Assamese) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| bn (Bengali) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| en (English) | Internal active text | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| gu (Gujarati) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| hi (Hindi) | Internal active text | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| kn (Kannada) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| ml (Malayalam) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| mr (Marathi) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| or (Odia) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| pa (Punjabi) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| ta (Tamil) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| te (Telugu) | Internal active text | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |

The report follows the exact committed keys, not word counts. It reads named Git blobs and the exact SHA-256-checked additional review pairs added after the source pin. Only explicit manifest entries with test pairs count; it does not execute draft code or import legacy packs. Each older draft key is compared against all three historical/current source strings. No present draft key had source drift or a missing/mismatched token at this pin. Unknown/missing text is never filled from another locale or surface. `needs_recheck` is separate from `missing` and would withhold copy credit for changed source wording or mismatched placeholders. The quantity label `costRowFor` alone takes `{n}`; the existing pack tests verify the token reaches the correct React label.

- **Tamil** combines the actual-app base (`998de7b`), written quote (`666e01b`) question/plan plus two deltas (`1371c7f`), and the verified 29 operating keys against `709e9b8`. All 196 bindings remain inactive review drafts.
- **Kannada** combines the unchanged `207cadf` base with the verified `709e9b8` changes: `costRowFor`, `reviewAgain`, 23 question and 29 operating keys. All 196 bindings remain inactive review drafts.
- **Malayalam** matches copy through `b5e3a85`; all 196 bindings remain inactive review drafts.
- **Marathi** has all 196 bindings at `709e9b8` as an inactive draft. It shares Devanagari with Hindi, not copy or routing.
- **Bengali** has all 196 bindings at `709e9b8` as an inactive draft. It has its own copy, despite sharing decimal digits with Assamese.
- **Gujarati, Gurmukhi Punjabi, Odia and Assamese** each have all 196 pinned bindings as distinct inactive drafts. Assamese does not fall back to Bengali.

Copy parity does not prove the wording sounds natural, that a localized question routes safely, that native digit input/IME works, or that large text, keyboard/focus and assistive technology work on the device. The three internal locales have bounded offline synthetic routing evidence; this inventory proves no further routing, device/IME, AT, native review, ASR or TTS readiness. The exact-number module by itself proves neither localized input nor speech. The public-directory contract is closed and adds no current visible strings.

**Next language gate:** Keep all nine additional packs off. Review wording with native speakers in the rendered flow, then verify language-specific routing, accessible rendering and input on the intended device, and speech separately.

From the project root:
```sh
node frontend/src/features/founder_canvas/locale-review/founder-copy-coverage.mjs
node --test frontend/src/features/founder_canvas/locale-review/founder-copy-coverage.test.mjs
```

To advance the inventory: update the explicit source pin and scopes; register only a named draft/test pair and its exact historical source pin and scopes; then rerun the inventory and corresponding copy tests. If a pair is verified after the binding pin, admit only the explicitly named, hash-checked files until the next reviewed inventory pin. Update this brief from the resulting counts, not from repository-wide file names or older preview coverage.
