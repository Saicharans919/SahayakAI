# Founder context V2: standalone synthetic study

Run with existing Node, from the repository root:

    node --test tools/founder_context_study_v2/context.test.mjs

V1 remains an immutable negative control. V2 tests import it only for the
open development comparison; V2 extraction/scoring do not use V1, prior
retrieval studies, the actual app, or any external service. The independent
V1 hold-out was not consumed or supplied to these tests. Do not mistake the
development count for a sealed comparison, evidence of app capability, or
readiness to consume actual founder text.

## Contract

`extractRulesContext({synthetic:true,id,revision,raw,uiLocale},current)`
accepts a fictional `fx-…` ID, positive safe-integer revision, at most 360
UTF-16 units of synthetic text and an explicit `te | hi | en | null` UI locale.
The independent current stamp has only the same ID and revision. Never
rewrite an old stamp; an edit or undo is a new revision. Nothing is saved.
Output is frozen and has the ID/revision/UI locale, status, mode, decision,
open activity, four independent places, three independent dates and one
optional clarification. An invalid envelope has no gradeable ID; a valid
private or stale envelope withholds all extracted values. Synthetic and
privacy markers are not production attestation or comprehensive PII checks.

Statuses are `identified | unresolved | blocked | stale`. Identified means
one or more stated fields, not that the whole turn or evidence request is
complete. Modes are `critique | discover | operate`; decision labels are
`evaluateIdea | findIdea | acquisition | reportedCancellation |
historicalSellObservation`. Cancellation is a described existing event, not
a command, disclosure, status update or executed action. Multiple explicit
decision or mode candidates withhold that choice; neither a reported
quotation, a denial nor a hypothetical is affirmative acquisition.

Every value has a literal `evidence: {text,start,end}` span (UTF-16 offsets,
inclusive start/exclusive end). Each manually stated place role can retain its
own label, but only an exact, unique, role-specific, fixed fictional alias
may get a `fictionalAlias` code. Do not interpret labels or fake codes as
actual markets, places, entities, channels, or host-app inputs. Dates retain
their exact typed civil day; case date, trade date and publication date
cannot substitute for one another. Unbound or relative dates stay unknown.

`clarify` is null or one `{field,reason}` enum, never answer text or an action.
Order: conflicting explicit decisions, conflicting explicit modes, missing/
ambiguous selling role for an explicit historical selling observation,
missing trade date for the same, then first independently ambiguous role in
work/source/sell/deliver order. An explicit unresolved place-role choice can
produce a single decision clarification; generic unknown, private, stale or
reported text does not open a prompt.

## What changed from V1

Cue matching mostly uses short predicate/postposition or question/action
frames rather than whole sentence literals and labels. Bound clause-level
ownership, negation, reported/quoted speech and hypothetical qualifiers before
assigning values. A separately owned clause can still be identified. Token
matching uses NFC and a small native/Roman TE/HI plus EN cue inventory,
without translating the UI locale, rewriting source strings or fuzzy-matching
names. The original text is only used for exact local offsets. Natural
scoped ambiguity gets a specific missing-field code, not a generic route.
This remains a conservative phrase/grammar baseline. It is not a general
parser, full transliteration, robust handling of arbitrary conjunctions,
corrections or reported speech, complete privacy classification, official
geography resolution, or a proxy for user intent in production.

## Independent comparison and later adapters

Use independently authored sealed synthetic cases and matching exact labels,
with contrast siblings in the same split. Include EN, native/Roman/mixed TE
and HI; ambiguity, competing/no role, reported/negated turns, unfamiliar
activities, current/irrelevant dates and edit/undo. Do not tune to sealed
wording. Observed mode/decision/role exactness, abstention and usefulness of
one clarification are distinct metrics; count hard false acquisition or
cancellation, wrong role/date, and private/stale leakage even if average
recovery rises. The scorer `scoreContext(predictions,gold)` is judge-only
and returns aggregate counts (no raw, ID, or spans). It never supplies gold
to the extractor. If comparing V1, compare shared mode/decision/role/date
slots and report targeted V2 clarification separately from V1's enum.

A future bounded extractor could propose only the same field enum, source
offsets and clause qualifiers. Before anything is emitted, first require
current independent case/revision, fixture privacy/format gates, literal
range validation (`validateSourceSpan`), no added IDs and independently
accepted role/qualifier evidence. Exact offsets alone do not prove meaning.
Do not force a future adapter to reproduce these regexes in order to score
it; reassess semantic role/ownership on the new sealed cases. No adapter
port, live API, real data, retrieval, consent implication, scope approval,
money calculation or commercial recommendation is wired here.
