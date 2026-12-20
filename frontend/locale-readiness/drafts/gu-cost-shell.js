/* Gujarati COST HOST COPY DRAFT ONLY, pinned to Wave 9.
 * Entry and optional example only. Quote matching, calculation, number input
 * and optional cash belong to the view; this draft does not enable Gujarati.
 */
(function install(root, create) {
  const draft = create();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessGujaratiCostShellDraft = draft;
})(globalThis, function createGujaratiCostShellDraft() {
  "use strict";

  const copy = Object.freeze({
    language: "ભાષા",
    reset: "અટકો અને વિગતો ભૂંસો",
    tag: "ખર્ચ કાઢવાની પ્રેક્ટિસ",
    title: "એક નાના પ્રયત્નમાં કેટલો ખર્ચ થશે?",
    notice: "આ ફક્ત કલ્પિત પ્રેક્ટિસ છે. આ સાચા ભાવ, ખરેખર થયેલો ખર્ચ કે બિલ નથી.",
    offline: "ઇન્ટરનેટની જરૂર નથી",
    idea: "કયા ધંધાનો ખર્ચ કાઢીને જોવો છે?",
    ideaHelp: "તમારો વિચાર તમારા શબ્દોમાં લખો. કોઈ પણ કલ્પિત ધંધો ચાલશે.",
    ideaHint: "દા.ત. નાના કાર્યક્રમો માટે બોર્ડ ભાડે આપવાં",
    start: "મારા વિચારનો ખર્ચ કાઢીને જુઓ",
    example: "ખર્ચનું એક કલ્પિત ઉદાહરણ અજમાવો",
    workTitle: "આ પ્રેક્ટિસના ખર્ચ",
    edit: "વિચાર બદલો",
    workHint: "ભાવ ખબર ન હોય તો જગ્યા ખાલી રાખો. ખાલી એટલે શૂન્ય નહીં. આ પ્રેક્ટિસમાં વસ્તુ, માપનું એકમ, માત્રા અને માલ પહોંચાડવાનો વિસ્તાર મેળ ખાતાં હોય એવું કલ્પિત ભાવપત્રક જ ખર્ચમાં ગણો.",
    privacy: "ફક્ત કલ્પિત વિગતો વાપરો. નામ, ફોન નંબર, પૂરું સરનામું કે ખાતાની માહિતી ન લખો.",
    limits: "અહીં કંઈ સાચવાતું નથી, ક્યાંય મોકલાતું નથી અને પૈસા ચૂકવાતા નથી. પાનું બંધ કે રિફ્રેશ કરશો ત્યારે પ્રેક્ટિસની વિગતો ભૂંસાઈ જશે.",
    needed: "કલ્પિત ધંધાનો વિચાર લખો અથવા ઇચ્છો તો ઉદાહરણ અજમાવો.",
    private: "એ વિગત ભૂંસી છે. નામ, સંપર્કની માહિતી કે ખાતાની વિગતો વગર ફરી અજમાવો.",
    invalid: "સાદા શબ્દોમાં એક નાનું વાક્ય લખો.",
    notLoaded: "પ્રેક્ટિસની ફાઇલો એમનાં મૂળ ફોલ્ડરમાં રાખો અને આ પાનું ફરી ખોલો.",
    cleared: "પ્રેક્ટિસની વિગતો ભૂંસી દીધી છે. કંઈ સાચવી રાખ્યું નથી.",
    edited: "પહેલાની પ્રેક્ટિસના ખર્ચ ભૂંસી દીધા છે.",
    exampleIdea: "નાના કાર્યક્રમો માટે પ્રદર્શનનાં બોર્ડ ભાડે આપવાં",
  });

  const staticCopy = Object.freeze({
    documentTitle: "SahayakAI | ખર્ચ કાઢવાની પ્રેક્ટિસ",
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
    surface: "business-cost-shell",
    scope: "wave9_business_cost_host_only",
    separateDraftScope: "business-cost-view",
    sourceFile: "frontend/business-cost-practice/app.js",
    markupFile: "frontend/business-cost-practice/index.html",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft",
    copy, staticCopy, lookup,
  });
});
