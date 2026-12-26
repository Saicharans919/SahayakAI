import type { IndependentlyStewardedQuoteReader } from "./reviewed-cost-line.ts";

// No authorized registry is configured. Tests may inject a local fixture
// here; production never substitutes a bundled example or contacts a source.
export const currentProcurementQuoteReader: IndependentlyStewardedQuoteReader | undefined = undefined;
