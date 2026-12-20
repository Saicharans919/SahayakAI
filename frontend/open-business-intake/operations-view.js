/* Embeddable fictional operations view.
 * Classic scripts: load operations.js first, then operations-view.js.
 * OpenBusinessOperationsView.mount(element, {fictional:true, language:"te",
 *   context:{idea,question,buyer,sellingLocality,operatingLocality}})
 * returns {updateContext(patch),setLanguage(language),clear(),destroy()}.
 * Use only fictional labels. The host owns its own inputs and must clear them
 * separately. No authored strings, engine results or status records are returned.
 * A host-owned, optional finishAccessory element may sit below the Finish editor
 * while the rehearsal is active and accepted; it receives no plan data.
 */
(function install(root, create) {
  const api = create(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessOperationsView = api;
})(globalThis, function createView(root) {
  "use strict";
  const fields = ["idea", "sellingLocality", "operatingLocality", "buyer"];
  const inputs = [...fields, "question"];
  const stages = [
    { id: "request", dependsOn: ["idea", "buyer", "sellingLocality"] },
    { id: "prepare", dependsOn: ["idea", "operatingLocality"] },
    { id: "finish", dependsOn: [...fields] },
  ];
  const exceptionKinds = ["order", "delivery", "payment"];
  const mounts = new WeakMap();
  const locales = ["te", "hi", "en"];
  const copy = Object.freeze({
    title: ["పని ఎలా నడుస్తుందో చూద్దాం", "देखें काम कैसे चलेगा", "Rehearse how the business would work"],
    intro: ["ఈ సాధనలో ఎలాంటి ఆర్డర్, డెలివరీ లేదా చెల్లింపు జరగదు.", "इस अभ्यास में असली ऑर्डर, डिलीवरी या भुगतान नहीं होता।", "This is practice. It does not place an order, arrange a delivery, or record a payment."],
    privacy: ["కల్పిత పేర్లు కూడా అవసరం లేదు. ప్రాంతం లేదా కొనేవాళ్ల గుంపు మాత్రమే రాయండి. ఫోన్, చిరునామా, ఖాతా వివరాలు వద్దు.", "नाम की ज़रूरत नहीं है। सिर्फ़ इलाके या खरीदारों के समूह का उदाहरण लिखें। फ़ोन, पता या खाते की जानकारी न दें।", "Use fictional areas and buyer groups only. Don’t enter names, phone numbers, addresses, or account details."],
    begin: ["ఖాళీ సాధన మొదలు", "खाली अभ्यास शुरू करें", "Start a blank rehearsal"],
    confirmed: ["మీరు చెప్పినవి (ఇంకా చూసుకోలేదు)", "आपने जो बताया (अभी जाँचा नहीं)", "What you told us (not checked)"],
    contextNote: ["ఇవి మీ మాటలు. బయట ఎవరూ నిర్ధారించలేదు.", "ये आपकी बातें हैं। इनकी बाहर से पुष्टि नहीं हुई है।", "These are your own statements, not independently verified facts."],
    unknown: ["ఇంకా తెలియదు", "अभी पता नहीं", "Not known yet"],
    unknowns: ["ఇంకా తెలుసుకోవాల్సినవి", "अभी क्या पता करना है", "What’s still unknown"],
    noOtherUnknowns: ["ఇక్కడ అడిగిన విషయాలకు మీరు జవాబిచ్చారు. అసలు పరిస్థితి ఇంకా చూసుకోవాలి.", "आपने इस अभ्यास के सवालों के जवाब दिए हैं। असली स्थिति फिर भी परखनी है।", "You supplied the rehearsal inputs. The real situation still needs checking."],
    nextUnknown: ["ముందు ఇది ఒక్కటే తెలుసుకోండి:", "पहले बस यह पता करें:", "Clarify this first:"],
    idea: ["మీ వ్యాపార ఆలోచన", "आपके काम का आइडिया", "Your business idea"],
    buyer: ["కొనొచ్చని మీరు అనుకునే గుంపు", "कौन-सा समूह खरीद सकता है", "Likely buyer group"],
    sellingLocality: ["వాళ్లకు ఇచ్చే ప్రాంతం", "जहाँ खरीदार को देंगे", "Selling or handover locality"],
    operatingLocality: ["మీరు పని చేసే ప్రాంతం", "जहाँ आप काम करेंगे", "Operating locality"],
    question: ["మీరు అడిగిన ప్రశ్న", "आपका सवाल", "Your question"],
    editContext: ["సాధన వివరాలు మార్చండి", "अभ्यास की जानकारी बदलें", "Change rehearsal details"],
    saveContext: ["మార్పులు చూడండి", "बदलाव देखें", "Apply corrections"],
    steps: ["సాధనలో చేయాల్సిన దశలు", "अभ्यास के कदम", "Steps to rehearse"],
    nextReview: ["ముందుగా ఈ దశను మళ్లీ చూడండి:", "पहले यह कदम फिर देखें:", "Review this step first:"],
    goReview: ["ఈ దశకు వెళ్లండి", "इस कदम पर जाएँ", "Go to this step"],
    stepsHint: ["ఇవి ప్రయత్నించడానికి పెట్టిన దశలు. ఏదీ జరిగిందని కాదు. మీ పనికి సరిపడేలా మార్చండి.", "ये आज़माने के कदम हैं, हो चुके काम नहीं। इन्हें अपने काम के हिसाब से बदलें।", "These are proposed steps, not completed work. Edit them to fit your business."],
    proposal: ["ఉదాహరణ దశ", "उदाहरण का कदम", "Starter proposal"],
    authored: ["మీరు మార్చిన దశ", "आपका लिखा कदम", "Your draft step"],
    request: ["ఏం కావాలో అడగండి", "पूछें क्या चाहिए", "Clarify what is being requested"],
    requestHint: ["కొనేవాళ్లకు ఒక్కసారి ఏం కావాలి? ఏ పరిమాణం, ఎప్పటికి కావాలో అడిగే మాటను సాధన చేయండి.", "एक बार में उन्हें क्या चाहिए? कितनी मात्रा और कब तक चाहिए, यह पूछने का अभ्यास करें।", "Rehearse asking what one buyer needs, how much, and by when."],
    prepare: ["ఎలా సిద్ధం చేస్తారో రాసుకోండి", "कैसे तैयार करेंगे, लिखें", "Outline how to prepare or perform the work"],
    prepareHint: ["మీరు పని చేసే చోట ఒక చిన్న నమూనాకు కావాల్సిన సమయం, సామాను రాయండి. ఇప్పుడే ఏదీ కొనొద్దు.", "जहाँ आप काम करेंगे, वहाँ एक छोटे नमूने के लिए समय और साधन लिखें। अभी कुछ न खरीदें।", "List the time and materials a small trial would take at your operating location. Don’t buy anything for this rehearsal."],
    finish: ["పూర్తయిందని ఎలా తెలుసుకుంటారు?", "काम पूरा हुआ, कैसे पता चलेगा?", "Decide how to confirm completion"],
    finishHint: ["ఇవ్వడం లేదా పని పూర్తవడం అంటే ఏమిటో ముందే సాధన చేయండి. ఊహతో పూర్తయిందని పెట్టొద్దు.", "पहले अभ्यास करें कि सौंपना या काम पूरा होना किसे कहेंगे। अंदाज़े से पूरा न मानें।", "Rehearse what would count as handover or completion. Don’t mark either complete on a guess."],
    needs_context: ["ఇంకా వివరాలు కావాలి", "कुछ जानकारी बाकी है", "Needs context"],
    needs_review: ["మార్పు వల్ల ఈ దశను మళ్లీ చూడండి", "बदलाव के बाद यह कदम फिर देखें", "Review after the correction"],
    proposed: ["ప్రయత్నానికి సిద్ధం; ఇంకా జరగలేదు", "अभ्यास के लिए तैयार; अभी हुआ नहीं", "Ready to rehearse; not done"],
    reviewed: ["మీరు ఈ దశను మళ్లీ చూశారు", "आपने यह कदम फिर देख लिया", "Reviewed by you"],
    didReview: ["ఈ దశను చూశాను", "यह कदम देख लिया", "I reviewed this step"],
    depends: ["ఈ దశకు కావాల్సినవి", "यह कदम किस पर निर्भर है", "This step depends on"],
    editStage: ["ఈ దశ మార్చండి", "यह कदम बदलें", "Edit this step"],
    stageLabel: ["దశ పేరు", "कदम का नाम", "Step title"],
    stageNote: ["మీరు ప్రయత్నించేది (కావాలంటే)", "क्या आज़माएँगे (वैकल्पिक)", "What you would try (optional)"],
    saveStage: ["దశను మార్చండి", "कदम अपडेट करें", "Apply step edit"],
    restore: ["ఉదాహరణ దశకు తిరిగి", "उदाहरण वाले कदम पर लौटें", "Restore starter proposal"],
    exceptionTitle: ["అనుకున్నట్టు జరగకపోతే?", "अगर बात वैसी न हो तो?", "What if it doesn’t go as planned?"],
    exceptionType: ["సాధన కోసం ఒక పరిస్థితి", "अभ्यास के लिए एक स्थिति", "Choose a practice exception"],
    exceptionNote: ["కల్పిత పరిస్థితి (కావాలంటే)", "काल्पनिक स्थिति (वैकल्पिक)", "Fictional detail (optional)"],
    choose: ["ఒకటి ఎంచుకోండి", "एक चुनें", "Choose one"],
    order: ["అడిగింది స్పష్టంగా లేదు", "माँग साफ़ नहीं है", "The request is unclear"],
    delivery: ["ఇచ్చామా లేదా అనేది స్పష్టంగా లేదు", "सामान सौंपा गया या नहीं, साफ़ नहीं है", "Handover is uncertain"],
    payment: ["డబ్బు అందిందో లేదో తెలియదు", "पैसे मिले या नहीं, पता नहीं", "Payment is unconfirmed"],
    ask_which_request_detail_is_missing: ["ఏ వస్తువు లేదా పని, ఎంత, ఎప్పటికి కావాలో ఒక్క సందేహం అడగండి. దాన్ని ఆర్డర్‌గా లెక్కించొద్దు.", "एक बात पूछें: क्या चाहिए, कितना, या कब तक। इसे ऑर्डर न मानें।", "Ask one missing detail: what they need, how much, or by when. Don’t count it as an order."],
    do_not_mark_handover_complete_when_unclear: ["ఇచ్చినట్టు గుర్తు పెట్టొద్దు. సాధనలో ఎవరు తీసుకుంటారు, ఎక్కడ, ఎప్పుడో మళ్లీ అడగండి.", "इसे सौंपा हुआ न मानें। अभ्यास में पूछें कौन, कहाँ और कब लेगा।", "Leave handover unconfirmed. In the rehearsal, ask who would collect it, where, and when."],
    do_not_mark_payment_received_when_unconfirmed: ["అందిందని పెట్టొద్దు. ఈ సాధనలో “ఇంకా నిర్ధారణ లేదు” అని ఉంచండి. ఎలాంటి డబ్బు కదలదు.", "पैसे मिले हुए न मानें। अभ्यास में “अभी पुष्टि नहीं” रहने दें। कोई पैसा नहीं जाता।", "Leave payment as unconfirmed. This rehearsal cannot receive, send, or record money."],
    play: ["పరిస్థితి సాధన చూడండి", "स्थिति का अभ्यास देखें", "Preview this exception"],
    rehearse_only: ["ఇది సాధన మాత్రమే", "यह सिर्फ़ अभ्यास है", "Rehearsal only"],
    evidence: ["నిజంగా చూసుకోవాల్సినవి", "असल में क्या जाँचना है", "What to verify in the real world"],
    actual_buyer_requirements_unverified: ["కొనేవాళ్లకు ఏం కావాలో ఇంకా నిర్ధారణలేదు.", "खरीदारों की ज़रूरत की पुष्टि नहीं हुई है।", "Actual buyer requirements are not verified."],
    actual_service_or_handover_conditions_unverified: ["పని చేసే, ఇచ్చే చోట్ల పరిస్థితులు ఇంకా చూసుకోలేదు.", "काम करने और सौंपने की जगह की शर्तें नहीं जाँची गई हैं।", "Operating and handover conditions are not verified."],
    capacity_and_safety_not_verified: ["మీకు సరిపడే సమయం, సామర్థ్యం, భద్రత ఇంకా చూసుకోవాలి.", "समय, क्षमता और सुरक्षा की जाँच बाकी है।", "Time, capacity, and safety still need checking."],
    personal_detail_not_used: ["వ్యక్తిగత వివరాలు తీసుకోలేదు. కల్పిత ప్రాంతం లేదా గుంపు పేరు మాత్రమే వాడండి.", "निजी जानकारी इस्तेमाल नहीं हुई। काल्पनिक इलाका या समूह ही लिखें।", "Personal details were not used. Try a fictional area or group label."],
    invalid_short_text_or_stage: ["చిన్నగా రాయండి. దశకు పేరు కావాలి.", "थोड़ा संक्षेप में लिखें। कदम का नाम दें।", "Keep the wording short and give the step a title."],
    invalid: ["ఈ వివరాలతో సాధన తెరుచుకోలేదు.", "इस जानकारी से अभ्यास नहीं खुला।", "The rehearsal could not use those inputs."],
    unavailable: ["సాధన ఫైల్ తెరుచుకోలేదు.", "अभ्यास की फ़ाइल नहीं खुली।", "The rehearsal engine did not load."],
    stop: ["ఆపి, ఈ సాధన ఖాళీ చేయండి", "रोकें और अभ्यास साफ़ करें", "Stop and clear this rehearsal"],
    stopped: ["సాధన వివరాలు తీసేశాం. ఏదీ దాచలేదు.", "अभ्यास की जानकारी साफ़ हुई। कुछ सहेजा नहीं गया।", "Rehearsal cleared. Nothing was saved."],
  });
  const langOf = value => {
    const key = typeof value === "string" ? value.toLowerCase().split("-")[0] : "";
    return locales.includes(key) ? key : "te";
  };
  const owns = (v, key) => v != null && Object.hasOwn(v, key);
  const textContext = (value) => Object.fromEntries(inputs.flatMap(k => {
    if (!owns(value, k)) return [];
    return [[k, typeof value[k] === "string" ? value[k] : null]];
  }));
  const emptyStages = () => Object.fromEntries(stages.map(s => [s.id, { label: s.id, notes: null, authored: false }]));

  function mount(container, options = {}) {
    if (!container || container.nodeType !== 1 || !container.ownerDocument) throw new TypeError("Mount needs a DOM element");
    mounts.get(container)?.destroy();
    const doc = container.ownerDocument, win = doc.defaultView;
    const accessory = options.finishAccessory;
    const finishAccessory = accessory?.nodeType === 1 && accessory.ownerDocument === doc
      && !accessory.contains(container) ? accessory : null;
    const engine = options.engine ?? root.OpenBusinessOperations ??
      (typeof module === "object" && module.exports ? require("./operations.js") : null);
    let language = langOf(options.language), active = false, closed = false, stopped = false;
    let context = {}, drafts = emptyStages(), exception = null, last = null, problem = "";
    const reviewed = new Set();
    const T = key => copy[key]?.[locales.indexOf(language)] ?? "";
    const el = (tag, str, attrs = {}) => {
      const node = doc.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
      if (str != null) node.textContent = str;
      return node;
    };
    const pa = (key, cls) => el("p", T(key), cls ? { class: cls } : {});
    const keyboardHeading = (tag, key, role) => el(tag, T(key), { tabindex: "-1", "data-op-focus": role });
    function button(key, cb, cls, mark) {
      const b = el("button", T(key), { type: "button", ...(cls ? {class:cls} : {}), ...(mark ? {"data-op-action":mark} : {}) });
      b.addEventListener("click", cb);
      return b;
    }
    const form = (act, cb) => {
      const f = el("form", null, { "data-op-form": act, novalidate: "" });
      f.addEventListener("submit", e => { e.preventDefault(); cb(); });
      return f;
    };
    const submit = (key) => el("button", T(key), { type:"submit", class:"primary" });
    const actionRow = (...items) => {
      const a = el("div", null, {class:"actions"});
      a.append(...items);
      return a;
    };
    function field(key, attr, name, value, max, multiline = false) {
      const label = el("label", null, {class:"field"});
      const control = el(multiline ? "textarea" : "input", null, {
        ...(multiline ? {rows:"2"} : {type:"text"}), autocomplete:"off", maxlength:String(max), [attr]:name,
      });
      control.value = value ?? "";
      label.append(el("span", T(key)), control);
      return [label, control];
    }

    function safePlan(next, edits, example) {
      return engine.plan({ fictional:true, ...next, previous:last,
        stages:stages.map(({id,dependsOn}) => ({id, dependsOn, label:edits[id].label, notes:edits[id].notes})),
        exception:example,
      });
    }
    function update(next, edits = drafts, example = exception) {
      if (!engine || typeof engine.plan !== "function") {
        problem = "unavailable";
        return false;
      }
      let out;
      try { out = safePlan(next, edits, example); }
      catch { problem = "invalid"; return false; }
      if (!out?.facts) {
        problem = Object.hasOwn(copy, out?.reason) ? out.reason : "invalid";
        return false;
      }
      context = {...textContext(out.facts), question:out.question};
      drafts = Object.fromEntries(out.proposals.map(p =>
        [p.id, {label:p.label, notes:p.notes, authored:edits[p.id].authored}]));
      exception = out.exception ? {kind:out.exception.kind, detail:out.exception.detail} : null;
      for (const stage of out.proposals) {
        if (stage.changedInputs.length) reviewed.delete(stage.id);
      }
      last = out;
      problem = "";
      return true;
    }
    function start(initial = {}) {
      if (closed) return;
      active = true; stopped = false;
      update(textContext(initial));
      render(problem ? "error" : "title");
    }
    function wipe() {
      if (last) {
        try { engine.plan({fictional:true, stop:true, previous:last}); } catch { /* Still clear the local state. */ }
      }
      last = null; context = {}; drafts = emptyStages(); exception = null; problem = ""; reviewed.clear();
      active = false; stopped = true;
    }
    function clear() {
      if (closed) return;
      wipe();
      render("title");
    }
    function renderContext(section) {
      section.append(el("h3", T("confirmed")), pa("contextNote", "subtext"));
      const out = el("dl", null, {"data-op-context":""});
      for (const k of inputs) {
        const term = el("dt", T(k)), value = context[k];
        const desc = el("dd", value ?? T("unknown"), {
          "data-op-value": k, "data-op-source": value == null ? "unknown" : "authored", class:"readback",
        });
        out.append(term, desc);
      }
      section.append(out);
      const unk = last?.unknowns ?? fields;
      const info = el("div", null, {class:"callout", "data-op-unknowns":""});
      info.append(el("h3", T("unknowns")));
      if (unk.length) {
        const ul = el("ul");
        for (const k of unk) ul.append(el("li", T(k), {"data-op-unknown":k}));
        info.append(ul, el("p", T("nextUnknown") + " " + T(last?.clarification || unk[0])));
      } else info.append(pa("noOtherUnknowns"));
      section.append(info);
      const edit = el("details", null, {class:"minor", "data-op-edit":"context"});
      edit.append(el("summary", T("editContext")));
      const controls = {};
      const f = form("context", () => {
        const next = Object.fromEntries(inputs.map(k => [k, controls[k].value]));
        update(next);
        render(problem ? "error" : nextAffected() ? "review-next" : "title");
      });
      const grid = el("div", null, {class:"details-grid"});
      for (const k of inputs) {
        const [label, control] = field(k, "data-op-field", k, context[k], k === "idea" || k === "question" ? 450 : 180,
          k === "idea" || k === "question");
        grid.append(label);
        controls[k] = control;
      }
      f.append(grid, actionRow(submit("saveContext")));
      edit.append(f);
      section.append(edit);
    }
    const nextAffected = () => last?.proposals.find(p => p.status === "needs_review" && !reviewed.has(p.id));
    function renderNextReview(section) {
      const p = nextAffected();
      if (!p) return;
      const hint = el("div", null, {class:"callout", "data-op-next-review":p.id});
      hint.append(el("p", T("nextReview") + " " + (drafts[p.id].authored ? p.label : T(p.id)), {
        tabindex:"-1", "data-op-focus":"review-next",
      }), actionRow(button("goReview", () => {
        const h = [...container.querySelectorAll("[data-op-focus]")].find(n => n.getAttribute("data-op-focus") === "stage-"+p.id);
        h?.focus();
      }, "", "go-review")));
      section.append(hint);
    }
    function stageCard(p) {
      const draft = drafts[p.id];
      const acknowledged = reviewed.has(p.id);
      const flag = p.status === "needs_review" && !acknowledged ? "needs_review" : p.unknownInputs.length ? "needs_context" : "proposed";
      const owner = draft.authored ? "authored" : "proposal";
      const card = el("article", null, {class:"surface", "data-op-stage":p.id, "data-op-status":flag, "data-op-step-source":owner});
      card.append(el("p", T(owner), {class:"meta"}), el("h3", draft.authored ? p.label : T(p.id), {
        tabindex:"-1", "data-op-focus":"stage-"+p.id,
      }));
      if (!draft.authored) card.append(pa(p.id + "Hint"));
      else if (p.notes) card.append(el("p", p.notes));
      card.append(el("p", T(flag), {class:flag === "needs_review" ? "callout" : "subtext"}));
      if (acknowledged && p.status === "needs_review") card.append(pa("reviewed", "subtext"));
      if (p.unknownInputs.length) card.append(el("p", T("depends") + ": " + p.unknownInputs.map(T).join(" · "), {class:"subtext"}));
      if (flag === "needs_review") {
        card.append(actionRow(button("didReview", () => { reviewed.add(p.id); render("stage-"+p.id); }, "", "review-"+p.id)));
      }

      const editor = el("details", null, {class:"minor", "data-op-edit":p.id});
      editor.append(el("summary", T("editStage")));
      const [label, title] = field("stageLabel", "data-op-title", p.id, draft.authored ? p.label : T(p.id), 150);
      const [note, noteInput] = field("stageNote", "data-op-note", p.id, p.notes, 280, true);
      const f = form("stage-"+p.id, () => {
        const newDraft = {...drafts, [p.id]:{label:title.value, notes:noteInput.value, authored:true}};
        update(context, newDraft);
        render(problem ? "error" : "stage-"+p.id);
      });
      f.append(label, note, actionRow(submit("saveStage")));
      if (draft.authored) f.append(actionRow(button("restore", () => {
        update(context, {...drafts, [p.id]:{label:p.id, notes:null, authored:false}});
        render(problem ? "error" : "stage-"+p.id);
      }, "", "restore-"+p.id)));
      editor.append(f);
      card.append(editor);
      if (p.id === "finish" && !problem && finishAccessory) card.append(finishAccessory);
      return card;
    }
    function renderException(section) {
      const p = el("section", null, {class:"surface", "data-op-exceptions":""});
      p.append(keyboardHeading("h3", "exceptionTitle", "exception"));
      const choose = el("label", null, {class:"field"});
      const select = el("select", null, {"data-op-exception-choice":""});
      const choices = ["", ...exceptionKinds];
      for (const k of choices) {
        const option = el("option", T(k || "choose"), {value:k});
        option.selected = k === (exception?.kind || "");
        select.append(option);
      }
      choose.append(el("span", T("exceptionType")), select);
      const [label, detail] = field("exceptionNote", "data-op-exception-detail", "", exception?.detail, 280, true);
      const f = form("exception", () => {
        if (exceptionKinds.includes(select.value)) update(context, drafts, {kind:select.value, detail:detail.value});
        else update(context, drafts, null);
        render(problem ? "error" : "exception-result");
      });
      f.append(choose, label, actionRow(submit("play")));
      p.append(f);
      const current = last?.exception;
      if (current) {
        const preview = el("div", null, {class:"callout", "data-op-exception":current.kind, "data-op-exception-status":current.status});
        preview.append(keyboardHeading("h3", current.kind, "exception-result"), pa(current.status, "subtext"),
          pa(current.prompt));
        if (current.detail) preview.append(el("p", current.detail, {"data-op-exception-readback":""}));
        if (current.unknownInputs.length) preview.append(el("p", T("depends") + ": " + current.unknownInputs.map(T).join(" · ")));
        p.append(preview);
      }
      section.append(p);
    }
    function render(focus) {
      const section = el("section", null, {class:"surface",lang:language,"data-operations-view":active?"active":stopped?"cleared":"closed"});
      section.append(keyboardHeading("h2", "title", "title"), pa("intro", "subtext"), pa("privacy", "subtext"));
      if (problem) section.append(el("p", T(problem), {
        class:"error", role:"alert", tabindex:"-1", "data-op-focus":"error",
      }));
      if (active) {
        renderContext(section);
        section.append(el("h3", T("steps")), pa("stepsHint", "subtext"));
        renderNextReview(section);
        for (const p of last?.proposals ?? []) section.append(stageCard(p));
        renderException(section);
        if (last?.evidenceNeeded.length) {
          const ul = el("ul", null, {"data-op-evidence":""});
          for (const k of last.evidenceNeeded) ul.append(el("li", T(k)));
          section.append(el("h3", T("evidence")), ul);
        }
        section.append(actionRow(button("stop", clear, "", "stop")));
      } else {
        if (stopped) section.append(el("p", T("stopped"), {class:"callout", role:"status"}));
        section.append(actionRow(button("begin", () => start(), "primary", "start")));
      }
      container.replaceChildren(section);
      if (focus) {
        const target = [...section.querySelectorAll("[data-op-focus]")].find(n => n.getAttribute("data-op-focus") === focus);
        (target ?? section.querySelector("h2"))?.focus();
      }
    }
    function revive(e) { if (e.persisted) clear(); }
    function destroy() {
      if (closed) return;
      closed = true;
      wipe();
      win?.removeEventListener("pageshow", revive);
      container.replaceChildren();
      mounts.delete(container);
    }
    const api = Object.freeze({
      updateContext(patch) {
        if (!active || closed) return false;
        const ok = update({...context, ...textContext(patch)});
        render(ok ? null : "error");
        return ok;
      },
      setLanguage(value) {
        if (closed) return;
        language = langOf(value);
        render();
      },
      clear,
      destroy,
    });
    mounts.set(container, api);
    win?.addEventListener("pageshow", revive);
    if (options.fictional === true) start(options.context);
    else render();
    return api;
  }
  return Object.freeze({mount});
});
