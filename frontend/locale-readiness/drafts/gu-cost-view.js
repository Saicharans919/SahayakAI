/* Gujarati COST WORKSHEET COPY DRAFT ONLY, pinned to Wave 9.
 * Covers this view and five fictional sample strings, not the host or later
 * surfaces. No active locale or independent native/browser/device/voice proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.BusinessCostViewGujaratiDraft = draft;
})(globalThis, function createGujaratiCostViewDraft() {
  "use strict";

  const copy = Object.freeze({
    businessIdea: "નાનો પ્રયત્ન કે ધંધાનો વિચાર (કલ્પિત)",
    title: "નાના પ્રયત્નનો ખર્ચ કાઢીને જુઓ",
    fictional: "ફક્ત કલ્પિત પ્રેક્ટિસ",
    spend: "આ ફક્ત ખર્ચનો અંદાજ છે. ખરેખર પૈસા ખર્ચાયા નથી અને ગ્રાહકો ખરીદશે એવો આ પુરાવો નથી.",
    noAction: "અહીં કંઈ ખરીદાતું નથી, મોકલાતું નથી કે ચૂકવાતું નથી. સાચું ભાવપત્રક, નામ, સંપર્ક કે ખાતાની વિગતો ન લખો.",
    start: "ખાલી હિસાબથી શરૂ કરો",
    clear: "અટકો અને હિસાબ ભૂંસો",
    cleared: "પ્રેક્ટિસની વિગતો ભૂંસી દીધી છે.",
    invalid: "કેટલીક વિગતો વાપરી શકાઈ નહીં. ટૂંકી કલ્પિત વિગતો લખો.",
    engine: "ખર્ચનો હિસાબ ખૂલ્યો નહીં.",
    scope: "ખર્ચ શેનો છે અને માલ ક્યાં પહોંચાડવાનો છે?",
    asOf: "પ્રેક્ટિસમાં ભાવપત્રક કઈ તારીખે તપાસવું છે?",
    area: "સામાન પહોંચાડવાનો વિસ્તાર",
    areaA: "કલ્પિત બજારનો વિસ્તાર",
    areaB: "કલ્પિત વર્કશોપનો વિસ્તાર",
    areaOther: "બીજો કલ્પિત વિસ્તાર",
    choose: "હજી ખબર નથી",
    applyArea: "આ વિસ્તાર અને તારીખ વાપરો",
    needArea: "પહેલાં સામાન પહોંચાડવાનો વિસ્તાર અને તારીખ પસંદ કરો.",
    lines: "આ પ્રયત્નના ખર્ચની યાદી",
    linesHint: "શરૂઆતમાં એક વાર થતો ખર્ચ અને દર પ્રયત્ને થતો ખર્ચ અલગ રાખો. એક વારમાં એક ખર્ચ ઉમેરો.",
    add: "એક ખર્ચ ઉમેરો",
    edit: "આ ખર્ચ બદલો",
    remove: "આ ખર્ચ કાઢી નાખો",
    apply: "ફેરફારવાળો ખર્ચ વાપરો",
    item: "વસ્તુ કે કામ (કલ્પિત નામ)",
    spec: "ચોક્કસ પ્રકાર કે પૅકનું માપ",
    phase: "ખર્ચનો પ્રકાર",
    startup: "શરૂઆતમાં એક વારનો ખર્ચ",
    recurring: "દર પ્રયત્ને થતો ખર્ચ",
    unit: "કયા એકમનો ભાવ છે?",
    itemUnit: "એક વસ્તુ કે એક કામ",
    pack: "એક પૅક (એમાં કેટલાં છે એ લખો)",
    kg: "કિલો",
    quantity: "પસંદ કરેલા એકમમાં કેટલું?",
    channel: "ખરીદીની રીત (કલ્પિત)",
    retail: "છૂટક",
    wholesale: "જથ્થાબંધ",
    direct: "બનાવનાર પાસેથી સીધું",
    quote: "કલ્પિત ભાવપત્રક",
    quoteHint: "આ ખર્ચ સાથે મેળ ખાતું એક કલ્પિત ભાવપત્રક જાતે પસંદ કરો. પસંદ ન કરો તો એ કુલ રકમમાં ગણાશે નહીં.",
    makeQuote: "કલ્પિત ભાવપત્રક તપાસો",
    chooseQuote: "આ ભાવપત્રક પસંદ કરો",
    deselect: "ભાવપત્રકની પસંદગી હટાવો",
    removeQuote: "આ કલ્પિત ભાવપત્રક કાઢી નાખો",
    selected: "પ્રેક્ટિસ માટે તમે પસંદ કરેલું ભાવપત્રક",
    notSelected: "હજી પસંદ કર્યું નથી",
    origin: "માલ જ્યાંથી મોકલાશે એ વિસ્તાર",
    destination: "માલ પહોંચાડવાનો વિસ્તાર",
    observed: "ભાવ જણાવ્યાની તારીખ",
    valid: "ભાવ માન્ય હોય એ છેલ્લી તારીખ",
    basePrice: "એક એકમનો ભાવ (₹)",
    tax: "કર",
    transport: "પહોંચાડવાનો ખર્ચ",
    included: "ભાવમાં સામેલ છે",
    extra: "અલગથી ઉમેરો",
    taxExtra: "આખી માત્રા માટેનો વધારાનો કર (₹)",
    transportExtra: "આખી માત્રા પહોંચાડવાનો વધારાનો ખર્ચ (₹)",
    landed: "બધા ખર્ચ સહિત માલ પહોંચાડવાની કુલ રકમ",
    assume: "ફક્ત અંદાજ",
    assumptionPrice: "એક એકમ માટે તમે ધારેલો કલ્પિત ભાવ (₹)",
    assumptionHint: "અંદાજ એ ભાવપત્રક નથી. ભાવપત્રકમાં ખર્ચ ન હોય તો એની જગ્યાએ અંદાજ ગણાશે નહીં.",
    needed: "ભાવપત્રકો પરથી પૂરો ખર્ચ હજી ખબર નથી",
    missing: "હજી ભાવપત્રક જોઈએ",
    expired: "પસંદ કરેલી તારીખ પહેલાં આ ભાવપત્રકની મુદત પૂરી થઈ ગઈ",
    mismatch: "ભાવપત્રક આ ખર્ચ સાથે મેળ ખાતું નથી. વસ્તુનો પ્રકાર, એકમ, માત્રા, ખરીદીની રીત અને માલ પહોંચાડવાનો વિસ્તાર તપાસો.",
    charges: "કર કે પહોંચાડવાનો ખર્ચ હજી ખબર નથી. અલગ ખર્ચ ખબર ન હોય તો જગ્યા ખાલી રાખો. રકમ ખરેખર શૂન્ય હોય તો જ 0 લખો.",
    totals: "કલ્પિત ખર્ચનો સરવાળો",
    known: "પસંદ કરેલાં ભાવપત્રકો પરથી અત્યાર સુધી ખબર છે એટલી રકમ",
    firstCycle: "શરૂઆતનો ખર્ચ + પહેલા પ્રયત્નનો ખર્ચ",
    firstCycleHelp: "આ એક પ્રેક્ટિસનો હિસાબ છે. આ ખરેખર થયેલા ખર્ચની નોંધ કે બિલ નથી.",
    funds: "ધંધા માટે રાખેલા પૈસા સાથે સરખામણી (ઇચ્છો તો)",
    fundsHint: "ઘરના ખર્ચના પૈસા ન ગણો. ફક્ત ધંધા માટે રાખેલા કલ્પિત પૈસા વાપરો. આ ઉધાર લેવાની સલાહ નથી.",
    openFunds: "ઇચ્છો તો ધંધા માટે રાખેલા પૈસા સાથે સરખાવો",
    fundsUnknown: "હજી ખબર નથી / હમણાં રહેવા દો",
    fundsZero: "₹0 (પ્રેક્ટિસમાં ધંધા માટે પૈસા રાખ્યા નથી)",
    fundsPositive: "એક કલ્પિત રકમ લખો",
    cashAmount: "ફક્ત ધંધા માટે રાખેલી કલ્પિત રકમ (₹)",
    compare: "આ પ્રેક્ટિસના કુલ ખર્ચ સાથે સરખાવો",
    noGap: "ધંધા માટે કેટલી રકમ છે એ ખબર ન હોય તો તફાવત નહીં ગણાય.",
    gap: "આ પ્રેક્ટિસમાં હજી જોઈતી રકમ",
    numberQuantityHint: "1 થી 500 સુધીની પૂર્ણ સંખ્યા લખો. 0–9 અથવા ૦–૯ વાપરો; બંને પ્રકારના અંક ભેળવશો નહીં.",
    numberRupeesHint: "12.50 અથવા ૧૨.૫૦ની જેમ દશાંશ માટે બિંદુ વાપરો. એક જ પ્રકારના અંક લખો. વચ્ચે ખાલી જગ્યા, કૉમા, + કે − ન નાખો.",
    numberQuantity: "1 થી 500 સુધીની એક પૂર્ણ સંખ્યા, એક જ પ્રકારના અંકોમાં લખો.",
    numberRupees: "999999.99 સુધીની રકમ લખો. બિંદુ પછી વધુમાં વધુ બે અંક ચાલશે. કૉમા કે +, −નાં ચિહ્ન ન વાપરો.",
    numberSwitch: "ભાષા બદલાઈ છે. તમે લખેલી સંખ્યા એવી જ છે. આગળ વધતાં પહેલાં એને સુધારો.",
    numberPositive: "રકમ શૂન્ય હોય તો ₹0 પસંદ કરો. નહીં તો શૂન્યથી મોટી રકમ લખો.",
    stale: "ફેરફાર હજી લાગુ કર્યા નથી. હિસાબ વાપરતાં પહેલાં એને લાગુ કરો.",
  });

  const fictionalSample = Object.freeze([
    "નમૂનાની કલ્પિત પેટી",
    "એક નાનો કલ્પિત પ્રયત્ન",
    "કલ્પિત કાગળનું કવર",
    "ઢાંકણવાળી સાદી પેટી",
    "એક સાદું કાગળનું કવર",
  ]);

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "gu",
    localeName: "ગુજરાતી",
    surface: "business-cost-view",
    scope: "wave9_business_cost_view_only",
    separateDraftScope: "business-cost-shell",
    sourceFile: "frontend/business-cost-practice/cost-view.js",
    parserFile: "frontend/locale-readiness/local-numbers.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, fictionalSample, lookup,
  });
});
