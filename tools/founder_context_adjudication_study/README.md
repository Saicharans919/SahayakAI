# Offline founder context proposal adjudication

Development entry:

    node --test tools/founder_context_adjudication_study/adjudication.test.mjs

Standalone judge-side scoring seam. There is no model adapter, provider, raw
message lookup, app, external call, actual evidence, or rollout. Prior studies
remain unchanged. Use only benign synthetic inputs. No prior sealed cases
were used to design or exercise this seam.

## Four inputs, no admitted output

`adjudicateProposal(fixture,current,method,independentReview?)` takes:

1. A fixture `{synthetic:true,id,revision,raw,uiLocale}`: opaque synthetic
   `fx-…` identifier, positive safe integer revision, at most 360 UTF-16
   units of synthetic text, and declared `te|hi|en|null`. Current is a
   separately provided `{id,revision,raw,uiLocale}`, with exact raw text and
   locale checked independently even if the ID/revision were unchanged.
   This record stays judge-local. Editing or undoing creates a new revision.
   The runner, not the proposer, issues the stamp. The marker checks are not comprehensive PII
   detection and do not authorize real founder input.
2. Method record `{version:"founder-context-proposals-v1",id,revision,suggestions}`.
   An empty array is explicit method abstention. Suggestions are at most
   one per field. Duplicates withhold the field rather than selecting one.
3. Each suggestion is `{field,label,span,clause,cue,assertions}`. Ranges are
   `{start,end}`: exact current UTF-16 offsets, start inclusive/end exclusive,
   cannot split a surrogate pair. Value and cue and all assertion anchors
   must be within the same declared clause; hard punctuation inside the
   declared clause is conservatively rejected. Exact literal offsets alone
   are not semantic confirmation. Mode, decision and clarification use
   closed labels; all other fields send null and derive text only from the
   case. Clarification is a label `{field,reason}` with fixed combinations,
   not a free-form prompt. Explicit case/trade/publication days are separately
   scoped; date spans must be whole valid ISO civil days. No market identity,
   authority, coordinates, candidate raw wording, extracted price, action
   or overrides are representable.
4. Independently authored sealed review
   `{version:"founder-context-synthetic-review-v2",synthetic:true,id,revision,snapshot,expect}`.
   Its judge-local `snapshot:{raw,uiLocale}` must exactly equal the fixture;
   matching case/revision alone cannot authorize using old review spans.
   Each provided field is either `{state:"unknown",alternatives:[]}` or
   `{state:"determinate",alternatives:[...]}` with one to three exact
   acceptable suggestions. Omitted fields are not reviewed. Review is kept
   outside the method and must be frozen independently; matching an object
   cannot prove the reviewer is independent. Invalid/stale review withholds
   matches rather than silently accepting any answer.

Assertions use `{kind,value,span}` with closed actor, polarity, speech act,
actuality and case-ownership values. Direct first-customer acquisition
needs an affirmative founder request for this case, not a quotation.
Existing cancellation needs a report of an actual first customer's act
on this case, not a future possibility or a command. A place role requires
an explicit current/planned founder statement. No current/out-of-context
text is accepted via rewriting qualified spans; independent review must
verify the actual meaning of the field-local grounds. Matching merely
counts a synthetic judge fixture match. This is not authentication,
semantic verification in production, user authority or a permission token.

## Measurement

The frozen report exposes only per-field reason/state and aggregate counts.
It never outputs a proposed value, asserted qualifier, literal cue, span,
ID, locale, factual statement, or a link. Report proposed rows and parse
validity separately from independently matched semantics. Explicit gold
unknown plus no proposal counts as safe unknown; failing to emit a known
slot is a miss; an unreviewed or malformed input cannot inflate either into
a success. Withhold all suggestions in the absence of matching independent
review. Incompatible qualifiers and unsupported/mismatched decision, role
or date claims count as hard rejects per candidate, even when a duplicate
field is withheld. Duplicate field rows preserve the fixed reason counts
(`candidateReasons`) and never earn a semantic match, even when both are
independently eligible. A syntactically incompatible method
envelope and stale fixture/method are separate gate reasons, not empty
successful parses. Report targeted clarification separately using its field.

For a future comparison, run separately authorized methods with the same
sealed fixture revisions and no access to review. Freeze outputs, then join
their review on the study side. The helper does not run an API or claim
inherent assessor independence. It reuses only V2's fixed role enum and
literal-span helper. Nothing reads this module at app runtime.
