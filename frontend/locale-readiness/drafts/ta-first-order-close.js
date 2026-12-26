/* Tamil Wave 11 FIRST-ORDER CLOSE COPY DRAFT ONLY.
 * The three intake handoff strings are separate from the fictional cash-count view.
 * No runtime activation or native, rendered, device or voice review is implied.
 */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessTamilFirstOrderCloseDraft = draft;
})(globalThis, function draftFirstOrderClose() {
  "use strict";

  const hostCopy = Object.freeze({
    firstOrderOpen: "ஒரு கற்பனை ஆர்டரை முடித்துப் பார்க்கும் பயிற்சி",
    firstOrderClose: "வேலையை முடிக்கும் படிக்குத் திரும்புங்கள்",
    firstOrderUnavailable: "இந்தப் பயிற்சி திறக்கவில்லை. வேலையை முடிக்கும் படியை இன்னும் பார்க்கலாம்.",
  });

  const viewCopy = Object.freeze({
    title: "ஒரு கற்பனை ஆர்டரை முடித்துப் பார்க்கும் பயிற்சி",
    boundary: "இது கற்பனைப் பயிற்சி மட்டுமே. உண்மையில் ஆர்டர் கொடுக்கப்படவில்லை, பணம் செலுத்தப்படவில்லை, கணக்கிலும் எதுவும் பதிவாகவில்லை.",
    choose: "ஒன்றைத் தேர்ந்தெடுங்கள்",
    sample: "பயிற்சி மாதிரி",
    sample_order: "10 பொருட்கள், ஆர்டர் முழுவதற்கும் ₹100",
    shortOrder: "10 பொருட்கள்",
    use: "இந்த மாதிரியில் தொடங்குங்கள்",
    terms: "10 பொருட்களுக்கும் சேர்த்துத்தான் ₹100. ஒரு பொருளுக்கு ₹100 இல்லை. பொருட்களைக் கொடுத்த மாதிரியில், ஆரம்பத்தில் பணப்பெட்டி காலியாக இருந்தது.",
    handover: "வாங்குபவரிடம் பொருட்கள் போய்ச் சேர்ந்ததா?",
    pending: "இன்னும் கொடுக்கவில்லை",
    cancelled: "கொடுப்பதற்கு முன்பே ரத்து செய்யப்பட்டது",
    fulfilled: "பொருட்கள் கொடுக்கப்பட்டன",
    split: "மாதிரியில் தொகை எப்படிப் பிரித்துக் காட்டப்பட்டுள்ளது?",
    split_valid: "₹40 + ₹30 + ₹30",
    split_mismatch: "தொகைகளைச் சேர்த்தால் மொத்தம் பொருந்தவில்லை",
    splitTerms: "பொருந்தும் மாதிரி: ரொக்கம் ₹40, டிஜிட்டல் முறையில் வந்தது ₹30, இன்னும் வர வேண்டியது ₹30.",
    count: "மாதிரியில் பணப்பெட்டியில் எண்ணிய ரொக்கம்",
    count_blank: "இன்னும் எண்ணவில்லை",
    count_zero: "₹0",
    count_short: "₹35",
    count_matches: "₹40",
    review: "இந்த மாதிரியின் முடிவைப் பாருங்கள்",
    result: "இந்த மாதிரியில் என்ன நடந்தது?",
    pending_note: "பொருட்கள் இன்னும் கொடுக்கப்படவில்லை. விற்பனையோ வந்த பணமோ காட்டப்படவில்லை.",
    cancelled_note: "பொருட்களைக் கொடுப்பதற்கு முன் ஆர்டர் ரத்து செய்யப்பட்டது. விற்பனையோ வந்த பணமோ காட்டப்படவில்லை.",
    tender_note: "மாதிரியில் பொருட்கள் கொடுக்கப்பட்டன. ஆனால் எழுதியுள்ள தொகைகளைச் சேர்த்தால் ஆர்டரின் மொத்தம் வரவில்லை.",
    sale: "கொடுக்கப்பட்ட ஆர்டரின் மொத்தத் தொகை",
    received: "வந்த பணம் மொத்தம்",
    cash: "ரொக்கமாக வந்தது",
    digital: "டிஜிட்டல் முறையில் வந்தது",
    unpaid: "இன்னும் வர வேண்டிய தொகை",
    expected: "பணப்பெட்டியில் இருக்க வேண்டிய ரொக்கம்",
    counted: "பணப்பெட்டியில் எண்ணிய ரொக்கம்",
    difference: "எண்ணிய ரொக்கத்தில் உள்ள வித்தியாசம்",
    unknown: "இன்னும் தெரியவில்லை",
    nextHeading: "அடுத்து பார்க்க வேண்டிய ஒரு விஷயம்",
    nextHandover: "பொருட்கள் கொடுக்கப்பட்டதா என்று முதலில் பாருங்கள். விற்பனை நடந்ததாக நினைக்காதீர்கள்.",
    nextCancelled: "ரத்து செய்யப்பட்ட ஆர்டரை விற்பனையாகக் கணக்கிடாதீர்கள்.",
    nextSplit: "எழுதியுள்ள ரொக்கம், டிஜிட்டல் முறையில் வந்தது, இன்னும் வர வேண்டியது ஆகியவற்றைச் சேர்த்தால் ஆர்டரின் மொத்தம் வருகிறதா என்று பாருங்கள்.",
    nextCount: "பணப்பெட்டியில் இருக்கும் ரொக்கத்தை மட்டும் எண்ணுங்கள். டிஜிட்டல் முறையில் வந்த பணத்தையோ இன்னும் வராத தொகையையோ அதோடு சேர்க்காதீர்கள்.",
    nextRecount: "காரணத்தை ஊகிப்பதற்கு முன் பணப்பெட்டியில் உள்ள ரொக்கத்தை மீண்டும் எண்ணுங்கள். கணக்கைச் சரிசெய்ய புதிதாக ஒரு விற்பனையைச் சேர்க்காதீர்கள்.",
    noNext: "இருக்க வேண்டிய ரொக்கமும் எண்ணிய ரொக்கமும் பொருந்துகின்றன. எதுவும் பதிவாகவில்லை.",
    unavailable: "இந்த மாதிரியைப் பார்க்க முடியவில்லை. எதுவும் பதிவாகவில்லை.",
    changed: "தேர்வு மாறிவிட்டது. புதிய முடிவைப் பார்க்க மீண்டும் சரிபாருங்கள்.",
    back: "மாதிரியைத் தேர்ந்தெடுக்கத் திரும்புங்கள்",
    clear: "பயிற்சி விவரங்களை நீக்குங்கள்",
    cleared: "பயிற்சி விவரங்கள் நீக்கப்பட்டன. எதுவும் பதிவாகவில்லை.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    const copy = surface === "host" ? hostCopy : surface === "view" ? viewCopy : null;
    return copy !== null && typeof key === "string" && Object.hasOwn(copy, key)
      ? Object.freeze({ status: "draft_text", text: copy[key] }) : missing;
  }

  return Object.freeze({
    locale: "ta",
    localeName: "தமிழ்",
    surface: "open-business-first-order-close",
    scope: "wave11_first_order_close_copy_only",
    baselineRevision: "07a11d5846fc84f0ce618aecaad0daff34c0e202",
    sourceRevision: "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4",
    status: "unreviewed_copy_draft",
    hostCopy, viewCopy, lookup,
  });
});
