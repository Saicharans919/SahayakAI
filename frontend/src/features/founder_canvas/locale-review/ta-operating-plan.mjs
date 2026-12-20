// Inactive actual-app copy only. Native read-aloud and any UI integration remain separate.
const operatingPlan = Object.freeze({
  entry: "முயற்சியை எப்படி நடத்துவது என்று திட்டமிடுங்கள் (விரும்பினால்)",
  title: "முயற்சி எப்படிப் போகும் என்று ஒத்திகை பார்க்கலாம்",
  note: "இது கற்பனையில் செய்யும் ஒத்திகை. எந்த வேலையும் செய்யவில்லை. எதையும் அனுப்பவோ கொடுக்கவோ இல்லை.",
  stepHelp: "உங்களுக்குப் பயன்படும் படிகளை மட்டும் எழுதுங்கள். மற்றவற்றைக் காலியாக விடலாம்.",
  prepare: "எதைத் தயார் செய்து வைப்பீர்கள்?",
  do: "எதை முயன்று பார்ப்பீர்கள்?",
  handover: "எப்படிக் காட்டுவீர்கள் அல்லது கொடுப்பீர்கள்?",
  details: "இடங்கள் அல்லது ஒரு தடை (விரும்பினால்)",
  areaHelp: "கற்பனையான ஊர் அல்லது சந்தையை எழுதுங்கள். ஆள் பெயர், முகவரி, பின் கோடு வேண்டாம். இந்த இரண்டு இடங்களும் வேறாக இருக்கலாம்.",
  workArea: "எங்கே வேலை செய்வீர்கள்?",
  handoverArea: "எங்கே காட்டுவீர்கள் அல்லது கொடுப்பீர்கள்?",
  interruption: "முயற்சிக்கு என்ன தடை வரலாம்?",
  response: "அப்படி நடந்தால் என்ன செய்வீர்கள்?",
  review: "என் ஒத்திகைத் திட்டத்தைப் பாருங்கள்",
  summary: "நீங்களே பார்த்த ஒத்திகைத் திட்டம்",
  notSet: "இன்னும் திட்டமிடவில்லை",
  skip: "இந்த ஒத்திகைத் திட்டத்தைத் தவிருங்கள்",
  back: "முயற்சிக்குத் திரும்புங்கள்",
  edit: "இந்த ஒத்திகைத் திட்டத்தை மாற்றுங்கள்",
  missing_step: "பார்க்க குறைந்தது ஒரு படியையாவது எழுதுங்கள். இல்லையென்றால் இந்தத் திட்டத்தைத் தவிர்க்கலாம்.",
  interruption_needed: "இந்தப் பதில் எந்தத் தடைக்கானது என்று எழுதுங்கள். இல்லையென்றால் இரண்டையும் காலியாக விடுங்கள்.",
  scope_unavailable: "திட்டத்தைப் பார்க்கும் முன் யோசனையையும் முயற்சியையும் மீண்டும் பாருங்கள்.",
  scope_changed: "யோசனையோ முயற்சியோ மாறிவிட்டது. புதிய திட்டத்தை மீண்டும் பாருங்கள்.",
  skipped: "இப்போதைக்குத் தவிர்த்துவிட்டீர்கள்.",
  unknown_field: "இந்த ஒத்திகையில் அந்த விவரம் இல்லை.",
  statusLabel: "முயற்சியை நடத்தும் ஒத்திகை",
  notStarted: "இன்னும் தொடங்கவில்லை.",
  unchecked: "இன்னும் திட்டத்தைப் பார்க்கவில்லை.",
  self_reviewed: "திட்டத்தை நீங்களே பார்த்துவிட்டீர்கள். எந்தப் படியும் முடிந்ததாகக் குறிக்கப்படவில்லை.",
});

const copies = Object.freeze({ operatingPlan });
const unavailable = Object.freeze({ status: "unavailable", text: null });

function lookup(surface, key) {
  if (surface !== "operatingPlan" || typeof key !== "string" || !Object.hasOwn(operatingPlan, key)) {
    return unavailable;
  }
  return Object.freeze({ status: "draft_text", text: operatingPlan[key] });
}

export const tamilFounderCanvasOperatingDraft = Object.freeze({
  locale: "ta",
  localeName: "தமிழ்",
  sourceRevision: "709e9b82f0bf94d13a692e7cbc2e90b7611f7347",
  scope: "react_founder_canvas_operating_copy_only",
  status: "unreviewed_copy_draft",
  copies,
  lookup,
});
