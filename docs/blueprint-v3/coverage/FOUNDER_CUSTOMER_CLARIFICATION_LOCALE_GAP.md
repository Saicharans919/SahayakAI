# Founder Canvas: inactive customer-question clarification keys

**Missing-key ledger, not a translation or activation request.** The active owner opt-in Canvas still exposes only Telugu, Hindi and English. No inactive locale is enabled by this ledger. No native-speaker, browser, keyboard/IME, device, assistive-technology or speech evidence was collected here.

- Clarification introduced at `61853729146b56788c93fc976ef4270074f9fd16`; audited current source at `941f9a3853af7fdaeadcf3900d6e9886b0963c8e`. The two values did not change between those pins.
- Scope: `businessQuestionCopy.customerClarification` and `businessQuestionCopy.editQuestion` in `frontend/src/features/founder_canvas/business-question-copy.ts`; draft overlay surface is `question`. The pre-clarification active Question dictionary at `7138cad9034e22be49a6f68fcb42e6200b26c169` had 42 keys per active locale. At the audit pin it has 44, two more in each active locale.
- Read-only AST inspection of all 20 committed inactive draft/overlay modules found neither binding. Do not count the similarly named blank-editor writing help or estimate/selling-area drafts as substitutes.

| Inactive locale | `customerClarification` | `editQuestion` |
| --- | --- | --- |
| Assamese (`as`) | Not drafted | Not drafted |
| Bengali (`bn`) | Not drafted | Not drafted |
| Gujarati (`gu`) | Not drafted | Not drafted |
| Kannada (`kn`) | Not drafted | Not drafted |
| Malayalam (`ml`) | Not drafted | Not drafted |
| Marathi (`mr`) | Not drafted | Not drafted |
| Odia (`or`) | Not drafted | Not drafted |
| Gurmukhi Punjabi (`pa`) | Not drafted | Not drafted |
| Tamil (`ta`) | Not drafted | Not drafted |

**Result:** 18 missing review bindings across nine inactive locales. All six source bindings across the three internal locales are present. This is a count of keys, not localization coverage or readiness for any complete language.

## Where the current check is blind

At the audit pin, **all 125 Node tests in the 21 existing locale-review files passed**, despite the 18 missing additions above. The named historical inventory reads the `709e9b82f0bf94d13a692e7cbc2e90b7611f7347` baseline and reports 196 tracked keys and zero missing for each of these locales. Later overlay suites assert their own explicit subsets, e.g. blank-editor help at `b358dce`, not the current merged Question keys. The inventory's existing `copyKeyStatus` correctly classified both absent draft values as `not_drafted` when passed the current source values in the read-only audit; its pinned report never asks that question. **Green is valid at those declared pins, but it fails open if used as a gate for these current bindings.** This does not show that a test for an already-pinned key would accept its deletion.

## Future review-only gate

1. Register only these two keys in a new additive review pair pinned to `6185372` (or an explicitly re-audited successor), without modifying or repurposing the historical key table, activating locales, or letting another language fill a gap. For each named locale compare its exact two keys and placeholder signatures against the pinned active scope; both have no interpolation slots. Reject missing, renamed, duplicated, empty, malformed, or borrowed fallback entries. In a negative fixture, drop only Odia `editQuestion` while leaving the other eight complete, then rename only Assamese `customerClarification`; report each exact locale/key and fail the current-scope ledger. The genuine unfilled case above must report 18 missing rather than pass a readiness check.
2. In future native read-aloud and teach-back, verify the two options stay alternatives: **finding a first customer** versus **asking about an order that already exists**. The founder can explain the decision in their own words or come back later. The editor label means return focus to the unchanged question, not rewrite, translate, submit, route or close the app. Do not present a customer acquisition step, funding, or a price as the answer to a neutral question.
3. In a later isolated review fixture, render both existing bindings with original question readback, no default route and an explicit Edit control. Exercise a neutral question before providing an idea, direct acquisition, an existing-order cancellation, a quoted or reported question, protected private input, and price/funding co-intent; these controls keep their existing outcomes. At 320 CSS px and 200% root text, verify no horizontal scroll or clipping and a visible keyboard order between the question and Edit. Native input, AT and speech remain separate gates.
