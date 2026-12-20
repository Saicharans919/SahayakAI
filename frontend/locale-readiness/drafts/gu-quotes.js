/* Gujarati QUOTE COMPARISON COPY DRAFT ONLY, pinned to Wave 9.
 * Includes the fictional option labels, number prompts and blocked outcomes.
 * Not an active locale, a real quote source, or native/browser/device/voice proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessGujaratiQuotesDraft = draft;
})(globalThis, function createGujaratiQuotesDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "બે ભાવપત્રકો, એક જ માપદંડ",
    lead: "વસ્તુ, માત્રા અને માલ પહોંચાડવાની જગ્યા સરખી હોય તો જ કુલ ભાવ સરખાવો. પહેલાં કર અને પહોંચાડવાનો ખર્ચ તપાસો.",
    demo: "કલ્પિત ભાવપત્રકો · ફક્ત પ્રેક્ટિસ માટે",
    lang: "ભાષા",
    intro: "શું સરખાવવું છે?",
    introHelp: "વસ્તુ, એની માત્રા અને એને ક્યાં પહોંચાડવાની છે એ નક્કી કરો. બંને ભાવપત્રકો આ શરતો સાથે મેળ ખાતાં હોવા જોઈએ.",
    destination: "માલ પહોંચાડવાનો વિસ્તાર",
    origin: "માલ જ્યાંથી મોકલાશે એ વિસ્તાર",
    market: "ખરીદીની રીત",
    retail: "છૂટક",
    wholesale: "જથ્થાબંધ",
    direct: "બનાવનાર પાસેથી સીધું",
    contextDate: "કઈ તારીખને ધ્યાનમાં રાખીને સરખાવવું છે?",
    observed: "ભાવ જણાવ્યાની તારીખ",
    valid: "ભાવ માન્ય હોય એ છેલ્લી તારીખ",
    spec: "વસ્તુની ચોક્કસ વિગત",
    container250: "ઢાંકણવાળો સાદો 250 મિ.લી.નો ડબ્બો",
    container500: "ઢાંકણવાળો સાદો 500 મિ.લી.નો ડબ્બો",
    label40: "40 મિ.મી.નું સાદું સફેદ કાગળનું લેબલ",
    unit: "કયા એકમનો ભાવ છે?",
    item: "એક નંગ",
    pack: "25 નંગનું પૅક",
    quantity: "કેટલા નંગ કે પૅક?",
    price: "એક નંગ કે પૅકનો ભાવ (₹)",
    tax: "કર",
    transport: "પહોંચાડવાનો ખર્ચ",
    included: "ભાવમાં સામેલ છે",
    extra: "અલગથી ઉમેરો",
    unknown: "હજી ખબર નથી",
    choose: "પસંદ કરો",
    gachibowli: "ગચ્ચીબૌલી",
    markapur: "માર્કાપુર",
    taxAdd: "આખી માત્રા માટેનો કુલ કર (₹)",
    transportAdd: "આખી માત્રા પહોંચાડવાનો કુલ ખર્ચ (₹)",
    charges: "અલગથી ખર્ચ હોય તો એક નંગ માટે નહીં, પણ ભાવપત્રકમાં લખેલી આખી માત્રા માટેની રકમ લખો. ખર્ચ ખરેખર શૂન્ય હોય તો જ 0 લખો. ખબર ન હોય તો ખાલી રહેવા દો.",
    venueA: "પહેલું ભાવપત્રક",
    venueB: "બીજું ભાવપત્રક",
    sample: "કલ્પિત ભાવપત્રકો ભરો",
    reset: "ભરેલી વિગતો ભૂંસો",
    compare: "ભાવપત્રકો સરખાવો",
    output: "સરખામણીનું પરિણામ",
    empty: "બે ભાવપત્રકો ભરીને સરખાવો. ત્યાં સુધી કોઈ કુલ રકમ નહીં દેખાય.",
    matched: "સરખી શરતો પરની કુલ રકમો",
    matchedHelp: "આ રકમોમાં કર અને પહોંચાડવાનો ખર્ચ સામેલ છે. ઓછી રકમ દેખાય તો પણ એ ખરીદી કરવાની ભલામણ નથી.",
    blocked: "અત્યારે સરખાવી શકાતું નથી",
    notCurrent: "વિગતો બદલાઈ છે. ફરી સરખાવો.",
    quantityHint: "1 થી 500 સુધીની પૂર્ણ સંખ્યા લખો. 0–9 અથવા ૦–૯ વાપરો; બંને પ્રકારના અંક ભેળવશો નહીં.",
    moneyHint: "12.50 અથવા ૧૨.૫૦ની જેમ દશાંશ માટે બિંદુ વાપરો. એક જ પ્રકારના અંક લખો. વચ્ચે ખાલી જગ્યા, કૉમા, + કે − ન નાખો.",
    numberQuantity: "1 થી 500 સુધીની એક પૂર્ણ સંખ્યા, એક જ પ્રકારના અંકોમાં લખો.",
    numberRupees: "999999.99 સુધીની રકમ લખો. બિંદુ પછી વધુમાં વધુ બે અંક ચાલશે.",
    numberSwitch: "ભાષા બદલાઈ છે. તમે લખેલી સંખ્યા એવી જ છે. એને સુધારીને ફરી સરખાવો.",
    invalidContext: "સરખામણીની તારીખ અને માત્રા લખો. માત્રા 1 થી 500 સુધીની પૂર્ણ સંખ્યા હોવી જોઈએ.",
    unavailable: "હિસાબ ખૂલ્યો નહીં. આ પાનું અને એની સાથેની ફાઇલો એક જ ફોલ્ડરમાં રાખો.",
    noMatch: "ભરેલી વિગતો ફરી જુઓ. પૂરો ખર્ચ ખબર ન હોય તો કયા ભાવપત્રકની રકમ ઓછી છે એ નહીં દેખાડીએ.",
    verify: "પહેલાં શાની ખાતરી કરવી?",
    confirm: "આટલો માલ આ જ જગ્યાએ પહોંચાડવાનો આખો ભાવ કેટલો છે? કર અને પહોંચાડવાનો ખર્ચ એમાં સામેલ છે? આ ભાવ કઈ તારીખ સુધી માન્ય છે?",
    policy: "આ સાચા બજારભાવ નથી. નામ કે સંપર્કની માહિતી લેવાતી નથી. કંઈ મોકલવામાં આવતું નથી, ખરીદાતું નથી અને પૈસા પણ ચૂકવાતા નથી. પાનું રિફ્રેશ કરશો ત્યારે ભરેલી વિગતો ભૂંસાઈ જશે.",
    f_destination: "માલ પહોંચાડવાનો વિસ્તાર મેળ ખાતો નથી.",
    f_origin: "માલ ક્યાંથી મોકલાશે એ વિસ્તાર પસંદ કરો.",
    f_spec: "વસ્તુની વિગત મેળ ખાતી નથી.",
    f_unit: "ભાવનું એકમ મેળ ખાતું નથી. ભાવ એક નંગનો છે કે પૅકનો એ જુઓ.",
    f_quantity: "જે માત્રા માટે ભાવ આપ્યો છે એ મેળ ખાતી નથી.",
    f_channel: "ખરીદીની રીત મેળ ખાતી નથી.",
    f_expired: "સરખામણીની તારીખ પહેલાં આ ભાવની મુદત પૂરી થઈ ગઈ.",
    f_date: "ભાવ જણાવ્યાની તારીખ અને છેલ્લી તારીખ તપાસો. છેલ્લી તારીખ ભાવ જણાવ્યાની તારીખ પહેલાં ન હોવી જોઈએ.",
    f_future: "આ ભાવ સરખામણીની તારીખ પછી જણાવ્યો છે.",
    f_price: "એક નંગ કે પૅકનો ભાવ યોગ્ય રીતે લખો.",
    f_tax: "કર ભાવમાં સામેલ છે કે નહીં એ તપાસો. અલગ હોય તો આખી માત્રા માટે કેટલો કર છે એ લખો.",
    f_transport: "પહોંચાડવાનો ખર્ચ ભાવમાં સામેલ છે કે નહીં એ તપાસો. અલગ હોય તો આખી માત્રા માટે કેટલો ખર્ચ છે એ લખો.",
    f_unavailable: "આ ભાવપત્રક હિસાબ માટે જરૂરી શરતો સાથે મેળ ખાતું નથી.",
    qtyLine: "સરખાવેલી માત્રા",
    difference: "કુલ રકમો વચ્ચેનો તફાવત",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | સ્થાનિક ભાવપત્રકો સરખાવવાની પ્રેક્ટિસ",
    brand: "SahayakAI",
    noScript: "આ પ્રેક્ટિસ માટે JavaScript ચાલુ હોવું જરૂરી છે.",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "gu",
    localeName: "ગુજરાતી",
    surface: "local-quote-preview",
    scope: "wave9_standalone_quote_copy_only",
    sourceFile: "frontend/local-quote-preview/app.js",
    markupFile: "frontend/local-quote-preview/index.html",
    parserFile: "frontend/locale-readiness/local-numbers.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
