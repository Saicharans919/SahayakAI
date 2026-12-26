/* Kannada OPERATIONS COPY DRAFT ONLY. Not a release manifest or active pack.
 * Covers the pinned embedded operations view only, not intake, quote or buyer forms.
 * Independent native-language, browser, device and voice verification remain pending.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessKannadaOperationsDraft = draft;
})(globalThis, function createKannadaOperationsDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "ವ್ಯಾಪಾರ ಹೇಗೆ ನಡೆಯಬಹುದು ಎಂದು ಅಭ್ಯಾಸ ಮಾಡಿ",
    intro: "ಇದು ಅಭ್ಯಾಸ ಮಾತ್ರ. ಇಲ್ಲಿ ಆರ್ಡರ್ ಕೊಡುವುದಿಲ್ಲ, ಸರಕು ತಲುಪಿಸುವ ವ್ಯವಸ್ಥೆ ಮಾಡುವುದಿಲ್ಲ, ಪಾವತಿಯನ್ನೂ ದಾಖಲಿಸುವುದಿಲ್ಲ.",
    privacy: "ಕಲ್ಪಿತ ಪ್ರದೇಶ ಮತ್ತು ಗ್ರಾಹಕರ ಗುಂಪನ್ನು ಮಾತ್ರ ಬರೆಯಿರಿ. ಹೆಸರು, ಫೋನ್ ಸಂಖ್ಯೆ, ವಿಳಾಸ ಅಥವಾ ಖಾತೆ ವಿವರಗಳನ್ನು ಬರೆಯಬೇಡಿ.",
    begin: "ವಿವರಗಳನ್ನು ತುಂಬದೆ ಅಭ್ಯಾಸ ಆರಂಭಿಸಿ",
    confirmed: "ನೀವು ಹೇಳಿದ ಮಾಹಿತಿ (ಪರಿಶೀಲಿಸಿಲ್ಲ)",
    contextNote: "ಇದು ನೀವು ಹೇಳಿದ ಮಾಹಿತಿ. ಬೇರೆ ಮೂಲದಿಂದ ಇದನ್ನು ಖಚಿತಪಡಿಸಿಲ್ಲ.",
    unknown: "ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ",
    unknowns: "ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲದ ವಿಷಯಗಳು",
    noOtherUnknowns: "ಅಭ್ಯಾಸಕ್ಕೆ ಬೇಕಾದ ಮಾಹಿತಿಯನ್ನು ಕೊಟ್ಟಿದ್ದೀರಿ. ನಿಜವಾದ ಪರಿಸ್ಥಿತಿಯನ್ನು ಇನ್ನೂ ಪರಿಶೀಲಿಸಬೇಕು.",
    nextUnknown: "ಮೊದಲು ಈ ಒಂದು ವಿಷಯವನ್ನು ಸ್ಪಷ್ಟಪಡಿಸಿ:",
    idea: "ನಿಮ್ಮ ವ್ಯಾಪಾರದ ಯೋಚನೆ",
    buyer: "ಖರೀದಿಸಬಹುದಾದ ಗ್ರಾಹಕರ ಗುಂಪು",
    sellingLocality: "ಮಾರುವ ಅಥವಾ ಕೊಡುವ ಪ್ರದೇಶ",
    operatingLocality: "ನೀವು ಕೆಲಸ ಮಾಡುವ ಪ್ರದೇಶ",
    question: "ನಿಮ್ಮ ಪ್ರಶ್ನೆ",
    editContext: "ಅಭ್ಯಾಸದ ವಿವರಗಳನ್ನು ಬದಲಿಸಿ",
    saveContext: "ತಿದ್ದುಪಡಿಗಳನ್ನು ಸೇರಿಸಿ",
    steps: "ಅಭ್ಯಾಸ ಮಾಡಬೇಕಾದ ಹಂತಗಳು",
    nextReview: "ಮೊದಲು ಈ ಹಂತವನ್ನು ಮತ್ತೆ ನೋಡಿ:",
    goReview: "ಈ ಹಂತಕ್ಕೆ ಹೋಗಿ",
    stepsHint: "ಇವು ಪ್ರಯತ್ನಿಸಬಹುದಾದ ಹಂತಗಳು; ಯಾವುದೂ ಇನ್ನೂ ಮುಗಿದಿಲ್ಲ. ನಿಮ್ಮ ಕೆಲಸಕ್ಕೆ ತಕ್ಕಂತೆ ಬದಲಿಸಿ.",
    proposal: "ಆರಂಭಕ್ಕೆ ಮಾದರಿ ಹಂತ",
    authored: "ನೀವು ಬರೆದ ಕರಡು ಹಂತ",
    request: "ಏನು ಬೇಕು ಎಂಬುದನ್ನು ಸ್ಪಷ್ಟಪಡಿಸಿಕೊಳ್ಳಿ",
    requestHint: "ಒಬ್ಬ ಗ್ರಾಹಕರಿಗೆ ಏನು ಬೇಕು, ಎಷ್ಟು ಬೇಕು, ಯಾವಾಗ ಬೇಕು ಎಂದು ಕೇಳುವುದನ್ನು ಅಭ್ಯಾಸ ಮಾಡಿ.",
    prepare: "ಕೆಲಸವನ್ನು ಹೇಗೆ ಸಿದ್ಧಪಡಿಸುತ್ತೀರಿ ಅಥವಾ ಮಾಡುತ್ತೀರಿ ಎಂದು ಬರೆಯಿರಿ",
    prepareHint: "ನೀವು ಕೆಲಸ ಮಾಡುವ ಜಾಗದಲ್ಲಿ ಚಿಕ್ಕ ಪ್ರಯೋಗಕ್ಕೆ ಬೇಕಾದ ಸಮಯ ಮತ್ತು ಸಾಮಗ್ರಿಗಳನ್ನು ಪಟ್ಟಿ ಮಾಡಿ. ಈ ಅಭ್ಯಾಸಕ್ಕಾಗಿ ಏನನ್ನೂ ಖರೀದಿಸಬೇಡಿ.",
    finish: "ಕೆಲಸ ಮುಗಿದಿದೆಯೇ ಎಂದು ಹೇಗೆ ಖಚಿತಪಡಿಸಿಕೊಳ್ಳುತ್ತೀರಿ?",
    finishHint: "ಸರಕು ಕೊಟ್ಟದ್ದು ಅಥವಾ ಕೆಲಸ ಮುಗಿದದ್ದು ಎಂದು ಯಾವಾಗ ಪರಿಗಣಿಸಬೇಕೆಂದು ಅಭ್ಯಾಸ ಮಾಡಿ. ಊಹೆಯ ಮೇಲೆ ಮುಗಿದಿದೆ ಎಂದು ಗುರುತಿಸಬೇಡಿ.",
    needs_context: "ಇನ್ನೂ ಕೆಲವು ವಿವರಗಳು ಬೇಕು",
    needs_review: "ತಿದ್ದುಪಡಿ ಬಳಿಕ ಈ ಹಂತವನ್ನು ಮತ್ತೆ ನೋಡಿ",
    proposed: "ಅಭ್ಯಾಸಕ್ಕೆ ಸಿದ್ಧ; ಇನ್ನೂ ಮಾಡಿಲ್ಲ",
    reviewed: "ನೀವು ಈ ಹಂತವನ್ನು ಮತ್ತೆ ನೋಡಿದ್ದೀರಿ",
    didReview: "ನಾನು ಈ ಹಂತವನ್ನು ಮತ್ತೆ ನೋಡಿದೆ",
    depends: "ಈ ಹಂತಕ್ಕೆ ಬೇಕಾದ ಮಾಹಿತಿ",
    editStage: "ಈ ಹಂತವನ್ನು ತಿದ್ದಿ",
    stageLabel: "ಹಂತದ ಹೆಸರು",
    stageNote: "ಏನು ಪ್ರಯತ್ನಿಸುತ್ತೀರಿ? (ಬೇಕಿದ್ದರೆ ಬರೆಯಿರಿ)",
    saveStage: "ಹಂತದ ತಿದ್ದುಪಡಿಯನ್ನು ಸೇರಿಸಿ",
    restore: "ಮೊದಲಿನ ಮಾದರಿ ಹಂತಕ್ಕೆ ಹಿಂತಿರುಗಿ",
    exceptionTitle: "ಅಂದುಕೊಂಡಂತೆ ನಡೆಯದಿದ್ದರೆ?",
    exceptionType: "ಅಭ್ಯಾಸ ಮಾಡಲು ಒಂದು ಪರಿಸ್ಥಿತಿಯನ್ನು ಆಯ್ಕೆ ಮಾಡಿ",
    exceptionNote: "ಕಲ್ಪಿತ ಪರಿಸ್ಥಿತಿ (ಬೇಕಿದ್ದರೆ ಬರೆಯಿರಿ)",
    choose: "ಒಂದನ್ನು ಆಯ್ಕೆ ಮಾಡಿ",
    order: "ಏನು ಬೇಕು ಎಂಬುದು ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ",
    delivery: "ಸರಕು ಕೊಟ್ಟಿದ್ದಾರೆಯೇ ಎಂಬುದು ಖಚಿತವಿಲ್ಲ",
    payment: "ಹಣ ಬಂದಿದೆಯೇ ಎಂಬುದು ಖಚಿತವಿಲ್ಲ",
    ask_which_request_detail_is_missing: "ಏನು ಬೇಕು, ಎಷ್ಟು ಬೇಕು, ಯಾವಾಗ ಬೇಕು ಎಂಬುದರಲ್ಲಿ ಗೊತ್ತಿಲ್ಲದ ಒಂದು ವಿಷಯವನ್ನು ಕೇಳಿ. ಇದನ್ನು ಆರ್ಡರ್ ಎಂದು ಪರಿಗಣಿಸಬೇಡಿ.",
    do_not_mark_handover_complete_when_unclear: "ಸರಕು ಕೊಟ್ಟಿದ್ದಾಗಿ ಗುರುತಿಸಬೇಡಿ. ಅಭ್ಯಾಸದಲ್ಲಿ ಯಾರು ತೆಗೆದುಕೊಳ್ಳುತ್ತಾರೆ, ಎಲ್ಲಿ ಮತ್ತು ಯಾವಾಗ ಎಂದು ಕೇಳಿ.",
    do_not_mark_payment_received_when_unconfirmed: "ಹಣ ಬಂದಿದೆ ಎಂದು ಗುರುತಿಸಬೇಡಿ. ಇನ್ನೂ ಖಚಿತವಾಗಿಲ್ಲ ಎಂದೇ ಇರಲಿ. ಈ ಅಭ್ಯಾಸದಲ್ಲಿ ಹಣ ಪಡೆಯಲು, ಕಳುಹಿಸಲು ಅಥವಾ ಪಾವತಿ ದಾಖಲಿಸಲು ಆಗುವುದಿಲ್ಲ.",
    play: "ಈ ಪರಿಸ್ಥಿತಿಯ ಅಭ್ಯಾಸ ನೋಡಿ",
    rehearse_only: "ಇದು ಅಭ್ಯಾಸ ಮಾತ್ರ",
    evidence: "ನಿಜವಾಗಿ ಪರಿಶೀಲಿಸಬೇಕಾದ ವಿಷಯಗಳು",
    actual_buyer_requirements_unverified: "ಗ್ರಾಹಕರಿಗೆ ನಿಜವಾಗಿ ಏನು ಬೇಕು ಎಂಬುದು ಇನ್ನೂ ಖಚಿತವಾಗಿಲ್ಲ.",
    actual_service_or_handover_conditions_unverified: "ಕೆಲಸ ಮಾಡುವ ಮತ್ತು ಕೊಡುವ ಜಾಗಗಳ ಪರಿಸ್ಥಿತಿಯನ್ನು ಪರಿಶೀಲಿಸಿಲ್ಲ.",
    capacity_and_safety_not_verified: "ಸಮಯ, ಕೆಲಸ ಮಾಡುವ ಸಾಮರ್ಥ್ಯ ಮತ್ತು ಸುರಕ್ಷತೆಯನ್ನು ಇನ್ನೂ ಪರಿಶೀಲಿಸಬೇಕು.",
    personal_detail_not_used: "ವೈಯಕ್ತಿಕ ವಿವರಗಳನ್ನು ಬಳಸಿಲ್ಲ. ಕಲ್ಪಿತ ಪ್ರದೇಶ ಅಥವಾ ಗ್ರಾಹಕರ ಗುಂಪಿನ ಮಾಹಿತಿ ಸಾಕು.",
    invalid_short_text_or_stage: "ಚಿಕ್ಕದಾಗಿ ಬರೆಯಿರಿ. ಹಂತಕ್ಕೆ ಒಂದು ಹೆಸರು ಕೊಡಿ.",
    invalid: "ಈ ಮಾಹಿತಿಯನ್ನು ಅಭ್ಯಾಸಕ್ಕೆ ಬಳಸಲಾಗಲಿಲ್ಲ.",
    unavailable: "ಅಭ್ಯಾಸದ ಕಡತ ತೆರೆಯಲಿಲ್ಲ.",
    stop: "ಅಭ್ಯಾಸ ನಿಲ್ಲಿಸಿ ವಿವರಗಳನ್ನು ಅಳಿಸಿ",
    stopped: "ಅಭ್ಯಾಸದ ವಿವರಗಳನ್ನು ಅಳಿಸಲಾಗಿದೆ. ಏನನ್ನೂ ಉಳಿಸಿಲ್ಲ.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "kn",
    localeName: "ಕನ್ನಡ",
    surface: "open-business-operations",
    sourceFile: "frontend/open-business-intake/operations-view.js",
    sourceRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
