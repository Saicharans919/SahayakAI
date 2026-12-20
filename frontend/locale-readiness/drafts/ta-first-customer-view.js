/* Tamil COPY DRAFT ONLY for the pinned reusable first-customer result view.
 * The standalone host's own copy is separate. This module is not wired in or
 * native-reviewed and does not establish language-picker, focus, or voice readiness.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.FirstCustomerViewTamilDraft = draft;
})(globalThis, function createTamilDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "முதல் வாடிக்கையாளர் ஒத்திகை",
    notice: "இது கற்பனை ஒத்திகை மட்டுமே. வாடிக்கையாளர்கள் உண்மையில் வாங்க விரும்புகிறார்கள் என்பதற்கு இது ஆதாரம் அல்ல. விற்பனையும் பணப் பரிமாற்றமும் இங்கே நடக்காது.",
    start: "கடந்த முறை அவர்கள் என்ன செய்தார்கள் என்று நினைத்துப் பாருங்கள். நீங்கள் தருவது மாறாமல் இருக்கட்டும். ஒரு விஷயத்தை மட்டும் மாற்றுங்கள்.",
    handover: "ஒப்படைக்கும் இடம்",
    time: "நேரம்",
    quantity: "அளவு",
    channel: "அவர்களுக்கு எப்படிக் கிடைக்கும்?",
    price: "மாதிரி விலை மட்டுமே",
    comparison: "இந்த உதாரணத்தில் எந்த வழி சரியாக இருக்கும்?",
    a: "முதல் வழி",
    b: "இரண்டாவது வழி",
    usual: "வழக்கமான முறையிலேயே தொடரலாம்",
    neither: "இரண்டு வழியும் பொருந்தாது",
    unsure: "உறுதியாகத் தெரியவில்லை",
    example: "கற்பனை உதாரணம் ஒன்றை முயன்று பாருங்கள்",
    sample: "உதாரணம்: ஒரே பொருள், பெற்றுக்கொள்ள ஒரே இடம், இரண்டு நேரங்கள். கற்பனை வாடிக்கையாளர் மாலை 6 மணிக்குப் பிறகுதான் வர முடியும்.",
    exception: "என்ன சிக்கல் வரலாம்?",
    missed_handover: "பெற்றுக்கொள்ள வேண்டிய நேரத்தில் அவர்கள் வரவில்லை",
    unavailable_item: "பொருள் கிடைக்கவில்லை",
    out_of_scope: "அவர்கள் வேறொரு வேலை கேட்டார்கள்",
    cannot_finish: "என்னால் நேரத்துக்கு முடிக்க முடியவில்லை",
    refusal: "அவர்கள் வேண்டாம் என்று சொன்னார்கள்",
    other: "வேறொரு சிக்கல்",
    fallback: "செலவு செய்யாமல் என்ன செய்யலாம்?",
    stop_unavailable: "ஒத்திகையை இங்கேயே நிறுத்துங்கள்",
    recheck_on_paper: "திட்டத்தைக் காகிதத்தில் மீண்டும் பாருங்கள்",
    time_dry_run: "கற்பனை ஒத்திகைக்கு எவ்வளவு நேரம் ஆகிறது என்று பாருங்கள்",
    roleplay: "என்ன சொல்வீர்கள் என்று ஒத்திகை பாருங்கள்",
    sketch: "செய்ய வேண்டிய படிகளை வரைந்து பாருங்கள்",
    compareAgain: "மீண்டும் ஒப்பிடுங்கள்",
    stop: "நிறுத்தி ஒத்திகை விவரங்களை அழித்துவிடுங்கள்",
    stopped: "இந்த ஒத்திகையின் விவரங்கள் அழிக்கப்பட்டன. எதுவும் சேமிக்கப்படவில்லை.",
    practise: "நீங்கள் தேர்ந்தெடுத்த வழி இந்தக் கற்பனை உதாரணத்துக்குப் பொருந்துகிறது. ஒத்திகையாக மட்டும் செய்து பாருங்கள்.",
    revise: "ஒரு விஷயத்தை மட்டும் மாற்றி மீண்டும் ஒப்பிடுங்கள்.",
    pause: "இங்கே நிறுத்தலாம். எதையும் வாங்கவோ ஏற்பாடு செய்யவோ தேவையில்லை.",
    unknown: "இன்னும் போதிய விவரம் தெரியவில்லை.",
    missing: "தெரியாத ஒரு விவரத்தை மட்டும் தெளிவுபடுத்துங்கள். அல்லது ஒரு கற்பனை உதாரணத்தை முயன்று பாருங்கள்.",
    noDetail: "பெயர் எதுவும் இல்லாத கற்பனை உதாரணத்தைப் பயன்படுத்துங்கள். யாருடைய தனிப்பட்ட விவரங்களையும் எழுத வேண்டாம்.",
    noAction: "இங்கே ஒத்திகை மட்டுமே பார்க்கலாம். எதையும் அனுப்பவோ, முன்பதிவு செய்யவோ, பணம் செலுத்தவோ முடியாது.",
    lead: "முன்னதாக",
    later: "பின்னர்",
    smaller: "குறைந்த அளவு",
    larger: "அதிக அளவு",
    pointOne: "மாதிரியில் முதல் இடம்",
    pointTwo: "மாதிரியில் இரண்டாவது இடம்",
    pickup: "வாடிக்கையாளர் வந்து எடுத்துச் செல்வது",
    counter: "கவுன்டரில் பெற்றுக்கொள்வது",
    delivery: "கற்பனையாகக் கொண்டு சேர்ப்பது",
    buyer: "இது யாருக்குத் தேவைப்படலாம்?",
    buyerNeed: "கடந்த முறை அவர்களுக்கு என்ன தேவைப்பட்டது?",
    sellingLocality: "எந்தப் பகுதியில் அவர்களுக்குக் கொடுக்கலாம் அல்லது சேவை செய்யலாம்?",
    usualWay: "வழக்கமாக அவர்கள் என்ன செய்கிறார்கள்?",
    offerUnit: "ஒப்பிட்டுப் பார்க்க நீங்கள் தரக்கூடிய ஒரு சின்ன பொருள் அல்லது சேவை என்ன?",
    capacity: "உண்மையில் எவ்வளவு நேரம் ஒதுக்க முடியும்? என்ன கருவிகள் உங்களிடம் உள்ளன?",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ta",
    localeName: "தமிழ்",
    surface: "first-customer-widget",
    sourceRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    status: "unreviewed_copy_draft",
    copy,
    lookup,
  });
});
