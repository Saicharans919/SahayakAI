/* Kannada COPY DELTA DRAFT ONLY: the 12 added Wave 8 intake strings.
 * The earlier 72-key draft stays separate. This is not an 84-key runtime
 * pack, newer evidence-checklist copy, or native/device/voice evidence.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessKannadaNextStepDeltaDraft = draft;
})(globalThis, function createKannadaNextStepDeltaDraft() {
  "use strict";

  const copy = Object.freeze({
    cueAskBuyer: "ಖರೀದಿಸಬಹುದು ಅಂತ ನಿಮಗೆ ಅನಿಸುವ ಒಂದು ಗುಂಪನ್ನು ಹೇಳಿ. ಯಾರ ಹೆಸರೂ ಬೇಡ.",
    cueMissingCost: "ಒಂದು ಖರ್ಚನ್ನು ಆರಿಸಿ. ಬೆಲೆಯ ಘಟಕ, ಪ್ರಮಾಣ ಮತ್ತು ತಲುಪಿಸಬೇಕಾದ ಪ್ರದೇಶವನ್ನು ಸರಿಯಾಗಿ ಗುರುತಿಸಿ. ತೆರಿಗೆ ಮತ್ತು ಸಾಗಣೆ ವೆಚ್ಚ ಸೇರಿ ಎಷ್ಟಾಗುತ್ತದೆ ಅಂತ ನೋಡಿ. ಇಲ್ಲಿ ಯಾವುದೇ ಬೆಲೆ ವಿವರವನ್ನು ಪರಿಶೀಲಿಸಿ ಖಚಿತಪಡಿಸಿಲ್ಲ.",
    cueNoSpend: "ಒಬ್ಬ ಕಲ್ಪಿತ ಗ್ರಾಹಕರಿಗಾಗಿ ಕಾಗದದ ಮೇಲೆ ಒಮ್ಮೆ ಅಭ್ಯಾಸ ಮಾಡಿ. ಇದಕ್ಕಾಗಿ ಹಣ ಖರ್ಚು ಮಾಡಬೇಡಿ.",
    cueReview: "ಅಭ್ಯಾಸ ಮುಂದುವರಿಸುವ ಮೊದಲು ಏನು ಬದಲಾಗಿದೆ ಅಂತ ನೋಡಿ:",
    cueReviewed: "ಬದಲಾವಣೆಯನ್ನು ನೋಡಿದೆ",
    cue_buyerKey: "ಖರೀದಿಸಬಹುದಾದವರು",
    cue_offerKey: "ವ್ಯಾಪಾರದ ಯೋಚನೆ",
    cue_operatingKey: "ವ್ಯಾಪಾರದ ಕೆಲಸ ಮಾಡುವ ಪ್ರದೇಶ",
    cue_sellingKey: "ಮಾರುವ ಅಥವಾ ಒಪ್ಪಿಸುವ ಪ್ರದೇಶ",
    estimateHint: "ಹೊಸ ಟ್ಯಾಬ್‌ನಲ್ಲಿ ಖಾಲಿ ಅಭ್ಯಾಸ ತೆರೆಯುತ್ತದೆ. ನೀವು ಇಲ್ಲಿ ಬರೆದದ್ದು ಅಲ್ಲಿಗೆ ಹೋಗುವುದಿಲ್ಲ. ಇದು ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ.",
    estimatePractice: "ಖರ್ಚನ್ನು ಅಂದಾಜು ಮಾಡಿ ನೋಡಿ",
    quoteTools: "ಎರಡು ಕಲ್ಪಿತ ಬೆಲೆ ವಿವರಗಳನ್ನು ಹೋಲಿಸಿ",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "kn",
    localeName: "ಕನ್ನಡ",
    surface: "open-business-intake",
    scope: "wave8_added_intake_copy_only",
    baselineRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    sourceRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    status: "unreviewed_copy_delta",
    copy,
    lookup,
  });
});
