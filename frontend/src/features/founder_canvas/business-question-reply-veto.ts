// These are complete, non-request reply shapes, not a general vocabulary
// blacklist. A separate question or extra clause must keep the canonical route.
const noBudgetStatement = /^(?:(?:avunu|avnu)[,;]? (?:but )?)?(?:naa? )?budget (?:ledu|ledhu)[.?!]?$/u;
const declineLoanStatement = /^(?:(?:nahi|nahin)[,;]? )?(?:(?:mujhe abhi|abhi mujhe|mujhe|abhi) )?loan (?:nahi|nahin) chahiye[.?!]?$/u;
const acquisitionCorrectedToExistingBuyer =
  /^how (?:do|can|should) (?:i|we) find (?:my|our|a|the) first (?:customer|buyer)\? ka(?:du|dhu|adu|adhu)[,;]? (?:i|we) mean (?:the|my|our) (?:customer|buyer) who (?:(?:has )?already ordered|(?:has )?already placed (?:an|the|their) order)[.?!]?$/u;

export function isNonRequestFounderReply(question: string, canonicalIntent: string): boolean {
  // The caller has already validated the authored text and deterministic clue.
  // Only compare transiently: never replace or reinterpret the displayed words.
  const text = question.trim().toLowerCase().replace(/ +/gu, " ");
  switch (canonicalIntent) {
    case "cost_plan": return noBudgetStatement.test(text);
    case "funding_evidence": return declineLoanStatement.test(text);
    case "first_customer": return acquisitionCorrectedToExistingBuyer.test(text);
    default: return false;
  }
}
