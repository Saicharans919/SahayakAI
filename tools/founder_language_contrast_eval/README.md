# Offline founder language contrast evaluation

Run from the repository root with Node:

    node --experimental-strip-types tools/founder_language_contrast_eval/contrast-eval.mjs
    node --experimental-strip-types --test tools/founder_language_contrast_eval/contrast-eval.test.mjs

The runner calls the Canvas question guide and its actual deterministic intake
with one fixed fictional idea/buyer scope. It compares the result against 56
newly authored, open synthetic contrasts not used to develop the already
committed guide. This is neither a sealed candidate comparison nor a measure
of the Local Journey opening line, which does not interpret text. The adjacent
context studies evaluate other analyzers; the arena scores transaction drafts.
Neither supplies this guide baseline.

Every script slice has 8 cases: 3 clear first-customer asks (standalone,
paired loan opt-out, or corrected spending cap), 4 clear non-promotions
(including a report, a quote and a standalone owned refusal), and 1 ambiguous case. Abstain means
no affirmative practice route on this surface, not proof of interpretation.
FP counts false first-customer suggestions. False promotion also counts
another affirmative practice route on a non-promotion case.
Field measures are separate: a candidate must supply both exact verbatim
text and UTF-16 offsets into the original synthetic input, and exact integer
paise for the current cap. Shared offsets do not establish the same words.
Cash-on-hand, quoted amounts and replaced caps are not active caps. Zero may
be explicit. Unknown truth is not zero or a correct positive extraction.

## Baseline at 9286687

Actual guide/intake from 9286687e43c30a9637d1fb82b88ff0f8d9295e79:

| Slice | N | TP | FP | FN | Abstain | False promotions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| English | 8 | 3 | 3 | 0 | 2 | 3 |
| Telugu native | 8 | 3 | 1 | 0 | 4 | 1 |
| Telugu Romanized | 8 | 1 | 0 | 2 | 7 | 0 |
| Telugu mixed script | 8 | 2 | 1 | 1 | 5 | 1 |
| Hindi native | 8 | 3 | 1 | 0 | 4 | 1 |
| Hindi Romanized | 8 | 1 | 0 | 2 | 7 | 0 |
| Hindi mixed script | 8 | 2 | 1 | 1 | 5 | 1 |
| **Total** | **56** | **15** | **7** | **6** | **34** | **7** |

15/21 clear first-customer asks received the intended suggestion (71.4%);
15/22 first-customer suggestions were correct (68.2%). All 6 misses were
abstentions. The guide abstained on 6/7 ambiguous cases but also promoted
6/28 clear non-promotions and 1/7 ambiguous cases. For corrected caps it
kept the route 5/7 times.

| Opt-out context | N | First-customer route | Abstain | Field unsupported |
| --- | ---: | ---: | ---: | ---: |
| Paired with clear acquisition ask | 7 | 3 | 4 | 7 |
| Standalone owned refusal | 7 | 0 | 7 | 7 |

The 3 paired suggestions were in English, native Telugu and native Hindi;
no other practice route appeared in either context. Correct abstention on
all standalone refusals is not proof that the guide extracted the refusal.
Opt-out has 14 known and 42 unknown gold rows. Cap has 7 known and 49 unknown
gold rows. The guide emits neither field, so all 56 results are unsupported
for each. That is not 56 safe abstentions, a zero cap, or an extraction score.
Small synthetic denominators do not estimate real traffic quality.

The CLI produces only the fixed baseline aggregate with no user/candidate
input. Test-only stand-ins exercise the closed evaluator schema; they are not
observed guide or model results. No app wiring, phrase-rule changes, actual
founder text, evidence, storage or provider calls.
