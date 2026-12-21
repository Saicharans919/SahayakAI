# Offline current-case public observation read

    node --test tools/public_observation_read_bridge_study/current-read.test.mjs

This standalone seam wraps the existing synchronous handoff; it does not
issue a trusted port or reader. No adapter exists in the app. The tests
use fictional JS stand-ins only.

An explicit local selling-evidence choice needs the same current opt-in,
request and view epoch before and after an already-bound refresh. No port
or choice means no calls. Refresh receives no founder inputs and its return
value is ignored. Only a ready, current atomic snapshot supplies an existing
handoff reader. Recheck it again before exposing even a test match.
Retire the opt-in on edit/undo, reset, exit, mask, lock and owner/view change;
advance a separate evidence epoch on release, permissions or withdrawal
changes. A future port must provide a coherent current slot or no slot.
These local epochs and opaque refs are not authority. Every negative has
one no-price reason; a fixture match returns only a no-price marker, not
metadata, a value, a verified source, or an instruction affecting spending.

The real prerequisites remain a primary publisher and original immutable
document/row ID, reviewed rights and expiry, exact market/site/product
form/variety/grade/channel/trade date and denomination, distinct reviewer
and release identities, and a current withdrawal/authority barrier. An
authorized operator must provision them atomically. The currently narrower
handoff would require an independently reviewed composite spec or expansion
before any real projection. Nothing here promotes fixture data or proves
production freshness, reuse, route isolation or authority.

After separate review, the leanest UI would reuse the existing seller
checklist in the already reviewed private Journey only on explicit choice,
when no verified observation is available. No UI, database, provider,
external source or deployment change is included.
