/* Gujarati FIRST-CUSTOMER HOST COPY DRAFT ONLY, pinned to Wave 9.
 * This covers the entry/forms, example and host outcomes, not the reusable
 * widget or later numeric-input behavior. Nothing here enables Gujarati.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessGujaratiFirstCustomerShellDraft = draft;
})(globalThis, function createGujaratiFirstCustomerShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ભાષા",
    stop: "અટકો અને વિગતો ભૂંસો",
    kicker: "નાના ધંધાની પ્રેક્ટિસ",
    heading: "પહેલા ગ્રાહક સુધી કેવી રીતે પહોંચશો?",
    simulation: "આ કલ્પિત પ્રેક્ટિસ છે. કોઈ વેચાણ થયું નથી. ગ્રાહકો ખરીદશે એવો આ પુરાવો નથી.",
    progress: "પગલાં",
    stepIdea: "વિચાર",
    stepContext: "ગ્રાહક અને વિસ્તાર",
    stepCompare: "બે વિકલ્પ",
    stepResponse: "પ્રેક્ટિસનું પરિણામ",
    local: "ઇન્ટરનેટ વગર",
    ideaLabel: "પહેલા ગ્રાહક માટે શું અજમાવવા માગો છો?",
    ideaHelp: "કોઈ પણ ધંધાનો વિચાર કે તમારો પોતાનો પ્રશ્ન ચાલશે. એક વાક્ય પૂરતું છે.",
    ideaHint: "દા.ત. સાઇકલનું એક પંચર રિપેર કરવાનું કામ હું ક્યારે લઈ શકું?",
    start: "મારા વિચારથી શરૂઆત કરો",
    sample: "એક કલ્પિત ઉદાહરણ અજમાવો",
    contextTitle: "કોણ ખરીદી શકે?",
    contextHelp: "ફક્ત કલ્પિત વિગતો લખો. જે ખબર નથી એ ખાલી રાખી શકો.",
    sellingLocality: "કયા વિસ્તારમાં વેચવાનો વિચાર છે?",
    buyer: "કોણ ખરીદી શકે?",
    buyerNeed: "ગયા વખતે તેમને શું જોઈતું હતું?",
    usualWay: "સામાન્ય રીતે તેઓ શું કરે છે?",
    back: "પાછા જાઓ",
    continueKnown: "જેટલી ખબર છે એટલી માહિતીથી આગળ વધો",
    variantsTitle: "બે વિકલ્પમાં એક જ વાત બદલો",
    variantsHelp: "બંને વિકલ્પમાં એ જ નાની વસ્તુ કે સેવા રાખો. ફક્ત એક વાત બદલો. જે ખબર નથી એ ખાલી રહેવા દો.",
    offerUnit: "એક નાની ખરીદીમાં શું મળશે?",
    channel: "એ ગ્રાહક સુધી કેવી રીતે પહોંચશે?",
    capacity: "તમારી પાસે કેટલો સમય અને કયાં સાધનો છે?",
    variable: "કઈ એક વાત બદલવી છે?",
    unknown: "ખબર નથી",
    time: "સમય",
    handover: "ગ્રાહકને આપવાની જગ્યા",
    quantity: "માત્રા",
    how: "આપવાની રીત",
    optionA: "વિકલ્પ A",
    optionB: "વિકલ્પ B",
    fitTitle: "કલ્પિત વિકલ્પો મેળ ખાય છે કે નહીં એ જુઓ (ઇચ્છો તો)",
    fitHelp: "વિકલ્પ ચાલશે એવું પહેલેથી ન માનો. ખબર ન હોય તો એમ જ રહેવા દો.",
    aBuyer: "A: ગ્રાહકની જરૂર સાથે મેળ ખાય છે?",
    aCapacity: "A: તમારા સમય અને સાધનોથી થઈ શકશે?",
    bBuyer: "B: ગ્રાહકની જરૂર સાથે મેળ ખાય છે?",
    bCapacity: "B: તમારા સમય અને સાધનોથી થઈ શકશે?",
    fits: "મેળ ખાય છે",
    mismatch: "મેળ ખાતું નથી",
    repairable: "મેળ ન ખાય તો પૈસા ખર્ચ્યા વગર એક વાત બદલી શકું છું.",
    sampleLoaded: "આ કલ્પિત ઉદાહરણની વિગતો છે. ઇચ્છો તો બદલી શકો.",
    compare: "બંને વિકલ્પ સરખાવો",
    outcomeTitle: "આ પ્રેક્ટિસમાં શું ચાલે છે?",
    only: "ફક્ત કલ્પિત પ્રેક્ટિસ",
    usualChoice: "તેમની રોજની રીત",
    sharedOffer: "બંનેમાં એ જ વસ્તુ કે સેવા:",
    changedOne: "ફક્ત આ વાત બદલાઈ:",
    mockNeed: "કલ્પિત ગ્રાહકની જરૂર:",
    mockCapacity: "પ્રેક્ટિસમાં માની લીધેલી મર્યાદા:",
    nextStep: "પૈસા ખર્ચ્યા વગર આગળનું એક પગલું",
    edit: "પ્રેક્ટિસની વિગતો બદલો",
    privacy: "નામ, ફોન નંબર, પૂરું સરનામું કે સાચો ઓર્ડર ન લખો. આ પાનું તમારું લખેલું સાચવતું નથી કે ક્યાંય મોકલતું નથી.",
    scope: "અહીંથી ખરીદી, ચુકવણી, અરજી કે સાચા ગ્રાહકનો સંપર્ક કરી શકાતો નથી.",
    cleared: "પ્રેક્ટિસની વિગતો ભૂંસી દીધી છે. કંઈ સાચવી રાખ્યું નથી.",
    notReady: "પ્રેક્ટિસની બધી ફાઇલો એક જ ફોલ્ડરમાં રાખો અને આ પાનું ફરી ખોલો.",
    writeIdea: "એક વિચાર કે પ્રશ્ન લખો. ઇચ્છો તો ઉદાહરણ અજમાવો.",
    timeHint: "એક જ સમય 0–9 અંકમાં લખો. દા.ત. 17:00",
    quantityHint: "0–9 અંકમાં એક જ પૂર્ણ સંખ્યા લખો. દા.ત. 3",
    oneTerm: "ફક્ત જે એક વાત બદલાય એ લખો.",
    badTime: "દરેક વિકલ્પમાં 24 કલાકની રીત પ્રમાણે 0–9 અંકમાં એક જ સમય લખો. દા.ત. 17:00",
    badQuantity: "દરેક વિકલ્પ માટે 1 થી 999 સુધીની એક પૂર્ણ સંખ્યા 0–9 અંકમાં લખો.",
    omitted: "કેટલીક વિગતો સલામત રીતે વાપરી શકાઈ નહીં, એટલે ભૂંસી દીધી છે. વ્યક્તિગત માહિતી વગર કલ્પિત ઉદાહરણથી ફરી અજમાવો.",
    missingAxis: "બદલવા માટે એક જ વાત પસંદ કરો.",
    missingOptions: "વિકલ્પ A અને B માટે અલગ અલગ વિગત લખો.",
    missingUsual: "વિકલ્પ A અને B કરતાં અલગ હોય એવી રોજની રીત લખો.",
    unknownStep: "જે એક વાત ખબર નથી એ લખી રાખો. એના પરથી કોઈને ખરીદવામાં રસ છે એવું ન ગણો.",
    pauseStep: "અહીં જ અટકો. કંઈ બુક ન કરો અને કંઈ ખરીદશો નહીં.",
    reviseStep: "કાગળ પર એક ફેરફાર લખો અને ફરી સરખાવો.",
    practiseStep: "તમારી પાસે જે છે એ જ વાપરીને વસ્તુ કે કામ આપવાનાં પગલાં મનમાં એક વાર કરીને જુઓ.",
    recheck: "તમારી પાસે જે કાગળ છે એના પર એક વાર પગલાં તપાસો.",
    dry: "બહાર ગયા વગર ઘરે માલ આપવાની કલ્પના કરીને કેટલો સમય લાગે એ માપો.",
    role: "કોઈનો સંપર્ક કર્યા વગર, તમે શું કહેશો એ એક વાક્ય બોલીને જુઓ.",
    draw: "તમારી પાસે જે કાગળ છે એના પર વસ્તુ લેવાથી આપવાનાં પગલાં ચિત્રમાં દોરો.",
  });

  const sample = Object.freeze({
    idea: "સાઇકલનું એક પંચર રિપેર કરવું",
    sellingLocality: "એક કલ્પિત બજારનો વિસ્તાર",
    buyer: "સાંજે કામ પરથી પાછા આવતા લોકો",
    buyerNeed: "તેઓ 18:00 પછી જ આવી શકે",
    usualWay: "તેઓ રિપેર માટે પોતાની રોજની દુકાને જાય છે",
    offerUnit: "સાઇકલનું એક પંચર રિપેર કરવું",
    channel: "એ જ કલ્પિત જગ્યાએ સાઇકલ લેવી અને પાછી આપવી",
    capacity: "બેમાંથી કોઈ પણ કલ્પિત સમયે એક કામ કરી શકું છું",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | પ્રેક્ટિસનું પરિણામ",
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
    surface: "first-customer-shell",
    scope: "wave9_first_customer_host_only",
    separateDraftScope: "first-customer-reusable-view",
    sourceFile: "frontend/first-customer-practice/app.js",
    markupFile: "frontend/first-customer-practice/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, sample, staticCopy, lookup,
  });
});
