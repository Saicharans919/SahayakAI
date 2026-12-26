/* Kannada COPY DRAFT ONLY for the pinned Wave 9 evidence checklist.
 * Host prompts and the standalone evidence view stay separate. No runtime
 * picker hookup, native-copy review, device/comprehension or speech proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessKannadaEvidenceDraft = draft;
})(globalThis, function createKannadaEvidenceDraft() {
  "use strict";

  const hostCopy = Object.freeze({
    evidenceOpen: "ಏನು ಪರಿಶೀಲಿಸಬೇಕು ಅಂತ ನೋಡಿ",
    evidenceHint: "ಒಂದು ವಿಷಯ ಆರಿಸಿ. ಯಾವ ರೀತಿಯ ದಾಖಲೆ ನೋಡಬೇಕು ಅಂತ ತಿಳಿಸುತ್ತೇವೆ. ಅದನ್ನು ಈ ಅಭ್ಯಾಸದಲ್ಲಿ ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ.",
    evidenceCleared: "ಪಟ್ಟಿಯನ್ನು ತೆಗೆದಿದ್ದೇವೆ. ಏನನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ.",
    evidenceUnavailable: "ಪಟ್ಟಿ ತೆರೆಯಲಿಲ್ಲ. ಮೇಲಿರುವ ಉತ್ತರವನ್ನು ಇನ್ನೂ ಓದಬಹುದು.",
  });

  const viewCopy = Object.freeze({
    title: "ಪರಿಶೀಲಿಸಬೇಕಾದ ಒಂದು ವಿಷಯ",
    boundary: "ಇದು ಅಭ್ಯಾಸ ಮಾತ್ರ. ಇಲ್ಲಿ ನಿಜವಾದ ಬೆಲೆ, ನಿಯಮ, ಕಚೇರಿ ಅಥವಾ ಅರ್ಹತೆಯನ್ನು ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ.",
    chooseTopic: "ಮೊದಲು ಒಂದು ವಿಷಯ ಆರಿಸಿ",
    topicField: "ಪರಿಶೀಲಿಸುವ ವಿಷಯ",
    roleField: "ಈ ಪ್ರದೇಶ ಯಾವುದಕ್ಕೆ?",
    missingTitle: "ಪ್ರದೇಶ ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ",
    chooseOne: "ಒಂದನ್ನು ಆರಿಸಿ",
    rate_evidence: "ಅದೇ ಪ್ರದೇಶಕ್ಕೆ ಹೊಂದುವ ಬೆಲೆ",
    policy_evidence: "ಈಗ ಜಾರಿಯಲ್ಲಿರುವ ನಿಯಮ",
    location_evidence: "ಸೇವೆ ಸಿಗುವ ಪ್ರದೇಶ",
    funding_evidence: "ಹಣಕಾಸು ಯೋಜನೆಯ ಪ್ರಕಟಿತ ಷರತ್ತುಗಳು",
    topicAction: "ಏನು ನೋಡಬೇಕು ಅಂತ ತೋರಿಸಿ",
    roleTitle: "ಈ ಪರಿಶೀಲನೆ ಯಾವ ಪ್ರದೇಶಕ್ಕೆ ಸಂಬಂಧಿಸಿದೆ?",
    roleHelp: "ಈ ಮೂರು ಪ್ರದೇಶಗಳು ಒಂದೇ ಅಂತ ಊಹಿಸಬೇಡಿ.",
    selling: "ಮಾರುವ ಅಥವಾ ಸಾಮಾನು ಒಪ್ಪಿಸುವ ಪ್ರದೇಶ",
    operating: "ವ್ಯಾಪಾರದ ಕೆಲಸ ಮಾಡುವ ಪ್ರದೇಶ",
    delivery: "ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಪ್ರದೇಶ",
    roleAction: "ಆರಿಸಿದ ಪ್ರದೇಶದ ಆಧಾರದಲ್ಲಿ ನೋಡಿ",
    missing_selling: "ಯಾವ ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶದಲ್ಲಿ ಮಾರುತ್ತೀರಿ ಅಥವಾ ಸಾಮಾನು ಒಪ್ಪಿಸುತ್ತೀರಿ? ಸದ್ಯಕ್ಕೆ ಆ ಪ್ರದೇಶ ಗೊತ್ತಾದರೆ ಸಾಕು.",
    missing_operating: "ಯಾವ ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶದಲ್ಲಿ ಕೆಲಸ ಮಾಡುತ್ತೀರಿ? ಕೆಲಸ ನಡೆಯುವ ಪ್ರದೇಶ ಮಾತ್ರ ತಿಳಿದುಕೊಳ್ಳಿ.",
    missing_delivery: "ಸಾಮಾನು ಯಾವ ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶಕ್ಕೆ ತಲುಪಬೇಕು? ಅದು ಮಾರುವ ಪ್ರದೇಶವೇ ಅಂತ ಊಹಿಸಬೇಡಿ.",
    leave: "ಗೊತ್ತಿಲ್ಲದಿದ್ದರೆ ಸದ್ಯಕ್ಕೆ ಬಿಟ್ಟುಬಿಡಿ",
    roleUnknown: "ಪ್ರದೇಶ ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ. ಏನನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ.",
    change: "ಬೇರೆ ವಿಷಯ ಆರಿಸಿ",
    clear: "ಈ ಪಟ್ಟಿಯನ್ನು ತೆಗೆದುಹಾಕಿ",
    cleared: "ಪಟ್ಟಿಯನ್ನು ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ಏನನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ.",
    unchecked: "ಇನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ",
    sourceLabel: "ಯಾವ ರೀತಿಯ ದಾಖಲೆ ನೋಡಬೇಕು?",
    validityLabel: "ಯಾವ ವಿವರಗಳನ್ನು ನೋಡಬೇಕು?",
    designated: "ಈ ಪರಿಶೀಲನೆಗೆ ಆರಿಸಿದ ಪ್ರದೇಶದ ರೀತಿ",
    generic: "ಯಾವ ಪ್ರದೇಶವನ್ನೂ ಆರಿಸಿಲ್ಲ. ಇದು ಸಾಮಾನ್ಯ ಸೂಚನೆ ಮಾತ್ರ.",
    dated_local_quote: "ದಿನಾಂಕ ಮತ್ತು ಪ್ರತಿ ವಸ್ತು ಅಥವಾ ಕೆಲಸದ ಬೆಲೆಯನ್ನು ಪ್ರತ್ಯೇಕವಾಗಿ ಕೊಟ್ಟಿರುವ ಸ್ಥಳೀಯ ಬೆಲೆ ವಿವರ",
    current_competent_authority_publication: "ಹೊಣೆ ಇರುವ ಅಧಿಕೃತ ಸಂಸ್ಥೆ ಪ್ರಕಟಿಸಿದ ಸದ್ಯದ ದಾಖಲೆ",
    official_service_area_reference: "ಸೇವೆ ಸಿಗುವ ಪ್ರದೇಶಗಳ ಅಧಿಕೃತ ಪಟ್ಟಿ",
    current_provider_terms_disclosure: "ಯೋಜನೆಯ ಸದ್ಯದ ಷರತ್ತುಗಳನ್ನು ಪ್ರಕಟಿಸಿರುವ ದಾಖಲೆ",
    match_exact_item_spec_unit_and_quantity: "ನಿಮಗೆ ಬೇಕಾದ ಅದೇ ವಸ್ತು ಅಥವಾ ಕೆಲಸ, ಅದರ ನಿಖರ ವಿವರ, ಘಟಕ ಮತ್ತು ಪ್ರಮಾಣ ಬೆಲೆ ವಿವರದಲ್ಲಿವೆಯಾ ಅಂತ ನೋಡಿ.",
    match_activity_and_governing_area: "ಪ್ರಕಟಿಸಿದ ದಾಖಲೆಯಲ್ಲಿ ನಿಮ್ಮ ಕೆಲಸ ಮತ್ತು ಅದು ನಡೆಯುವ ಪ್ರದೇಶ ಎರಡೂ ಸೇರಿವೆಯಾ ಅಂತ ನೋಡಿ. ಈ ಅಭ್ಯಾಸದಿಂದ ಆ ನಿಯಮ ಅನ್ವಯಿಸುತ್ತದೆ ಅಂತ ತೀರ್ಮಾನಿಸಬೇಡಿ.",
    match_activity_and_responsible_service_area: "ಅಧಿಕೃತ ಪಟ್ಟಿಯಲ್ಲಿ ಅದೇ ಕೆಲಸ ಮತ್ತು ಅದಕ್ಕೆ ಹೊಣೆ ಇರುವ ಸೇವಾ ಪ್ರದೇಶ ಎರಡೂ ಹೊಂದಿವೆಯಾ ಅಂತ ನೋಡಿ.",
    identify_published_scheme_scope_without_selecting_a_provider: "ಪ್ರಕಟಿಸಿದ ಷರತ್ತುಗಳಲ್ಲಿ ಯಾವ ಕೆಲಸ ಸೇರಿದೆ ಅಂತ ನೋಡಿ. ಇಲ್ಲಿ ಯಾವುದೇ ಸಂಸ್ಥೆಯನ್ನು ಆರಿಸುವುದಿಲ್ಲ, ಅರ್ಜಿಯನ್ನೂ ಸಲ್ಲಿಸುವುದಿಲ್ಲ.",
    rateDetails: "ಬೆಲೆ ತಿಳಿಸಿದ ದಿನಾಂಕ, ಯಾವ ದಿನದವರೆಗೆ ಮಾನ್ಯ, ಬೆಲೆಯ ಘಟಕ, ಎಷ್ಟು ಬೇಕು, ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಪ್ರದೇಶ, ತೆರಿಗೆ ಮತ್ತು ಸಾಗಣೆ ವೆಚ್ಚ ನೋಡಿ. ಖಾಲಿ ಬಿಟ್ಟ ಶುಲ್ಕವನ್ನು ಶೂನ್ಯ ಅಂತ ಭಾವಿಸಬೇಡಿ.",
    policyDetails: "ಜಾರಿ ದಿನಾಂಕ, ಹೊಣೆ ಇರುವ ಅಧಿಕೃತ ಸಂಸ್ಥೆ, ಕೆಲಸ ಮತ್ತು ಪ್ರದೇಶ ನೋಡಿ. ಇಲ್ಲಿ ಅರ್ಹತೆ ಅಥವಾ ಅನುಮತಿ ತೀರ್ಮಾನವಾಗುವುದಿಲ್ಲ.",
    locationDetails: "ದಾಖಲೆಯ ದಿನಾಂಕ, ಸೇವೆಯ ವಿಧ ಮತ್ತು ಅದು ಸಿಗುವ ಪ್ರದೇಶ ನೋಡಿ. ಪಿನ್ ಕೋಡ್ ಮಾತ್ರದಿಂದ ಯಾರಿಗೆ ಹೊಣೆ ಅಂತ ತೀರ್ಮಾನಿಸಬೇಡಿ.",
    fundingDetails: "ಜಾರಿ ದಿನಾಂಕ, ಷರತ್ತುಗಳು, ಯೋಜನೆ ಒಳಗೊಳ್ಳುವ ಕೆಲಸ ಮತ್ತು ಪ್ರಕಟಿಸಿದ ಶುಲ್ಕಗಳನ್ನು ನೋಡಿ. ಇಲ್ಲಿ ಅರ್ಹತೆ ಅಥವಾ ಮಂಜೂರಾತಿ ತೀರ್ಮಾನವಾಗುವುದಿಲ್ಲ.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    const strings = surface === "host" ? hostCopy : surface === "view" ? viewCopy : null;
    if (strings === null || typeof key !== "string" || !Object.hasOwn(strings, key)) return missing;
    return Object.freeze({ status: "draft_text", text: strings[key] });
  }

  return Object.freeze({
    locale: "kn",
    localeName: "ಕನ್ನಡ",
    surface: "open-business-evidence",
    scope: "wave9_evidence_copy_only",
    baselineRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    hostCopy,
    viewCopy,
    lookup,
  });
});
