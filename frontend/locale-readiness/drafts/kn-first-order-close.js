/* Kannada Wave 11 FIRST-ORDER CLOSE COPY DRAFT ONLY.
 * Intake handoff and fictional cash-count view are separate.
 * No runtime activation, rendered/device, native-copy or voice proof.
 */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessKannadaFirstOrderCloseDraft = draft;
})(globalThis, function draftKannadaFirstOrderClose() {
  "use strict";

  const hostCopy = Object.freeze({
    firstOrderOpen: "ಕಲ್ಪಿತ ಆರ್ಡರ್ ಮುಗಿಸಿ ನೋಡುವ ಅಭ್ಯಾಸ",
    firstOrderClose: "ಕೆಲಸ ಮುಗಿಸುವ ಹಂತಕ್ಕೆ ಹಿಂದಿರುಗಿ",
    firstOrderUnavailable: "ಅಭ್ಯಾಸ ತೆರೆಯಲಿಲ್ಲ. ಕೆಲಸ ಮುಗಿಸುವ ಹಂತವನ್ನು ಇನ್ನೂ ನೋಡಬಹುದು.",
  });

  const viewCopy = Object.freeze({
    title: "ಕಲ್ಪಿತ ಆರ್ಡರ್ ಮುಗಿಸಿ ನೋಡುವ ಅಭ್ಯಾಸ",
    boundary: "ಇದು ಕಲ್ಪಿತ ಅಭ್ಯಾಸ ಮಾತ್ರ. ನಿಜವಾಗಿ ಆರ್ಡರ್ ಮಾಡಿಲ್ಲ, ಹಣ ಪಾವತಿಸಿಲ್ಲ, ಲೆಕ್ಕದಲ್ಲೂ ಏನನ್ನೂ ದಾಖಲಿಸಿಲ್ಲ.",
    choose: "ಒಂದನ್ನು ಆರಿಸಿ",
    sample: "ಅಭ್ಯಾಸದ ಉದಾಹರಣೆ",
    sample_order: "10 ವಸ್ತುಗಳು, ಇಡೀ ಆರ್ಡರ್‌ಗೆ ₹100",
    shortOrder: "10 ವಸ್ತುಗಳು",
    use: "ಈ ಉದಾಹರಣೆಯಿಂದ ಶುರು ಮಾಡಿ",
    terms: "10 ವಸ್ತುಗಳಿಗೂ ಸೇರಿ ₹100. ಒಂದು ವಸ್ತುವಿಗೆ ₹100 ಅಲ್ಲ. ಸಾಮಾನು ಕೊಟ್ಟ ಉದಾಹರಣೆಯಲ್ಲಿ ನಗದು ಪೆಟ್ಟಿಗೆ ಮೊದಲು ಖಾಲಿಯಾಗಿತ್ತು.",
    handover: "ಗ್ರಾಹಕರಿಗೆ ಸಾಮಾನು ತಲುಪಿದೆಯಾ?",
    pending: "ಇನ್ನೂ ಕೊಟ್ಟಿಲ್ಲ",
    cancelled: "ಕೊಡುವ ಮೊದಲೇ ರದ್ದಾಯಿತು",
    fulfilled: "ಸಾಮಾನು ಕೊಟ್ಟಾಗಿದೆ",
    split: "ಉದಾಹರಣೆಯಲ್ಲಿ ಮೊತ್ತವನ್ನು ಹೇಗೆ ವಿಂಗಡಿಸಿದ್ದಾರೆ?",
    split_valid: "₹40 + ₹30 + ₹30",
    split_mismatch: "ಭಾಗಗಳನ್ನು ಸೇರಿಸಿದರೆ ಒಟ್ಟು ಮೊತ್ತ ಹೊಂದುವುದಿಲ್ಲ",
    splitTerms: "ಹೊಂದುವ ಉದಾಹರಣೆ: ನಗದು ₹40, ಡಿಜಿಟಲ್ ಮೂಲಕ ಬಂದದ್ದು ₹30, ಇನ್ನೂ ಬರಬೇಕಾದದ್ದು ₹30.",
    count: "ಉದಾಹರಣೆಯಲ್ಲಿ ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಎಣಿಸಿದ ನಗದು",
    count_blank: "ಇನ್ನೂ ಎಣಿಸಿಲ್ಲ",
    count_zero: "₹0",
    count_short: "₹35",
    count_matches: "₹40",
    review: "ಈ ಉದಾಹರಣೆಯ ಫಲಿತಾಂಶ ನೋಡಿ",
    result: "ಈ ಉದಾಹರಣೆಯಲ್ಲಿ ಏನಾಯಿತು?",
    pending_note: "ಸಾಮಾನು ಇನ್ನೂ ಕೊಟ್ಟಿಲ್ಲ. ಮಾರಾಟ ಅಥವಾ ಬಂದ ಹಣದ ಮೊತ್ತ ತೋರಿಸಿಲ್ಲ.",
    cancelled_note: "ಸಾಮಾನು ಕೊಡುವ ಮೊದಲೇ ಆರ್ಡರ್ ರದ್ದಾಯಿತು. ಮಾರಾಟ ಅಥವಾ ಬಂದ ಹಣದ ಮೊತ್ತ ತೋರಿಸಿಲ್ಲ.",
    tender_note: "ಉದಾಹರಣೆಯಲ್ಲಿ ಸಾಮಾನು ಕೊಟ್ಟಿದ್ದಾರೆ. ಆದರೆ ಬರೆದ ಮೊತ್ತಗಳನ್ನು ಸೇರಿಸಿದರೆ ಆರ್ಡರ್‌ನ ಒಟ್ಟು ಮೊತ್ತ ಬರುವುದಿಲ್ಲ.",
    sale: "ಕೊಟ್ಟ ಆರ್ಡರ್‌ನ ಒಟ್ಟು ಮೊತ್ತ",
    received: "ಬಂದ ಹಣದ ಒಟ್ಟು",
    cash: "ನಗದಾಗಿ ಬಂದದ್ದು",
    digital: "ಡಿಜಿಟಲ್ ಮೂಲಕ ಬಂದದ್ದು",
    unpaid: "ಇನ್ನೂ ಬರಬೇಕಾದ ಮೊತ್ತ",
    expected: "ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಇರಬೇಕಾದ ನಗದು",
    counted: "ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಎಣಿಸಿದ ನಗದು",
    difference: "ಎಣಿಸಿದ ನಗದಿನ ವ್ಯತ್ಯಾಸ",
    unknown: "ಇನ್ನೂ ಗೊತ್ತಿಲ್ಲ",
    nextHeading: "ಮುಂದೆ ಪರಿಶೀಲಿಸಬೇಕಾದ ಒಂದು ವಿಷಯ",
    nextHandover: "ಮೊದಲು ಸಾಮಾನು ಕೊಟ್ಟಿದ್ದಾರಾ ಅಂತ ನೋಡಿ. ಮಾರಾಟ ಆಯಿತು ಅಂತ ಊಹಿಸಬೇಡಿ.",
    nextCancelled: "ರದ್ದಾದ ಆರ್ಡರ್ ಅನ್ನು ಮಾರಾಟದ ಲೆಕ್ಕಕ್ಕೆ ಸೇರಿಸಬೇಡಿ.",
    nextSplit: "ಬರೆದಿರುವ ನಗದು, ಡಿಜಿಟಲ್ ಮೂಲಕ ಬಂದದ್ದು ಮತ್ತು ಇನ್ನೂ ಬರಬೇಕಾದದ್ದನ್ನು ಸೇರಿಸಿ. ಆರ್ಡರ್‌ನ ಒಟ್ಟು ಮೊತ್ತ ಬರುತ್ತದೆಯಾ ಅಂತ ನೋಡಿ.",
    nextCount: "ಪೆಟ್ಟಿಗೆಯಲ್ಲಿರುವ ನಗದು ಮಾತ್ರ ಎಣಿಸಿ. ಡಿಜಿಟಲ್ ಮೂಲಕ ಬಂದ ಹಣವನ್ನಾಗಲಿ, ಇನ್ನೂ ಬರಬೇಕಾದ ಮೊತ್ತವನ್ನಾಗಲಿ ಸೇರಿಸಬೇಡಿ.",
    nextRecount: "ಕಾರಣ ಊಹಿಸುವ ಮೊದಲು ಪೆಟ್ಟಿಗೆಯಲ್ಲಿರುವ ನಗದನ್ನು ಮತ್ತೆ ಎಣಿಸಿ. ಲೆಕ್ಕ ಸರಿಹೊಂದಿಸಲು ಹೊಸ ಮಾರಾಟವನ್ನು ಸೇರಿಸಬೇಡಿ.",
    noNext: "ಪೆಟ್ಟಿಗೆಯಲ್ಲಿ ಇರಬೇಕಾದ ನಗದು ಮತ್ತು ಎಣಿಸಿದ ನಗದು ಹೊಂದಿವೆ. ಏನನ್ನೂ ದಾಖಲಿಸಿಲ್ಲ.",
    unavailable: "ಈ ಉದಾಹರಣೆ ನೋಡಲಾಗಲಿಲ್ಲ. ಏನನ್ನೂ ದಾಖಲಿಸಿಲ್ಲ.",
    changed: "ಆಯ್ಕೆ ಬದಲಾಗಿದೆ. ಹೊಸ ಫಲಿತಾಂಶ ನೋಡಲು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿ.",
    back: "ಉದಾಹರಣೆ ಆರಿಸುವ ಹಂತಕ್ಕೆ ಹಿಂದಿರುಗಿ",
    clear: "ಅಭ್ಯಾಸದ ವಿವರಗಳನ್ನು ಅಳಿಸಿ",
    cleared: "ಅಭ್ಯಾಸದ ವಿವರಗಳನ್ನು ಅಳಿಸಲಾಗಿದೆ. ಏನನ್ನೂ ದಾಖಲಿಸಿಲ್ಲ.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    const copy = surface === "host" ? hostCopy : surface === "view" ? viewCopy : null;
    return copy !== null && typeof key === "string" && Object.hasOwn(copy, key)
      ? Object.freeze({ status: "draft_text", text: copy[key] }) : missing;
  }

  return Object.freeze({
    locale: "kn",
    localeName: "ಕನ್ನಡ",
    surface: "open-business-first-order-close",
    scope: "wave11_first_order_close_copy_only",
    baselineRevision: "07a11d5846fc84f0ce618aecaad0daff34c0e202",
    sourceRevision: "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4",
    status: "unreviewed_copy_draft",
    hostCopy, viewCopy, lookup,
  });
});
