# Connecting operating costs to local evidence

This adds a reusable offline rehearsal to the [open canvas](OPEN_BUSINESS_CANVAS.md). No business category, owned cash, address or funding question is required for this step. The earlier [business practice ZIP](WAVE_06.md) remains pinned.

## Founder-facing sequence

1. Start with their own idea and editable operating steps. Keep selling area, operating area, and supplier origin distinct. From an operating step, name what is needed and scope the unit, quantity and destination before asking about a number. A service may have hours or a booking rather than stock.
2. Review a sample quote against that row. Show origin, destination, current for the specified scenario date and advertised terms. Delivery and tax must be counted explicitly, including an explicit zero; a price for another unit, destination, date or terms does not silently fill a blank. A user-entered figure stays an assumption. Unresolved or conflicting information stays unpriced; do not present a partial subtotal as complete.
3. Copy into the rehearsal only after the founder deliberately selects the comparable **fictional** quote and sees which row it fills. The result is not a real expense or an order. Review one-time and recurring costs separately. If destination, unit, date or quantity changes, show the affected rows that need review; clear comparisons based on the old total and keep unrelated edits.
4. Only once the rehearsal has a comparable complete total may the founder optionally compare it to their own **business-only** amount. Unknown remains unknown; zero remains zero. This is not household budgeting, credit, investment advice or permission to borrow. Leave a no-spend option and an obvious Stop/reset.

## Evidence gate

Pure source `802a81f` independently passed 15 selection/handoff cases and 13 quote rules. Tests include actual one-use selection, malformed or copied input, quotes differing by scope, stale/unknown amount versus explicit zero, incomplete totals, and conditional invalidation without user data. This is source evidence, not packaged browser, market or user validation. The separate cost view and intended file entry receive their own narrow/wide and keyboard tests. The open-canvas demo still uses local rules, not a model or live supplier feed.

## Integration next

Re-use the quote and operating rules if they help, not because their file names exist. Prefer one next action where a row needs evidence, and avoid making a separate budgeting questionnaire. Keep selected values local to an active synthetic rehearsal; no typed founder values passed through a URL/tab. Explicitly test at least one unfamiliar service, a product, and a unit without a trustworthy conversion. A later production build still needs properly authorized, dated local input evidence and a privacy review. Continue the independent offline path if those external gates are not available.
