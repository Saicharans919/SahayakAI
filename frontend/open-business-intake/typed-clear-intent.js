/* A narrow offline cue, not a reset command.
 * Only a trusted host for the current rehearsal should use this on an
 * accepted text turn. A match requires a separate explicit choice; opening,
 * declining or dismissing confirmation must not mutate existing entries.
 * This module has no draft, DOM, storage, network, or authority to clear.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessTypedClearIntent = api;
})(globalThis, function createTypedClearIntent() {
  "use strict";

  const requests = new Set([
    "stop and clear what i entered",
    "please stop and clear what i entered",
    "stop and clear this practice",
    "clear what i entered",
    "clear this practice",
    "please clear this practice",
    "रुकिए। मैंने जो लिखा है उसे मिटा दीजिए",
    "मैंने जो लिखा है उसे मिटा दीजिए",
    "अभ्यास रोकिए और लिखा हुआ मिटा दीजिए",
    "इस अभ्यास में जो लिखा है उसे मिटा दीजिए",
    "यह अभ्यास मिटा दीजिए",
    "ఆపేయండి. నేను రాసింది తీసేయండి",
    "నేను రాసింది తీసేయండి",
    "ఈ సాధన ఆపి నేను రాసింది తీసేయండి",
    "ఈ సాధనలో రాసింది తుడిచేయండి",
    "ఈ సాధనను ఖాళీ చేయండి",
  ]);

  function detect(text) {
    if (typeof text !== "string" || text.length > 100 || /[^\p{L}\p{M} .!।]/u.test(text)) {
      return "unrecognized";
    }
    // Keep internal punctuation and spacing. Only accept ASCII case, outer
    // spaces and one terminal mark around an otherwise exact whole phrase.
    const key = text.normalize("NFC").trim().replace(/[A-Z]/gu, (c) => c.toLowerCase()).replace(/[.!।]$/u, "");
    return requests.has(key) ? "request_confirmation" : "unrecognized";
  }

  return Object.freeze({ detect });
});
