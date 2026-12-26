// A direct question proof, not language detection, translation, or a route.
// Read only one plain Roman-script sentence. The caller keeps the original text
// and must apply author/privacy and canonical intent gates before consulting this.
const teluguSubject = "(?:(?:na|naa|ma|maa|mana) )?(?:modati|modhati|toli|tholi)[ -](?:customer|buyer|konevaaru)";
const teluguAsk = "(?:ela|elaa|ekkada|ekkadaa)";
const hindiSubject = "(?:(?:mera|mere|hamara|humara|hamare|humare|apna|apne|mujhe|hamein|humein) )?(?:pehla|pehle|pahla|pahle)[ -](?:grahak|graahak|kharidar|khareedar|customer|buyer)";
const hindiAsk = "(?:kaise|kahan|kahaan)";

// A how/where word makes these questions even when the final ? is omitted.
// Search verbs use an interrogative sentence ending, not an imperative.
// Bare Hindi "mile" can report a past meeting; it does not prove acquisition.
const direct = [
  new RegExp("^" + teluguSubject + " " + teluguAsk +
    " dor[au]ku(?:tadu|taadu|taru|taaru|tundi|tundhi)\\??$", "u"),
  new RegExp("^" + teluguSubject + "(?:[ -](?:ni|nu))? " + teluguAsk +
    " (?:vet(?:h)?ak(?:ali|aali)|kanu(?:k|kk)ov(?:ali|aali))\\??$", "u"),
  new RegExp("^" + hindiSubject + " " + hindiAsk +
    " (?:milega|milegi|milenge|dhoondh(?:un|oon|u)|dhundh(?:un|u)|khoj(?:un|oon|u))\\??$", "u"),
];

export function isDirectRomanAcquisitionQuestion(authored: string): boolean {
  if (typeof authored !== "string" || authored.length > 300 || /[^ A-Za-z?-]/u.test(authored)) return false;
  // Normalize ASCII case and repeated spaces only in this ephemeral comparison.
  // Keep hyphens literal so a long dash or a second clause cannot disappear.
  const probe = authored.trim().replace(/ +/g, " ").toLowerCase();
  return direct.some(rule => rule.test(probe));
}
