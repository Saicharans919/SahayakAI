# A16: Public field evidence, not permission to act

One pure adapter implements the evidence decision in CONTRACTS.md §4:
`backend/app/services/knowledge/blueprint_reconcile.py`. It introduces no route,
network call, source scraper, API key, database migration, or background job.
All unit examples, issuers, dates, money, and addresses in its tests are synthetic.

## Connecting a server-owned source registry

1. Admit an original public document only after a steward checks the issuer,
   URL, original language, relevant page/passage, publication date, reuse
   permission and authority for an exact (entity, field, jurisdiction, activity,
   place role). Never build this registry from request parameters, a generic
   portal link, a vendor's assertion or an LLM. Use stable IDs throughout.
2. Feed immutable claim revisions containing canonical values and units with
   their effective interval, retrieval/verification dates, review deadline,
   review state, reviewer ID, and explicit supersession edges. Preserve
   withdrawals and history. Copied directories or translated passages cite
   the original source; they do not constitute independent confirmation.
3. Call `reconcile(Query(scope, entity), claims, documents, as_of=..., offline=...)`.
   Use `entity=None` when competing branches still need disambiguation. Never
   turn a postal locality into a municipal/district boundary, or residence into
   a selling/production place. There is no fuzzy jurisdiction fallback.
4. Display the result's status, reason, evidence citations and verification date.
   Mark a cached decision as cached. `compatible` is a fact for explanation,
   not eligibility or permission to act. `lead` is navigation or a dated
   reference for review. `conflict` and `abstain` have no field value. Offer
   a verified general locator, a clarifying question, or retry. Never say
   “open now” from a cached schedule.
5. `preview_review("update"|"rollback", ...)` compares two releases at the
   controlled date for a human steward; it does not write either release.
   Superseded/withdrawn history must remain in a rollback; expired fields are
   re-evaluated, not restored. Separate release permissions, audit storage and
   transactional promotion are still needed before production. Multiple issuers
   that appear to disagree require manual resolution, not crawl-date precedence.

## Verification limits

Coverage includes the 500032 postal/admin separation, competing branches,
independent fields, copied originals, explicit later notices, currency of
checks, withdrawals, stale cache, navigation-only maps, separate fees/hours/
policy evidence and rollback previews. These checks do not verify a current
Indian office, rule, contact, opening time, or state-pack claim. No founder
data or live service was used. The demo's dated fixtures are not a production
document registry and this module does not alter existing v2 behavior.