/* Load evidence-record.js first. A trusted host may explicitly mount
 * OpenBusinessEvidenceRecordView.mount(element,{fictional:true,language:"te"}).
 * No founder context is read. Destroy the view when leaving the host scope. */
(function install(root, create) {
  const api = create(root.OpenBusinessEvidenceRecord);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessEvidenceRecordView = api;
})(globalThis, function createView(engine) {
  "use strict";
  const F = Object.freeze;
  const locales = ["te", "hi", "en"];
  const fixtures = ["written_sample_a", "written_sample_b"];
  const roles = ["delivery", "operating", "selling"];
  const places = ["sample_delivery", "sample_operating", "sample_dispatch"];
  const days = ["2026-01-15", "2026-01-09", "2026-01-10", "2026-01-31", "2026-02-01"];
  const mounts = new WeakMap();
  const copy = {
    title: ["రాతపూర్వక ధర వివరాలు చూసే సాధన", "लिखित भाव देखने का अभ्यास", "Practice reading a written quote"],
    boundary: ["ఇవి కల్పిత ఉదాహరణలు. నిజమైన వివరాలేవీ నిర్ధారించలేదు.", "ये काल्पनिक नमूने हैं। किसी असली जानकारी की पुष्टि नहीं हुई है।", "Fictional samples only. No real evidence has been verified."],
    fixture: ["ఏ ఉదాహరణ చూడాలి?", "कौन-सा नमूना देखें?", "Which sample would you like to read?"],
    role: ["ఏ చోటు కోసం చూస్తున్నారు?", "आप किस जगह के लिए देख रहे हैं?", "Which place is this for?"],
    place: ["ఉదాహరణలో ఆ చోటు ఏది?", "नमूने में वह कौन-सी जगह है?", "Which example area?"],
    day: ["ఉదాహరణలో చూసే రోజు", "नमूने में जाँच का दिन", "Practice check date"],
    extra: ["సాధన ఉదాహరణను మార్చండి", "अभ्यास के नमूने की जानकारी बदलें", "Change the practice scenario"],
    choose: ["ఒకటి ఎంచుకోండి", "एक चुनें", "Choose one"],
    unknown: ["ఇంకా తెలియదు", "अभी पता नहीं", "Not known yet"],
    written_sample_a: ["రాసిన ఉదాహరణ 1", "लिखित नमूना 1", "Written sample A"],
    written_sample_b: ["రాసిన ఉదాహరణ 2", "लिखित नमूना 2", "Written sample B"],
    delivery: ["సరుకు అందే చోటు", "जहाँ सामान पहुँचना है", "Where supplies arrive"],
    operating: ["పని చేసే చోటు", "जहाँ आप काम करेंगे", "Where you operate"],
    selling: ["అమ్మే చోటు", "जहाँ आप बेचेंगे", "Where you sell"],
    sample_delivery: ["ఉదాహరణ చోటు 1", "नमूने की जगह 1", "Example area A"],
    sample_operating: ["ఉదాహరణ చోటు 2", "नमूने की जगह 2", "Example area B"],
    sample_dispatch: ["ఉదాహరణ చోటు 3", "नमूने की जगह 3", "Example area C"],
    item: ["వస్తువు", "सामान", "Item"],
    specification: ["రకం, సైజు", "किस्म और आकार", "Specification"],
    unit: ["కొలత", "इकाई", "Unit"],
    quantity: ["ఎన్ని కావాలి?", "कितने चाहिए?", "Quantity"],
    sample_item_a: ["ఉదాహరణ వస్తువు 1", "नमूने का सामान 1", "Example item A"],
    sample_item_b: ["ఉదాహరణ వస్తువు 2", "नमूने का सामान 2", "Example item B"],
    sample_spec_a: ["రకం, సైజు 1", "किस्म और आकार 1", "Type and size A"],
    sample_spec_b: ["రకం, సైజు 2", "किस्म और आकार 2", "Type and size B"],
    pack: ["ప్యాకెట్", "पैकेट", "Pack"],
    kg: ["కిలో", "किलो", "Kilogram"],
    "single-item": ["ఒక్క వస్తువు", "एक नग", "Single item"],
    "3": ["3", "3", "3"],
    "4": ["4", "4", "4"],
    "2026-01-09": ["9 జనవరి 2026", "9 जनवरी 2026", "9 January 2026"],
    "2026-01-10": ["10 జనవరి 2026", "10 जनवरी 2026", "10 January 2026"],
    "2026-01-31": ["31 జనవరి 2026", "31 जनवरी 2026", "31 January 2026"],
    "2026-01-15": ["15 జనవరి 2026", "15 जनवरी 2026", "15 January 2026"],
    "2026-02-01": ["1 ఫిబ్రవరి 2026", "1 फ़रवरी 2026", "1 February 2026"],
    sampleTerms: ["రాసిన వివరాలు: ఉదాహరణ వస్తువు 1, రకం సైజు 1, మూడు ప్యాకెట్లు. ఉదాహరణ చోటు 3 నుంచి పంపి, చోటు 1కి అందించాలి. 10 నుంచి 31 జనవరి 2026 వరకు వర్తిస్తుంది.", "लिखी शर्तें: नमूने का सामान 1, किस्म और आकार 1, तीन पैकेट। जगह 3 से भेजना है, जगह 1 पर पहुँचाना है। 10 से 31 जनवरी 2026 तक मान्य।", "Written terms: example item A, type and size A, three packs. Dispatch from example area C, delivery to example area A. Valid 10 to 31 January 2026."],
    chosenTerms: ["సాధన కోసం మీ ఎంపిక", "अभ्यास के लिए आपका चुनाव", "Your practice scenario"],
    dateFits: ["మీరు ఎంచుకున్న రోజు రాసిన గడువులో ఉంది.", "चुना हुआ दिन लिखी हुई तारीख़ों के बीच है।", "The selected day fits the written dates."],
    dateUnknown: ["సాధనలో ఏ రోజు చూడాలో ఎంచుకోలేదు.", "अभ्यास के लिए कोई दिन नहीं चुना है।", "No practice date was selected."],
    dateEarly: ["మీరు ఎంచుకున్న రోజుకు రాసిన గడువు ఇంకా మొదలవలేదు.", "चुने हुए दिन लिखी हुई अवधि अभी शुरू नहीं हुई थी।", "The selected day is before the written start date."],
    dateExpired: ["మీరు ఎంచుకున్న రోజుకు రాసిన గడువు ముగిసింది.", "चुने हुए दिन तक लिखी हुई अवधि खत्म हो गई थी।", "The selected day is after the written end date."],
    review: ["రాసిన వివరాలు చూడండి", "लिखी शर्तें देखें", "Review written terms"],
    result: ["ఉదాహరణ చూసిన తర్వాత", "नमूना देखने के बाद", "What the sample says"],
    unchecked: ["ఏదీ నిర్ధారించలేదు", "किसी बात की पुष्टि नहीं हुई", "Nothing verified"],
    roleLabel: ["సరుకు అందే చోటు", "सामान पहुँचने की जगह", "Delivery place"],
    roleMatch: ["సరుకు అందే చోటునే ఎంచుకున్నారు.", "आपने सामान पहुँचने की जगह चुनी है।", "You picked the delivery role."],
    roleWrong: ["మీ ఎంపిక సరుకు అందే చోటు కాదు. ఆ చోటు సరిపోతుందో చూడలేదు.", "आपने सामान पहुँचने की जगह नहीं चुनी। वह जगह मेल खाती है या नहीं, यह नहीं देखा।", "You picked a different place role. The delivery area was not checked."],
    roleUnknown: ["సరుకు అందే చోటు పాత్ర ఇంకా తెలియదు. ఆ చోటు సరిపోతుందో చూడలేదు.", "पता नहीं कि यह सामान पहुँचने की जगह है या नहीं। उस जगह का मिलान नहीं किया गया।", "The delivery role is unknown. The delivery area was not checked."],
    tax: ["పన్ను", "कर", "Tax"],
    transport: ["రవాణా రుసుము", "ढुलाई शुल्क", "Delivery fee"],
    included: ["ఇప్పటికే కలిపారని రాశారు; ఉచితం అని కాదు.", "शामिल लिखा है; इसका मतलब मुफ़्त नहीं है।", "Written as included, not free."],
    quoted_zero: ["రుసుము లేదని స్పష్టంగా రాశారు.", "साफ़ लिखा है कि कोई शुल्क नहीं है।", "Explicitly written as zero."],
    quoted_nonzero: ["వేరే రుసుము ఉందని రాశారు.", "अलग से शुल्क बताया गया है।", "Written as a separate charge."],
    feeUnknown: ["రాయలేదు. రుసుము లేదని అనుకోకండి.", "लिखा नहीं है। इसे शून्य न मानें।", "Not stated. Don’t treat this as zero."],
    next: ["ఇక చూడాల్సిన ఒక్క విషయం", "अब एक बात देखें", "One thing to check next"],
    nextItem: ["మీకు కావాల్సిన వస్తువే రాసి ఉందో చూడండి.", "देखें कि जिस सामान की ज़रूरत है, वही लिखा है या नहीं।", "Check that the written terms name the exact item you picked."],
    nextSpec: ["మీకు కావాల్సిన రకం, సైజు అక్కడ రాశారో చూడండి.", "देखें कि वही किस्म और आकार लिखा है या नहीं।", "Check for the same specification in writing."],
    nextUnit: ["మీరు ఎంచుకున్న కొలతే రాసి ఉందో చూడండి. వేరే కొలతను మార్చి లెక్కించలేదు.", "देखें कि वही इकाई लिखी है या नहीं। यहाँ दूसरी इकाई में बदलकर नहीं देखा गया।", "Check that the same unit is written. One unit has not been converted into another."],
    nextQuantity: ["మీకు ఎన్ని కావాలో, అన్నే రాశారో చూడండి.", "देखें कि जितने चाहिए, उतने ही लिखे हैं या नहीं।", "Check that the written quantity is the one you picked."],
    nextRole: ["ఈ రాసిన వివరాలు సరుకు అందే చోటుకేనా చూడండి. పని చేసే, అమ్మే చోట్లు వేరు కావచ్చు.", "देखें कि लिखी शर्तें सामान पहुँचने की जगह की हैं। काम करने और बेचने की जगह अलग हो सकती है।", "Check that the written terms cover the delivery role, not the place you work or sell."],
    nextArea: ["సరుకు అందాల్సిన చోటు, రాసిన చోటు రెండూ ఒకటేనా చూడండి.", "देखें कि सामान जहाँ पहुँचना है, वही जगह लिखी है या नहीं।", "Check whether the exact area where supplies should arrive is the one written."],
    nextDate: ["మీరు చూసే రోజుకు ఈ రాసిన వివరాలు వర్తిస్తాయో చూడండి.", "देखें कि जिस दिन आप जाँच रहे हैं, उस दिन लिखी शर्तें मान्य हैं या नहीं।", "Check whether the written terms are valid on the practice date."],
    nextFee: ["రవాణా రుసుము కలిపారా, వేరుగా ఉందా, లేదా రుసుము లేదని స్పష్టంగా రాశారా చూడండి.", "देखें कि ढुलाई शुल्क शामिल है, अलग है, या साफ़ तौर पर शून्य लिखा है।", "Look for a written line that says delivery is included, separate, or explicitly zero."],
    noNext: ["ఈ ఉదాహరణలో ఇక చూడాల్సిన అంశం కనిపించలేదు. నిజమైన వివరాలేవీ నిర్ధారించలేదు.", "इस नमूने में देखने के लिए कुछ बाकी नहीं दिखा। किसी असली जानकारी की पुष्टि नहीं हुई।", "No missing detail in this sample. Nothing real was verified."],
    back: ["ఉదాహరణల దగ్గరకు వెళ్లండి", "नमूनों पर वापस जाएँ", "Back to sample choices"],
    clear: ["సాధన తొలగించండి", "अभ्यास साफ़ करें", "Clear practice"],
    changed: ["ఎంపిక మారింది. మళ్లీ చూసే వరకు పాత వివరాలు కనిపించవు.", "चुनाव बदल गया। फिर से देखने तक पुराने नतीजे नहीं दिखेंगे।", "Selection changed. Review again to see a result."],
    cleared: ["సాధన తొలగించాం. ఏదీ నిర్ధారించలేదు.", "अभ्यास साफ़ कर दिया। किसी बात की पुष्टि नहीं हुई।", "Practice cleared. Nothing was verified."],
    returned: ["పాత వివరాలు తొలగించాం. ఇంకా ఏదీ నిర్ధారించలేదు.", "पुराना नतीजा हटा दिया। किसी बात की पुष्टि नहीं हुई।", "Result removed. Nothing was verified."],
    unavailable: ["ఈ ఉదాహరణను ఇప్పుడు చూడలేం. ఏదీ నిర్ధారించలేదు.", "यह नमूना अभी नहीं देखा जा सकता। किसी बात की पुष्टि नहीं हुई।", "This sample couldn’t be reviewed. Nothing was verified."],
  };
  const selections = {
    fixtureId: { values: fixtures, label: "fixture", empty: "choose" },
    destinationRole: { values: roles, label: "role", empty: "unknown" },
    destinationId: { values: places, label: "place", empty: "unknown" },
    asOf: { values: days, label: "day", empty: "unknown" },
    itemRef: { values: ["sample_item_a","sample_item_b"], label: "item", empty: "unknown" },
    specRef: { values: ["sample_spec_a","sample_spec_b"], label: "specification", empty: "unknown" },
    unit: { values: ["pack","kg","item"], label: "unit", empty: "unknown" },
    quantity: { values: ["3","4"], label: "quantity", empty: "unknown" },
  };
  const defaults = () => ({
    fixtureId: "", destinationRole: "delivery", destinationId: "sample_delivery", asOf: days[0],
    itemRef: "sample_item_a", specRef: "sample_spec_a", unit: "pack", quantity: "3",
  });
  const locale = value => {
    const name = typeof value === "string" ? value.toLowerCase().split("-")[0] : "";
    return locales.includes(name) ? name : "te";
  };

  function mount(node, options = {}) {
    if (!node || node.nodeType !== 1 || !node.ownerDocument) throw new TypeError("Quote review requires a DOM element");
    mounts.get(node)?.destroy();
    const doc = node.ownerDocument;
    const active = options?.fictional === true && typeof engine?.review === "function" &&
      fixtures.every(id => engine.fixtureIds?.includes(id));
    let language = locale(options?.language), values = defaults(), revision = 0, record = null;
    let closed = false, expanded = false, message = "";
    let controls, result, notice, submit;
    const tr = key => copy[key][locales.indexOf(language)];
    function el(tag, text = null, attrs = {}) {
      const out = doc.createElement(tag);
      for (const [key, value] of Object.entries(attrs)) out.setAttribute(key, value);
      if (text !== null) out.textContent = text;
      return out;
    }
    function scope() {
      return {
        revision, itemRef: values.itemRef || null, specRef: values.specRef || null,
        unit: values.unit || null, quantity: values.quantity === "3" ? 3 : values.quantity === "4" ? 4 : null,
        destinationRole: values.destinationRole || null, destinationId: values.destinationId || null,
        asOf: values.asOf || null,
      };
    }
    function drop(msg) {
      record = null;
      message = msg;
      paintResult();
    }
    function change(key, raw) {
      const next = selections[key].values.includes(raw) ? raw : "";
      if (values[key] === next) return;
      const prior = record;
      values[key] = next;
      revision++;
      if (prior) {
        // A different sample is an edit even when the other choices happen to match.
        if (key === "fixtureId" || prior.recheck(scope()).completeness === "stale") drop("changed");
      }
      submit.disabled = !values.fixtureId;
    }
    function selectionText(key, value) {
      return tr((key === "unit" && value === "item" ? "single-item" : value) || selections[key].empty);
    }
    function select(key) {
      const { label, values: allowed } = selections[key];
      const input = el("select", null, { "data-written-quote-field": key, autocomplete: "off" });
      if (key === "fixtureId") input.required = true;
      for (const entry of ["", ...allowed]) {
        const option = el("option", selectionText(key, entry), { value: entry });
        option.selected = entry === values[key];
        input.append(option);
      }
      controls[key] = input;
      const observe = () => { if (!closed && controls[key] === input) change(key, input.value); };
      input.addEventListener("input", observe);
      input.addEventListener("change", observe);
      const wrapper = el("label");
      wrapper.append(el("span", tr(label) + " "), input);
      const row = el("p");
      row.append(wrapper);
      return row;
    }
    function button(label, action, handler) {
      const control = el("button", tr(label), { type: "button", "data-written-quote-action": action });
      control.addEventListener("click", () => {
        if (!closed && node.contains(control)) handler();
      });
      return control;
    }
    function fee(key, status) {
      const safe = ["included", "quoted_zero", "quoted_nonzero"].includes(status) ? status : "unknown";
      return [el("dt", tr(key)), el("dd", tr(safe === "unknown" ? "feeUnknown" : safe),
        { "data-written-quote-fee": key, "data-fee-state": safe })];
    }
    function nextCheck(card) {
      const check = card.checks;
      const terms = [["item","nextItem"],["specification","nextSpec"],["unit","nextUnit"],["quantity","nextQuantity"]];
      const difference = terms.find(([key]) => check[key] === "mismatch") ||
        terms.find(([key]) => check[key] !== "match");
      if (difference) return difference;
      if (check.deliveryRole !== "match") return ["role", "nextRole"];
      if (check.deliveryLocality !== "match") return ["area", "nextArea"];
      if (check.dates !== "current_in_rehearsal") return ["date", "nextDate"];
      if (card.candidate.fees.transport === "unknown") return ["delivery-fee", "nextFee"];
      return null;
    }
    function paintResult(focus = false) {
      if (!result || closed) return;
      result.replaceChildren();
      result.hidden = !record;
      result.removeAttribute("data-written-quote-completeness");
      notice.textContent = message ? tr(message) : "";
      if (!record) return;
      const { card } = record;
      result.setAttribute("data-written-quote-completeness", record.completeness);
      const heading = el("h3", tr("result"), { tabindex: "-1", "data-written-quote-focus": "result" });
      const terms = el("dl");
      const role = card.checks.deliveryRole;
      const locality = card.checks.deliveryLocality;
      terms.append(el("dt", tr("roleLabel")), el("dd", tr(role === "match" ? "roleMatch" :
        role === "mismatch" ? "roleWrong" : "roleUnknown"), {
        "data-written-quote-role": role, "data-written-quote-area": locality,
      }), ...fee("tax", card.candidate.fees.tax), ...fee("transport", card.candidate.fees.transport));
      const next = nextCheck(card);
      const scenario = el("p", null, { "data-written-quote-requested": "" });
      const scenarioFields = [
        ["itemRef","item"],["specRef","specification"],["unit","unit"],["quantity","quantity"],
        ["destinationRole","deliveryRole"],["destinationId","deliveryLocality"],["asOf","dates"],
      ];
      scenario.append(doc.createTextNode(tr("chosenTerms") + ": "));
      for (const [i, [key, check]] of scenarioFields.entries()){
        if (i) scenario.append(doc.createTextNode(" · "));
        scenario.append(el("span", selectionText(key, values[key]), {
          "data-written-quote-check":check, "data-check-state":card.checks[check],
        }));
      }
      const dateText = { current_in_rehearsal:"dateFits", expired:"dateExpired", not_yet_valid:"dateEarly", unknown:"dateUnknown" };
      result.append(heading, el("p", tr("unchecked")), el("p", tr("sampleTerms")), scenario,
        el("p", tr(dateText[card.checks.dates]), {"data-written-quote-dates":card.checks.dates}), terms);
      if (next) {
        result.append(el("h4", tr("next")), el("p", tr(next[1]), { "data-written-quote-next": next[0] }));
      } else {
        result.append(el("p", tr("noNext")));
      }
      result.append(button("back", "back", () => {
        revision++;
        drop("returned");
        controls.fixtureId.focus();
      }));
      if (focus) heading.focus();
    }
    function review() {
      for (const key of Object.keys(selections)) change(key, controls[key].value);
      if (!values.fixtureId) return;
      const request = scope();
      let candidate;
      try {
        candidate = engine.review({ fictional: true, selected: true, fixtureId: values.fixtureId, scope: request });
      } catch {
        drop("unavailable");
        return;
      }
      if (candidate?.status !== "not_verified" || candidate.fictional !== true ||
          candidate.card?.fixtureId !== values.fixtureId || candidate.card.kind !== "fictional_written_quote_review" ||
          typeof candidate.recheck !== "function" || candidate.recheck(request) !== candidate) {
        drop("unavailable");
        return;
      }
      record = candidate;
      message = "";
      paintResult(true);
    }
    function clear() {
      if (!active || closed) return;
      revision++;
      values = defaults();
      expanded = false;
      record = null;
      message = "cleared";
      render();
      controls.fixtureId.focus();
    }
    function render() {
      if (closed) return;
      node.hidden = !active;
      node.replaceChildren();
      if (!active) return;
      controls = Object.create(null);
      const section = el("section", null, { class: "surface", lang: language, "data-written-quote-view": "" });
      const form = el("form", null, { "data-written-quote-form": "", autocomplete: "off" });
      const more = el("details");
      more.open = expanded;
      more.append(el("summary", tr("extra")), ...["destinationId","asOf","itemRef","specRef","unit","quantity"].map(select));
      more.addEventListener("toggle", () => { if (node.contains(more)) expanded = more.open; });
      submit = el("button", tr("review"), { type: "submit", "data-written-quote-action": "review" });
      submit.disabled = !values.fixtureId;
      form.append(select("fixtureId"), select("destinationRole"), more, el("p"));
      form.lastElementChild.append(submit);
      form.addEventListener("submit", event => {
        event.preventDefault();
        if (!closed && node.contains(form)) review();
      });
      notice = el("p", null, { role: "status", "data-written-quote-notice": "" });
      result = el("article", null, { "data-written-quote-result": "not_verified" });
      section.append(el("h2", tr("title"), {tabindex:"-1","data-written-quote-focus":"title"}),
        el("p", tr("boundary")), form, notice, result,
        el("p"));
      section.lastElementChild.append(button("clear", "clear", clear));
      node.replaceChildren(section);
      paintResult();
    }
    function destroy() {
      if (closed) return;
      closed = true;
      record = null;
      values = null;
      controls = null;
      result = null;
      notice = null;
      submit = null;
      node.replaceChildren();
      node.hidden = true;
      mounts.delete(node);
    }
    const api = F({
      clear, destroy,
      setLanguage(value) {
        if (closed) return;
        const focus = node.contains(doc.activeElement) ? doc.activeElement : null;
        const selected = focus?.getAttribute("data-written-quote-field");
        const action = focus?.getAttribute("data-written-quote-action");
        const heading = focus?.getAttribute("data-written-quote-focus");
        const summary = focus?.tagName === "SUMMARY";
        if (active) expanded = node.querySelector("details")?.open ?? false;
        language = locale(value);
        render();
        if (selected && Object.hasOwn(selections, selected)) controls?.[selected]?.focus();
        else if (heading === "result" && record) result.querySelector("h3").focus();
        else if (heading === "title") node.querySelector('[data-written-quote-focus="title"]')?.focus();
        else if (["review", "back", "clear"].includes(action)) node.querySelector('[data-written-quote-action="' + action + '"]')?.focus();
        else if (summary) node.querySelector("summary")?.focus();
      },
    });
    mounts.set(node, api);
    render();
    return api;
  }
  return F({ mount });
});
