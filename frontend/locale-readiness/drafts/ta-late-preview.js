/* Tamil Wave 12–14 COPY DELTAS ONLY. These three namespaces do not enable
 * Tamil input, add typed-clear phrases, mount the delivery checklist, or
 * certify a complete or independently reviewed language pack.
 */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessTamilLatePreviewDraft = draft;
})(globalThis, function draftLatePreview() {
  "use strict";

  const firstCustomerNumbers = Object.freeze({
    timeExample: "24 மணி நேர முறையில் ஒரு நேரம்: 17:00 அல்லது ௧௭:௦௦. ஒரே வகை இலக்கங்களைப் பயன்படுத்துங்கள்.",
    quantityExample: "1 முதல் 999 வரை ஒரு முழு எண்: 3 அல்லது ௩. ஒரே வகை இலக்கங்களைப் பயன்படுத்துங்கள்.",
    asciiTime: "24 மணி நேர முறையில் 0–9 இலக்கங்களில் ஒரு நேரம் எழுதுங்கள். உதாரணம்: 17:00.",
    asciiQuantity: "1 முதல் 999 வரை ஒரு முழு எண் எழுதுங்கள். 0–9 இலக்கங்கள் மட்டும்.",
    mixedDigits: "ஒவ்வொரு தேர்விலும் ஒரே வகை இலக்கங்களை எழுதுங்கள். ௦–௯, 0–9 இலக்கங்களைக் கலக்காதீர்கள்.",
    unsupportedDigits: "இலக்கங்களுக்கு ௦–௯ அல்லது 0–9 மட்டும் பயன்படுத்துங்கள். இடைவெளி வேண்டாம்.",
    editNumber: "மொழி மாறினாலும் இந்தப் பதிவு சரியாகவில்லை. ஒப்பிடுவதற்கு முன் இந்தத் தேர்வைத் திருத்துங்கள்.",
  });

  const typedClearHost = Object.freeze({
    typedClearTitle: "இந்தப் பயிற்சி விவரங்களை நீக்க வேண்டுமா?",
    typedClearHelp: "இந்தப் பக்கத்தில் நீங்கள் எழுதியவை, பதில், திறந்திருக்கும் பயிற்சிகள் எல்லாம் நீக்கப்படும். வேறு பக்கங்களில் எதுவும் மாறாது.",
    typedClearUnavailable: "உறுதிப்படுத்தும் சாளரம் திறக்கவில்லை. வேண்டுமானால் இந்தப் பக்கத்திலுள்ள «மறுபடியும் தொடங்குங்கள்» பொத்தானைப் பயன்படுத்தலாம்.",
    typedClearKeep: "அப்படியே வைத்திருங்கள்",
    typedClearConfirm: "இந்தப் பயிற்சி விவரங்களை நீக்குங்கள்",
  });

  const evidenceDeliveryView = Object.freeze({
    deliveryLabel: "பொருட்கள் வந்து சேர வேண்டிய ஊர் அல்லது சந்தைப் பகுதி",
    deliveryHelp: "கற்பனையான ஊர் அல்லது சந்தைப் பகுதியை மட்டும் எழுதுங்கள். பொருட்கள் எங்கிருந்து வருகின்றன என்பதையோ, எங்கே விற்கிறீர்கள் என்பதையோ எழுத வேண்டாம். முழு முகவரியும் வேண்டாம்.",
    deliveryInvalid: "ஊர் அல்லது சந்தைப் பகுதியின் பெயரை மட்டும் எழுதுங்கள். எண்களோ, யாருடைய பெயரோ, முகவரியோ வேண்டாம்.",
    useDelivery: "இந்தப் பகுதியைப் பயன்படுத்துங்கள்",
    editDelivery: "பொருட்கள் வந்து சேர வேண்டிய பகுதியை மாற்றுங்கள்",
    addDelivery: "பொருட்கள் வந்து சேர வேண்டிய பகுதியை எழுதுங்கள்",
    deliverySupplied: "பொருட்கள் வந்து சேர வேண்டிய பகுதியைச் சொல்லியிருக்கிறீர்கள். அது இன்னும் உறுதி செய்யப்படவில்லை.",
    changeRole: "வேறொரு வகை இடத்தைத் தேர்ந்தெடுங்கள்",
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
    locale: "ta",
    localeName: "தமிழ்",
    scope: "wave12_to_wave14_copy_deltas_only",
    status: "unreviewed_copy_delta",
    pins, copies, lookup,
  });
});
