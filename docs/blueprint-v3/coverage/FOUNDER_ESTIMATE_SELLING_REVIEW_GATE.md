# Founder Canvas: estimate and selling-area language review

**Review scope, not activation.** Estimate source: `c6bf094ac2a46686a73643a01aefa37f6a96e46a`. Selling-area behavior and copy: `7138cad9034e22be49a6f68fcb42e6200b26c169`. Only Telugu, Hindi and English are active in the opt-in internal Canvas. Assamese, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Gurmukhi Punjabi and Tamil remain inactive. No native review, rendered test, phone/IME, assistive-technology or speech gate was run for this note.

## Same-key ledger

| Binding | Review action |
| --- | --- |
| `canvas.assumption`, `setupSum`, `trialSum`, `total`, `partialSetup`, `partialTrial` | Use the [54 separate estimate draft entries](FOUNDER_ESTIMATE_COPY_C6BF094_DRAFT.md). Recheck wording against the active source; preserve unknown versus explicit zero, one source per cost, and no real-price or paid/recorded-scope claim. These six already exist. Do not use `writtenQuote.total` for the estimate. |
| `firstCustomer.reviewAgain` | One eligible existing-key replacement per inactive locale, below. The current active wording says plan details changed and asks what to show and watch again. Older drafts describe only a trial or buyer-group change; that does not cover an accepted change to selling area. Do not imply the old wording disappeared or that review verified market demand. |
| `planReview.noSignal` / `planned` and `firstCustomer.pauseNext` / `notSureNext` | **Anchors only**, unchanged at this pin and not included in the overlay. English `noSignal` says not reviewed; active Telugu/Hindi equivalents currently read closer to not chosen. Check both a never-reviewed case and a previously chosen signal awaiting review. If listeners think the words or choice were deleted, consider a separate same-key wording review: Telugu “ఏం గమనించాలో ఇంకా చూసుకోవాలి.” / Hindi “अभी यह देखना बाकी है कि किस बात पर ध्यान देना है।” These are suggestions, not approved copy. |

### Proposed inactive `firstCustomer.reviewAgain` copy

| Locale | Unreviewed replacement |
| --- | --- |
| as | আপোনাৰ পৰিকল্পনাৰ কিছু কথা সলনি হৈছে। কি দেখুৱাব আৰু কি লক্ষ্য কৰিব, আকৌ চাওক। |
| bn | আপনার পরিকল্পনার কিছু কথা বদলেছে। কী দেখাবেন আর কী খেয়াল করবেন, আবার দেখে নিন। |
| gu | તમારી યોજનાની કેટલીક વિગતો બદલાઈ છે. શું બતાવશો અને શેના પર ધ્યાન આપશો તે ફરી જુઓ. |
| kn | ನಿಮ್ಮ ಯೋಜನೆಯ ಕೆಲವು ವಿವರಗಳು ಬದಲಾಗಿವೆ. ಏನು ತೋರಿಸಬೇಕು ಮತ್ತು ಏನು ಗಮನಿಸಬೇಕು ಎಂದು ಮತ್ತೆ ನೋಡಿ. |
| ml | നിങ്ങളുടെ പദ്ധതിയിൽ ചില കാര്യങ്ങൾ മാറിയിട്ടുണ്ട്. എന്ത് കാണിക്കണമെന്നും എന്ത് ശ്രദ്ധിക്കണമെന്നും വീണ്ടും നോക്കൂ. |
| mr | तुमच्या योजनेत काही गोष्टी बदलल्या आहेत. काय दाखवायचं आणि कशाकडे लक्ष द्यायचं ते पुन्हा पाहा. |
| or | ଆପଣଙ୍କ ଯୋଜନାର କିଛି କଥା ବଦଳିଛି। କଣ ଦେଖାଇବେ ଆଉ କେଉଁ କଥାକୁ ଧ୍ୟାନ ଦେବେ, ପୁଣି ଦେଖନ୍ତୁ। |
| pa | ਤੁਹਾਡੀ ਯੋਜਨਾ ਦੀਆਂ ਕੁਝ ਗੱਲਾਂ ਬਦਲ ਗਈਆਂ ਹਨ। ਕੀ ਦਿਖਾਉਣਾ ਹੈ ਤੇ ਕਿਸ ਗੱਲ ਵੱਲ ਧਿਆਨ ਦੇਣਾ ਹੈ, ਫਿਰ ਵੇਖ ਲਓ। |
| ta | உங்கள் திட்டத்தில் சில விவரங்கள் மாறியுள்ளன. எதைக் காட்டுவது, எதைக் கவனிப்பது என்பதை மீண்டும் பாருங்கள். |

## Native review and teach-back (per locale)

Use fictional repair or goods examples only. Ask one native speaker to read the visible text aloud at a normal pace, then ask another listener to explain what they would do before telling them the intended answer. Do not record or treat this as an ASR/TTS test. Record locale, exact wording/source or fixture revision, scenario, paraphrase or problem, and pass / revise / not run; no personal names.

1. **Estimate:** “I wrote ₹10.05 per item for two items. The ₹2.00 extra setup cost is listed; one other charge is unknown.” Ask what belongs in the main amount versus the extra row, what a blank means, and when to enter **0**. Pass only if the listener explains not to include the same item twice, unknown is not free, and the app is adding founder estimates, not looking up prices, recording purchases or taking payment. In the fixture, a blank setup or extra amount keeps the full total unknown. In the preset with only the two blanks remaining, enter explicit zeros: the total should be **2210 paise (₹22.10)**. In active locales exercise ASCII and expected display/input digits (Telugu ౦, Hindi ०, English 0); inactive draft `0` by itself proves no native input or parser integration. A quote remains a separate optional flow; no auto-apply.
2. **Location and review:** Start with a reviewed fictional observation to watch for, then choose **Pause**; repeat with **Not sure**. Ask the listener to distinguish “where you would sell,” “where you would do the work,” and “where you would deliver.” Edit only selling area. A blank, invalid or valid standalone **Check** does not accept that edit; restoring the original area and continuing must leave the signal reviewed. Deliberate **Try/Next**, or **Follow** for an already allowed question, accepts a valid changed selling area. The recap now has no reviewed signal; reopening Customer preserves the exact editable sentence, prompts another review, and keeps the selected Pause/Not sure as applicable. Pause means stop for now, not finish, start outreach, or spend. Not sure is optional and does not auto-change the plan. Returning to the old area after separately accepting the new one does not revive old review. Only deliberate re-review can show the signal again, still as something to watch for rather than something observed. Avoid using private details; no places are copied into Work, Delivery or a written quote.

## Rendering and copy gate (future, not executed here)

- In an isolated review-only fixture, render the unchanged relevant panel at **320 CSS px wide / 200% root text**. Use the actual tested copy and compare with a wide normal-text viewport. Check wrapping of the long estimate warning, rupee/number readability, zero vs blank, incomplete vs complete labels, and no clipped text/horizontal scrolling. Walk Tab and Shift+Tab through Try, Check, any already-allowed Follow, Pause/Not sure, and Re-review; Enter/Space must act only on the focused visible control. The message and focus must not be hidden by sticky UI. Check that screen-reader order distinguishes pending review from outcome in a later manual assistive review; passing reflow never proves AT.
- Scope automated ledger tests to six existing `canvas` keys at `c6bf094` plus the existing `firstCustomer.reviewAgain` key at `7138cad`: 63 draft bindings, no new product keys. Assert exact locale sets/keys, per-locale script and meaningful distinction, no placeholders added, no copy substitution, intact prior draft pins, and no runtime imports/selector changes. Do not count `planReview.noSignal` or the retained-choice anchors as new reviewed bindings. Actual language acceptance requires the teach-back and viewport evidence above; no global activation recommendation follows from a passing draft test.
