# Founder Canvas: actual React copy inventory

**Source pin:** `709e9b82f0bf94d13a692e7cbc2e90b7611f7347`. This is not the earlier offline ZIP inventory, the app-wide language menu, or a release-readiness assessment. The existing Telugu, Hindi and English internal Canvas is still opt-in/default-off and the other nine locales are not enabled on this route. All twelve have the same release standard.

| Locale | Copy status | Home (1) | Intake/cost (57) | Customer (18) | Written quote (44) | Plan review (24) | Question (23) | Operating (29) | Present | Missing |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| as (Assamese) | Not drafted here | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 196 |
| bn (Bengali) | Not drafted here | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 196 |
| en (English) | Internal active text | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| gu (Gujarati) | Not drafted here | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 196 |
| hi (Hindi) | Internal active text | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| kn (Kannada) | Inactive draft | 1 | 56 | 17 | 44 | 24 | 0 | 0 | 142 | 54 |
| ml (Malayalam) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| mr (Marathi) | Not drafted here | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 196 |
| or (Odia) | Not drafted here | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 196 |
| pa (Punjabi) | Not drafted here | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 196 |
| ta (Tamil) | Inactive draft | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |
| te (Telugu) | Internal active text | 1 | 57 | 18 | 44 | 24 | 23 | 29 | 196 | 0 |

The report follows the exact committed keys, not word counts. It reads named Git blobs and one exact SHA-256-checked Tamil review pair added after the source pin. Only explicit manifest entries with test pairs count; it does not execute draft code or import legacy packs. Each older draft key is compared against all three historical/current source strings. No present draft key had source drift or a missing/mismatched token at this pin. Unknown/missing text is never filled from another locale or surface. `needs_recheck` is separate from `missing` and would withhold copy credit for changed source wording or mismatched placeholders. The quantity label `costRowFor` alone takes `{n}`; the existing pack tests verify the token reaches the correct React label.

- **Tamil** combines the actual-app base (`998de7b`), written quote (`666e01b`) question/plan plus two deltas (`1371c7f`), and the verified 29 operating keys against `709e9b8`. All 196 bindings remain inactive review drafts.
- **Kannada** is pinned to `207cadf`; missing are `costRowFor`, `reviewAgain`, all 23 question and all 29 operating keys.
- **Malayalam** matches copy through `b5e3a85`; all 196 bindings remain inactive review drafts.
- **Other six** have no registered actual-app draft pair at the pin. Older demos and app-wide labels are not substitutes.

Copy parity does not prove the wording sounds natural, that a localized question routes safely, that native digit input/IME works, or that large text, keyboard/focus and assistive technology work on the device. The three internal locales have bounded offline synthetic routing evidence; this inventory proves no further routing, device/IME, AT, native review, ASR or TTS readiness. The exact-number module by itself proves neither localized input nor speech. The public-directory contract is closed and adds no current visible strings.

**Next copy slice:** Kannada's two amendments and 52 question/operating keys. Keep Tamil and Malayalam off even with complete copy. Native wording, language-specific routing/safety checks, and accessible rendering/input on the intended device are separate next gates.

From the project root:
```sh
node frontend/src/features/founder_canvas/locale-review/founder-copy-coverage.mjs
node --test frontend/src/features/founder_canvas/locale-review/founder-copy-coverage.test.mjs
```

To advance the inventory: update the explicit source pin and scopes; register only a named draft/test pair and its exact historical source pin and scopes; then rerun the inventory and corresponding copy tests. If a pair is verified after the binding pin, admit only the explicitly named, hash-checked files until the next reviewed inventory pin. Update this brief from the resulting counts, not from repository-wide file names or older preview coverage.
