/* Kannada Wave 12–14 COPY DELTAS ONLY. These three scopes do not enable
 * Kannada input, typed-clear phrases or the delivery view, or certify
 * native wording, browser/device/IME behavior, or a complete locale pack.
 */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessKannadaLatePreviewDraft = draft;
})(globalThis, function draftKannadaLatePreview() {
  "use strict";

  const firstCustomerNumbers = Object.freeze({
    timeExample: "24 ಗಂಟೆಯ ಪದ್ಧತಿಯಲ್ಲಿ ಒಂದೇ ಸಮಯ ಬರೆಯಿರಿ: 17:00 ಅಥವಾ ೧೭:೦೦. ಈ ಉದಾಹರಣೆಯಲ್ಲಿರುವ : ಗುರುತನ್ನೇ ಬಳಸಿ. ಒಂದೇ ಬಗೆಯ ಅಂಕೆಗಳನ್ನು ಬಳಸಿ.",
    quantityExample: "1 ರಿಂದ 999 ರವರೆಗಿನ ಒಂದು ಪೂರ್ಣ ಸಂಖ್ಯೆ ಬರೆಯಿರಿ: 3 ಅಥವಾ ೩. ಒಂದೇ ಬಗೆಯ ಅಂಕೆಗಳನ್ನು ಬಳಸಿ.",
    asciiTime: "24 ಗಂಟೆಯ ಪದ್ಧತಿಯಲ್ಲಿ 0–9 ಅಂಕೆಗಳಿಂದ ಒಂದೇ ಸಮಯ ಬರೆಯಿರಿ. ಉದಾ: 17:00.",
    asciiQuantity: "1 ರಿಂದ 999 ರವರೆಗಿನ ಒಂದು ಪೂರ್ಣ ಸಂಖ್ಯೆ ಬರೆಯಿರಿ. 0–9 ಅಂಕೆಗಳು ಮಾತ್ರ.",
    mixedDigits: "ಪ್ರತಿ ಆಯ್ಕೆಯಲ್ಲೂ ಒಂದೇ ಬಗೆಯ ಅಂಕೆಗಳನ್ನು ಬಳಸಿ. ೦–೯ ಮತ್ತು 0–9 ಅಂಕೆಗಳನ್ನು ಬೆರೆಸಬೇಡಿ.",
    unsupportedDigits: "೦–೯ ಅಥವಾ 0–9 ಅಂಕೆಗಳನ್ನು ಮಾತ್ರ ಬಳಸಿ. ಖಾಲಿ ಜಾಗ ಬೇಡ.",
    editNumber: "ಭಾಷೆ ಬದಲಿಸಿದರೂ ನೀವು ಬರೆದ ಸಂಖ್ಯೆ ಹಾಗೇ ಇದೆ. ಅದು ಇನ್ನೂ ಸರಿಯಾಗಿಲ್ಲ. ಹೋಲಿಸುವ ಮೊದಲು ಈ ಆಯ್ಕೆಯನ್ನು ತಿದ್ದಿ.",
  });

  const typedClearHost = Object.freeze({
    typedClearTitle: "ಈ ಅಭ್ಯಾಸದ ವಿವರಗಳನ್ನು ಅಳಿಸಬೇಕಾ?",
    typedClearHelp: "ಈ ಪುಟದಲ್ಲಿ ಬರೆದದ್ದು, ಸಿಕ್ಕ ಉತ್ತರ ಮತ್ತು ತೆರೆದಿರುವ ಅಭ್ಯಾಸಗಳೆಲ್ಲ ಅಳಿಯುತ್ತವೆ. ಬೇರೆ ಪುಟಗಳಲ್ಲಿ ಏನೂ ಬದಲಾಗುವುದಿಲ್ಲ.",
    typedClearUnavailable: "ಒಪ್ಪಿಗೆ ಕೇಳುವ ಕಿಟಕಿ ತೆರೆಯಲಿಲ್ಲ. ಬೇಕಿದ್ದರೆ ಈ ಪುಟದ «ಮತ್ತೆ ಶುರು ಮಾಡಿ» ಗುಂಡಿಯನ್ನು ಬಳಸಿ.",
    typedClearKeep: "ಹಾಗೇ ಇರಲಿ",
    typedClearConfirm: "ಈ ಅಭ್ಯಾಸದ ವಿವರಗಳನ್ನು ಅಳಿಸಿ",
  });

  const evidenceDeliveryView = Object.freeze({
    deliveryLabel: "ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶ",
    deliveryHelp: "ಕಲ್ಪಿತ ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶವನ್ನು ಮಾತ್ರ ಬರೆಯಿರಿ. ಸಾಮಾನು ಎಲ್ಲಿಂದ ಬರುತ್ತದೆ ಅಥವಾ ಎಲ್ಲಿ ಮಾರುತ್ತೀರಿ ಅಂತ ಬರೆಯಬೇಡಿ. ಪೂರ್ಣ ವಿಳಾಸ ಬೇಡ.",
    deliveryInvalid: "ಊರು ಅಥವಾ ಮಾರುಕಟ್ಟೆ ಪ್ರದೇಶದ ಹೆಸರನ್ನು ಮಾತ್ರ ಬರೆಯಿರಿ. ಅಂಕೆಗಳು, ಯಾರ ಹೆಸರೂ ಅಥವಾ ವಿಳಾಸ ಬೇಡ.",
    useDelivery: "ಈ ಪ್ರದೇಶವನ್ನು ಬಳಸಿ",
    editDelivery: "ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಪ್ರದೇಶವನ್ನು ಬದಲಿಸಿ",
    addDelivery: "ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಪ್ರದೇಶವನ್ನು ಬರೆಯಿರಿ",
    deliverySupplied: "ಸಾಮಾನು ತಲುಪಬೇಕಾದ ಪ್ರದೇಶವನ್ನು ಹೇಳಿದ್ದೀರಿ. ಅದನ್ನು ಇನ್ನೂ ಖಚಿತಪಡಿಸಿಲ್ಲ.",
    changeRole: "ಬೇರೆ ರೀತಿಯ ಪ್ರದೇಶವನ್ನು ಆರಿಸಿ",
  });

  const copies = Object.freeze({
    "first-customer-numbers": firstCustomerNumbers,
    "intake-typed-clear": typedClearHost,
    "evidence-delivery": evidenceDeliveryView,
  });
  const pins = Object.freeze({
    "first-customer-numbers": Object.freeze({
      baseline: "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4",
      source: "68fcabb72cbfb26ded3a01990109492d746d1ddc",
      file: "frontend/first-customer-practice/app.js",
    }),
    "intake-typed-clear": Object.freeze({
      baseline: "68fcabb72cbfb26ded3a01990109492d746d1ddc",
      source: "c104febd479990a16d25a9970d32abeb57e92ed8",
      file: "frontend/open-business-intake/app.js",
    }),
    "evidence-delivery": Object.freeze({
      baseline: "c104febd479990a16d25a9970d32abeb57e92ed8",
      source: "bd62b44d7a232f7539b861c1bdc6fadc90ade955",
      file: "frontend/open-business-intake/evidence-view.js",
    }),
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    if (typeof surface !== "string" || !Object.hasOwn(copies, surface)) return missing;
    const copy = copies[surface];
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "kn",
    localeName: "ಕನ್ನಡ",
    scope: "wave12_to_wave14_copy_deltas_only",
    status: "unreviewed_copy_delta",
    pins, copies, lookup,
  });
});
