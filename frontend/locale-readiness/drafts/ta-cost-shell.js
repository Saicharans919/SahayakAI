/* Tamil COPY DRAFT ONLY for the delivered standalone cost-practice host.
 * The mounted cost view keeps a separate dictionary. No live picker wiring,
 * native review, real browser/device verification or speech support is implied.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.BusinessCostShellTamilDraft = draft;
})(globalThis, function createTamilDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "மொழி",
    reset: "நிறுத்தி விவரங்களை அழித்துவிடுங்கள்",
    tag: "செலவுப் பயிற்சி",
    title: "ஒரு சின்ன முயற்சிக்கு எவ்வளவு செலவாகும்?",
    notice: "இது கற்பனைப் பயிற்சி மட்டுமே. இவை உண்மையான விலைகளோ, செலவுகளோ, பில்களோ அல்ல.",
    offline: "இணையம் தேவையில்லை",
    idea: "எந்த வியாபாரத்தின் செலவைப் பார்க்க விரும்புகிறீர்கள்?",
    ideaHelp: "உங்கள் சொந்த வார்த்தைகளில் எழுதுங்கள். எந்தக் கற்பனை வியாபார யோசனையாக இருந்தாலும் பரவாயில்லை.",
    ideaHint: "உதாரணம்: சின்ன நிகழ்ச்சிகளுக்குக் காட்சிப் பலகைகளை வாடகைக்கு விடுவது",
    start: "என் செலவுப் பயிற்சியைத் தொடங்குகிறேன்",
    example: "கற்பனைச் செலவு உதாரணத்தை முயன்று பாருங்கள்",
    workTitle: "இந்தப் பயிற்சிக்கான செலவுகள்",
    edit: "யோசனையை மாற்றுங்கள்",
    workHint: "தெரியாத விலையையோ கட்டணத்தையோ காலியாக விடுங்கள். தெரியாதது பூஜ்யம் அல்ல. விவரங்கள் பொருந்தி நீங்கள் தேர்ந்தெடுத்த கற்பனை விலைகள் மட்டுமே கணக்கில் சேரும். வரியோ போக்குவரத்துச் செலவோ தெரியவில்லை என்றால் முழுத் தொகை இன்னும் தெரியவில்லை. 12.50 அல்லது ௧௨.௫௦ என ஒரே வகை இலக்கங்களைப் பயன்படுத்துங்கள். கமா, +, − வேண்டாம். செலவு மதிப்பீடு முழுமையான பிறகே, விரும்பினால் வியாபாரத்துக்கான கற்பனைப் பணத்துடன் ஒப்பிடலாம்.",
    privacy: "கற்பனை விவரங்களை மட்டுமே பயன்படுத்துங்கள். பெயர், தொலைபேசி எண், முழு முகவரி, கணக்கு விவரங்களை எழுத வேண்டாம்.",
    limits: "எதுவும் சேமிக்கப்படாது, அனுப்பப்படாது, பணமும் செலுத்தப்படாது. பக்கத்தை மூடினாலோ மீண்டும் ஏற்றினாலோ பயிற்சி விவரங்கள் அழிந்துவிடும்.",
    needed: "ஒரு கற்பனை யோசனையை எழுதுங்கள். அல்லது விருப்பமிருந்தால் உதாரணத்தை முயன்று பாருங்கள்.",
    private: "அந்த விவரம் அழிக்கப்பட்டது. பெயர், தொடர்பு எண், கணக்கு விவரம் எதையும் சேர்க்காமல் மீண்டும் எழுதுங்கள்.",
    invalid: "எளிய வார்த்தைகளில் ஒரு சின்ன வரி எழுதுங்கள்.",
    notLoaded: "பயிற்சிக்கான கோப்புகளை அவை இருந்த கோப்புறைகளிலேயே வைத்துவிட்டு இந்தப் பக்கத்தை மீண்டும் திறக்கவும்.",
    cleared: "பயிற்சியின் விவரங்கள் அழிக்கப்பட்டன. எதுவும் சேமிக்கப்படவில்லை.",
    edited: "முந்தைய பயிற்சிச் செலவுகள் அழிக்கப்பட்டன.",
    exampleIdea: "சின்ன நிகழ்ச்சிகளுக்குக் காட்சிப் பலகைகளை வாடகைக்கு விடுவது",
  });

  const staticCopy = Object.freeze({
    initialDocumentTitle: "SahayakAI",
    localizedDocumentTitle: "SahayakAI | செலவுப் பயிற்சி",
    noScript: "இந்தப் பயிற்சிக்கு JavaScript தேவை.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "ta",
    localeName: "தமிழ்",
    surface: "business-cost-shell",
    sourceRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    status: "unreviewed_copy_draft",
    copy,
    staticCopy,
    lookup,
  });
});
