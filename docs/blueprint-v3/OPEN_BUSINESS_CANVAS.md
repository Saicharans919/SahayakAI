# Open business canvas

**Product decision.** The main entry is a founder's own idea or question. Preset cards are optional examples, not categories the founder must select. Keep or replace previous UI and architecture according to whether it helps this journey. Preserve already tested deliverables as rollback, not as product requirements.

1. Accept an idea, a question, both, or "I don't know yet." Preserve the original wording and offer a single useful clarification where context is missing. Do not force a category, require education or cash, or ask for identity information.
2. For local questions, make selling place, operating place, intended buyer, current purchasing habits and the desired outcome available without assuming they are the same or known. View the founder's own statements as user-provided, not verified. Remember draft answers only in the active session unless a separately agreed product capability justifies retention. Let the founder correct context without resetting unrelated work.
3. Help the founder think through the chosen question. A practical operating mock and local costs come before an optional discussion of business contribution or funding. Different questions can revisit earlier steps. Unverified price, permit, office or loan information stays unknown; provide the evidence needed, not an invented outcome.
4. Treat local quote practice and first-customer practice as optional tools, not automatic actions or conclusions. The [quote evidence rules](LOCAL_QUOTE_EVIDENCE.md) separate comparable quotes from assumptions. The [first-customer test design](FIRST_CUSTOMER_TEST.md) separates a rehearsal from evidence of demand. Do not send the user's text to another tool or page implicitly.
5. Use short, conversational Telugu and Hindi, with plain English as a fallback. Support keyboard and narrow layouts. Native-speaker confidence, real device testing, valid local evidence and real user results are distinct from browser checks.

The offline browser build uses deterministic support for a limited set of question intents, not a live model. For an unfamiliar question it keeps the question available and offers a conservative next step or a clarification instead of pretending to understand or refusing it merely because the industry is unfamiliar. Any future model integration should consume only the minimum approved context and apply the same business, evidence, privacy and action rules; no external provider, search, mic, outreach, finance transaction or legal filing is part of this preview.

An optional offline quote, first-customer or cost page opens separately in the selected UI language. Only the exact one-use UI preference (`te`, `hi` or `en`) may travel in the link fragment; the browser page removes that fragment at startup. No founder draft, locality, receipt, question, opener, referrer or query value is passed. A direct or reloaded clean companion opens in Telugu; the choice is not saved.

## Acceptance by action, not by catalog

- Start with a cafe, a tea stall, a vegetable shop, direct sales by a farmer, and a previously unseen lawful service. All must work without selecting a predefined card. Test a new follow-up question on each; the founder's idea should remain available.
- Enter an unknown or unspecified buyer and make one correction; the app must ask minimally and never imply knowledge of the person or the market.
- Ask for current local rates or permits without evidence; distinguish unknown from zero and show what to verify. No approval or quote claim.
- Compare two sample offers only when destination, specification, selling unit, quantities, dates and included charges match. Unknown delivery or tax must not be treated as free. An unrecognized location must not inherit a different area's price.
- Confirm reset, no personal data collection, no storage or network in the offline rehearsal, and no imposed household-reserve or cash step. Use ordinary Telugu on a narrow and laptop-sized desktop browser; do not call this Android or native-speaker testing.
