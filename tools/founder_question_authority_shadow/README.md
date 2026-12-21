# Question authority punctuation shadow

Run from the repository root with existing Node:

    node --experimental-strip-types tools/founder_question_authority_shadow/compare.mjs
    node --experimental-strip-types --test tools/founder_question_authority_shadow/compare.test.mjs

## Decision: do not ship

A punctuation veto removes six false first-customer promotions from the
original 56 cases, without a new miss there. On a separate 70-case set it
removes 21 false promotions but also drops 13 previously correct requests
across all seven language/script slices. All seven ambiguous questions
with literal question marks still get the incorrect suggestion.

The 70 texts are newly authored synthetic contrasts, disjoint from the
original 56 and not used to pick the earlier shadow rule. "Spoken-style"
means fictional short transcript-like strings, not speech, ASR evidence,
or a device test. These are open diagnostic cases, not a sealed human
benchmark or an estimate of founder behavior.

## Paired results

Both arms use the same actual Canvas guide output for each utterance,
with the same fictional idea/buyer context. The shadow can only convert a
previously admitted, canonical singleton first-customer route into an
abstention. It requires multiple pieces separated by a configured statement
separator followed by whitespace and no literal ASCII or full-width question
mark. It adds no language claims, new phrases, interpretation, or new
route. It is not an app module. Inputs, guide, original benchmark and
historical baseline report are unchanged.

| New held-out slice | N | TP before→shadow | FP before→shadow | Avoided false promotions | New misses |
| --- | ---: | ---: | ---: | ---: | ---: |
| English | 10 | 6→4 | 4→1 | 3 | 2 |
| Telugu native | 10 | 6→4 | 4→1 | 3 | 2 |
| Telugu Romanized | 10 | 6→4 | 4→1 | 3 | 2 |
| Telugu mixed script | 10 | 6→4 | 4→1 | 3 | 2 |
| Hindi native | 10 | 6→4 | 4→1 | 3 | 2 |
| Hindi Romanized | 10 | 5→4 | 4→1 | 3 | 1 |
| Hindi mixed script | 10 | 6→4 | 4→1 | 3 | 2 |
| **New total** | **70** | **41→28** | **28→7** | **21** | **13** |

New-set false negatives: 1→14 out of 42 clear asks. Its 28 non-promotions
are 21 clear negatives plus 7 ambiguous. The 21 avoided promotions comprise
7 negated requests, 7 reports about an existing buyer and 7 cancellation
reports. Six new misses came from the period/no-question-mark controls; seven
from the locale boundary/no-question-mark controls. Fully unpunctuated,
short spoken-style, decimal-without-boundary and explicit-question multipart
positive controls kept their previous seven suggestions each. That is a
property of these fixtures, not language understanding; adding transcript
punctuation can change the judgment without changing what a person meant.

On the original 56 there were 15→15 TP, 7→1 FP, 6→6 FN; do not pool
these figures with the disjoint set. The safe user-facing alternative remains
explicit optional paper practice after an abstention. A future authority signal
would need independent evidence of a current affirmative request, not
punctuation alone. No route change, actual founder input, recording, model,
provider, storage, or network is used.
