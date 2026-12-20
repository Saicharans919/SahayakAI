/* Gujarati REUSABLE FIRST-CUSTOMER VIEW COPY DRAFT ONLY, pinned to Wave 9.
 * The host's forms, example inputs and static HTML are separate.
 * No active integration or independent native, rendered, device or voice proof.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessGujaratiFirstCustomerViewDraft = draft;
})(globalThis, function createGujaratiFirstCustomerViewDraft() {
  "use strict";

  const copy = Object.freeze({
    title: "પહેલા ગ્રાહક માટે પ્રેક્ટિસ",
    notice: "આ ફક્ત કલ્પિત પ્રેક્ટિસ છે. કોઈ વેચાણ થયું નથી. ગ્રાહકો ખરીદશે એવો આ પુરાવો નથી.",
    start: "ગયા વખતે તેમણે શું કર્યું એ યાદ કરો. એ જ વસ્તુ કે સેવા રાખો અને ફક્ત એક વાત બદલો.",
    handover: "ગ્રાહકને આપવાની જગ્યા",
    time: "સમય",
    quantity: "માત્રા",
    channel: "એ ગ્રાહક સુધી કેવી રીતે પહોંચશે?",
    price: "ફક્ત ઉદાહરણનો ભાવ",
    comparison: "આ ઉદાહરણમાં કયો વિકલ્પ ચાલે છે?",
    a: "વિકલ્પ A",
    b: "વિકલ્પ B",
    usual: "તેમની રોજની રીત એમ જ રાખો",
    neither: "બંનેમાંથી કોઈ વિકલ્પ ચાલતો નથી",
    unsure: "હજી ખાતરી નથી",
    example: "એક કલ્પિત ઉદાહરણ અજમાવો",
    sample: "ઉદાહરણ: એક વસ્તુ, લેવા માટે એક જ જગ્યા અને બે અલગ સમય. કલ્પિત ગ્રાહક સાંજે છ વાગ્યા પછી જ આવી શકે.",
    exception: "કઈ અડચણ આવી શકે?",
    missed_handover: "તેઓ સમયસર લેવા આવ્યા નહીં",
    unavailable_item: "વસ્તુ મળી શકે એમ નથી",
    out_of_scope: "તેમણે બીજું કામ માગ્યું",
    cannot_finish: "હું સમયસર પૂરું નહીં કરી શકું",
    refusal: "તેમણે ના પાડી",
    other: "બીજી કોઈ અડચણ",
    fallback: "પૈસા ખર્ચ્યા વગર શું કરી શકો?",
    stop_unavailable: "આ પ્રેક્ટિસ અટકાવો",
    recheck_on_paper: "કાગળ પર યોજના ફરી તપાસો",
    time_dry_run: "મનમાં પ્રેક્ટિસ કરીને કેટલો સમય લાગે એ માપો",
    roleplay: "શું કહેશો એ બોલીને જુઓ",
    sketch: "પગલાં ચિત્રમાં દોરો",
    compareAgain: "ફરી સરખાવો",
    stop: "અટકો અને વિગતો ભૂંસો",
    stopped: "પ્રેક્ટિસની વિગતો ભૂંસી દીધી છે. કંઈ સાચવી રાખ્યું નથી.",
    practise: "આ કલ્પિત ઉદાહરણમાં વિકલ્પ ચાલે છે. ખરેખર કર્યા વગર માત્ર પ્રેક્ટિસ કરો.",
    revise: "એક વાત બદલો અને ફરી સરખાવો.",
    pause: "અહીં અટકી શકો છો. કંઈ ખરીદવાની કે એની ગોઠવણ કરવાની જરૂર નથી.",
    unknown: "હજી પૂરતી માહિતી નથી.",
    missing: "એક બાકી વિગત સ્પષ્ટ કરો અથવા કલ્પિત ઉદાહરણ અજમાવો.",
    noDetail: "નામ વગરનું ઉદાહરણ વાપરો. કોઈની વ્યક્તિગત માહિતી ન લખો.",
    noAction: "અહીં ફક્ત પ્રેક્ટિસ થાય છે. કંઈ મોકલાતું નથી કે બુક થતું નથી. કોઈનો સંપર્ક થતો નથી અને પૈસા ચૂકવાતા નથી.",
    lead: "વહેલો સમય",
    later: "પછીનો સમય",
    smaller: "ઓછી માત્રા",
    larger: "વધુ માત્રા",
    pointOne: "ઉદાહરણની પહેલી જગ્યા",
    pointTwo: "ઉદાહરણની બીજી જગ્યા",
    pickup: "ગ્રાહક પોતે લેવા આવશે",
    counter: "કાઉન્ટર પરથી લઈ જશે",
    delivery: "પહોંચાડવાની કલ્પિત પ્રેક્ટિસ",
    buyer: "આ કોને જોઈતું હોઈ શકે?",
    buyerNeed: "ગયા વખતે તેમને શું જોઈતું હતું?",
    sellingLocality: "કયા વિસ્તારમાં વસ્તુ કે સેવા આપશો?",
    usualWay: "સામાન્ય રીતે તેઓ શું કરે છે?",
    offerUnit: "સરખાવવા માટે તમે કઈ એક નાની વસ્તુ કે સેવા આપી શકો?",
    capacity: "તમારી પાસે કેટલો સમય અને કયાં સાધનો છે?",
  });

  const missing = Object.freeze({ status: "unavailable", text: null });
  function lookup(key) {
    if (typeof key !== "string" || !Object.hasOwn(copy, key)) return missing;
    return Object.freeze({ status: "draft_text", text: copy[key] });
  }

  return Object.freeze({
    locale: "gu",
    localeName: "ગુજરાતી",
    surface: "first-customer-widget",
    scope: "wave9_first_customer_reusable_view_only",
    separateDraftScope: "first-customer-shell",
    sourceFile: "frontend/first-customer-practice/view.js",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, lookup,
  });
});
