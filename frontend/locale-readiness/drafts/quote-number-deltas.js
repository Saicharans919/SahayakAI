/* Wave 9 quote-number COPY DELTAS ONLY. The three 67-key quote drafts
 * stay separate. This is neither a full translation nor a picker change.
 * Parser checks do not establish rendered, device, native or voice readiness.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.QuoteNumberDeltaDrafts = draft;
})(globalThis, function createQuoteNumberDeltaDrafts() {
  "use strict";

  const copies = Object.freeze({
    ta: Object.freeze({
      quantityHint: "1 முதல் 500 வரை முழு எண்ணாக எழுதுங்கள். 0–9 அல்லது ௦–௯ மட்டும்; இரண்டையும் கலந்து எழுதாதீர்கள்.",
      moneyHint: "12.50 அல்லது ௧௨.௫௦ போல புள்ளியைப் பயன்படுத்துங்கள். ஒரே வகை இலக்கங்களை எழுதுங்கள். இடைவெளி, கமா, + அல்லது − வேண்டாம்.",
      numberQuantity: "1 முதல் 500 வரை ஒரு முழு எண்ணை எழுதுங்கள். ஒரே வகை இலக்கங்களைப் பயன்படுத்துங்கள்.",
      numberRupees: "999999.99 வரை உள்ள தொகையை எழுதுங்கள். புள்ளிக்குப் பிறகு இரண்டு இலக்கங்கள் வரை எழுதலாம்.",
      numberSwitch: "மொழி மாறிவிட்டது. நீங்கள் எழுதிய எண் அப்படியே இருக்கிறது. அதைத் திருத்திய பிறகு மீண்டும் ஒப்பிடுங்கள்.",
    }),
    kn: Object.freeze({
      quantityHint: "1 ರಿಂದ 500 ರವರೆಗೆ ಪೂರ್ಣ ಸಂಖ್ಯೆ ಬರೆಯಿರಿ. 0–9 ಅಥವಾ ೦–೯ ಬಳಸಿ; ಎರಡನ್ನೂ ಬೆರೆಸಬೇಡಿ.",
      moneyHint: "12.50 ಅಥವಾ ೧೨.೫೦ ಹಾಗೆ ಚುಕ್ಕೆ ಹಾಕಿ. ಒಂದೇ ಬಗೆಯ ಅಂಕೆಗಳನ್ನು ಬಳಸಿ. ಖಾಲಿ ಜಾಗ, ಕಾಮಾ, + ಅಥವಾ − ಬೇಡ.",
      numberQuantity: "1 ರಿಂದ 500 ರವರೆಗಿನ ಒಂದು ಪೂರ್ಣ ಸಂಖ್ಯೆಯನ್ನು ಒಂದೇ ಬಗೆಯ ಅಂಕೆಗಳಲ್ಲಿ ಬರೆಯಿರಿ.",
      numberRupees: "999999.99 ವರೆಗಿನ ಮೊತ್ತ ಬರೆಯಿರಿ. ಚುಕ್ಕೆಯ ನಂತರ ಹೆಚ್ಚೆಂದರೆ ಎರಡು ಅಂಕೆಗಳು.",
      numberSwitch: "ಭಾಷೆ ಬದಲಾಗಿದೆ. ನೀವು ಬರೆದ ಸಂಖ್ಯೆ ಹಾಗೆಯೇ ಇದೆ. ಅದನ್ನು ತಿದ್ದಿ, ಮತ್ತೆ ಹೋಲಿಸಿ.",
    }),
    ml: Object.freeze({
      quantityHint: "1 മുതൽ 500 വരെയുള്ള മുഴുവൻ സംഖ്യ നൽകൂ. 0–9 അല്ലെങ്കിൽ ൦–൯ മാത്രം. രണ്ടുതരം അക്കങ്ങൾ കൂട്ടിക്കലർത്തരുത്.",
      moneyHint: "12.50 അല്ലെങ്കിൽ ൧൨.൫൦ എന്നതുപോലെ കുത്ത് ഉപയോഗിക്കൂ. ഒരേ തരം അക്കങ്ങൾ വേണം. ഇടവേളയോ കോമയോ +, − ചിഹ്നങ്ങളോ വേണ്ട.",
      numberQuantity: "1 മുതൽ 500 വരെയുള്ള ഒരു മുഴുവൻ സംഖ്യ നൽകൂ. ഒരേ തരം അക്കങ്ങൾ ഉപയോഗിക്കൂ.",
      numberRupees: "999999.99 വരെയുള്ള തുക നൽകൂ. കുത്തിനു ശേഷം പരമാവധി രണ്ട് അക്കം.",
      numberSwitch: "ഭാഷ മാറി. നിങ്ങൾ നൽകിയ സംഖ്യ അതേപടി ഉണ്ട്. അത് തിരുത്തിയ ശേഷം വീണ്ടും താരതമ്യം ചെയ്യൂ.",
    }),
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(locale, key) {
    if (typeof locale !== "string" || !Object.hasOwn(copies, locale)) return missing;
    const copy = copies[locale];
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    surface: "local-quote-preview",
    scope: "wave9_added_quote_number_copy_only",
    baselineRevision: "e3db06e84173add4e729f2d411f8b1966588c01a",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    sourceFile: "frontend/local-quote-preview/app.js",
    parserFile: "frontend/locale-readiness/local-numbers.js",
    status: "unreviewed_copy_delta",
    copies,
    lookup,
  });
});
