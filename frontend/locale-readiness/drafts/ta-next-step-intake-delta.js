/* Tamil COPY DELTA DRAFT ONLY: the 12 added Wave 8 intake strings.
 * The earlier 72-key intake draft remains separate and unchanged. This is
 * not an 84-key runtime pack, Wave 9 evidence-checklist copy, or readiness.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessTamilNextStepDeltaDraft = draft;
})(globalThis, function createTamilDeltaDraft() {
  "use strict";

  const copy = Object.freeze({
    cueAskBuyer: "யார் வாங்கக்கூடும் என்று நினைக்கிறீர்கள்? ஒரு வகை வாடிக்கையாளர்களை மட்டும் சொல்லுங்கள். யாருடைய பெயரும் தேவையில்லை.",
    cueMissingCost: "வரியையும் போக்குவரத்துச் செலவையும் சேர்த்து, அதே அலகு, அளவு, பொருள் சேர வேண்டிய பகுதிக்கான ஒரு செலவைச் சரிபாருங்கள். இங்கே எந்த விலை விவரமும் உறுதி செய்யப்படவில்லை.",
    cueNoSpend: "ஒரு கற்பனை வாடிக்கையாளருக்காகக் காகிதத்தில் ஒருமுறை ஒத்திகை பாருங்கள். இதற்குச் செலவு செய்ய வேண்டாம்.",
    cueReview: "ஒத்திகையைத் தொடரும் முன் என்ன மாறியது என்று பாருங்கள்:",
    cueReviewed: "மாற்றத்தைப் பார்த்தேன்",
    cue_buyerKey: "வாங்கக்கூடிய வாடிக்கையாளர் வகை",
    cue_offerKey: "வியாபார யோசனை",
    cue_operatingKey: "வியாபார வேலை செய்யும் பகுதி",
    cue_sellingKey: "விற்கும் அல்லது ஒப்படைக்கும் பகுதி",
    estimateHint: "புதிய தாவலில் பயிற்சி வெறுமையாகத் தொடங்கும். இங்கே எழுதிய எதுவும் அங்கே அனுப்பப்படாது.",
    estimatePractice: "செலவு மதிப்பீட்டுப் பயிற்சியைத் திறக்கவும்",
    quoteTools: "இரண்டு கற்பனை விலைகளை ஒப்பிடுங்கள்",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ta",
    surface: "open-business-intake",
    scope: "wave8_added_intake_copy_only",
    baselineRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    sourceRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    status: "unreviewed_copy_delta",
    copy,
    lookup,
  });
});
