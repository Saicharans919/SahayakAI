# Current-price role choice: copy and verification delta

This is a Business Question presentation change, not a price lookup or a new classifier. It runs only after the existing current-price gate has accepted the exact question. No use of raw text to guess purchase vs sale, no location guesses, source requests, amounts, contact, funding, persistence, new feature flag or transcript change. The host’s `writtenQuoteTerms` practice seam remains intact and is only offered by the panel after explicitly selecting Buy. The separate user action to advance, idea prerequisite and host-side recheck still apply. Sell provides an optional reminder of what to verify, not a form, observed price or authorization; Not sure stays in the panel. Unchanged scope must be rechecked after edits; there is no default, saved role or auto-navigation.

The active TE/HI/EN question namespace increases from 24 to 34 keys. The proposed full active copy baseline increases from 212 to 222; prior inactive drafts remain at their prior pin. This is a key inventory, not a readiness or native wording claim.

| New key | Binding |
|---|---|
| `priceUnavailable` | Visible abstention before and after any role choice |
| `priceRoleLegend` | Native radio-group legend |
| `priceRoleBuy` / `priceRoleSell` / `priceRoleUnsure` | Three optional role labels, no default |
| `priceSellIntro` | Wholesale observation is not a buyer offer; only check what is known |
| `priceSellMarket` | Intended named market and observation date, when using a market report |
| `priceSellProduct` | Exact form, grade and stated unit; no assumed equivalents |
| `priceSellTrade` | Actual buyer deductions, who collects, and payment when/how, without entering money |
| `priceUnsureNote` | Neutral, no-number result and deliberate uncertainty |

`business-question-price-role.test.tsx` runs the real Canvas host with synthetic text in JSDOM. The focused updates to `frontend/e2e/founder-canvas-offline.cjs` exercise optional Buy, seller/unsure checks, and ordinary radio keyboard navigation at 360×800/200% text, in the separately verified real browser path. Neither is native-device, IME, speech, supplied market-data, or active language pack verification.
