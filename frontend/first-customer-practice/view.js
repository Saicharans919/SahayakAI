/* Optional, memory-only adult rehearsal. Load test-plan.js before view.js in
 * a classic-script host. Always unmount on adult exit/lock. The host must not
 * supply personal data. Raw idea, buyer, place, and planner prose are never
 * rendered, returned from the view, or copied to an external surface. */
(function install(root, create) {
  const api = create(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FirstCustomerPracticeView = api;
})(globalThis, function createView(root) {
  "use strict";

  // Offline copy for this isolated surface; does not change the active PWA's bundles.
  const copy = Object.freeze({
    title: ["First customer practice", "మొదటి కొనుగోలుదారుతో మాట ఎలా మొదలుపెట్టాలి?", "पहले ग्राहक से बात करने का अभ्यास"],
    notice: ["Fictional practice only. This is not proof of demand or a sale.", "ఇది ఊహా ఉదాహరణ మాత్రమే. నిజంగా ఎవరైనా కొంటారని దీని వల్ల తెలియదు. అమ్మకం జరగలేదు.", "यह सिर्फ़ काल्पनिक अभ्यास है। इससे माँग साबित नहीं होती और कोई बिक्री नहीं हुई।"],
    start: ["Think about what they did last time. Keep the same offer and change just one thing.", "గతసారి వాళ్లు ఏం చేశారో గుర్తు చేసుకోండి. మీరు ఇచ్చేది అలాగే ఉంచి ఒక్క విషయం మార్చండి.", "सोचिए, पिछली बार उन्होंने क्या किया था। पेशकश वही रखें, बस एक चीज़ बदलें।"],
    handover: ["Handover place", "ఎక్కడ అందిస్తారు?", "कहाँ देंगे?"],
    time: ["Time", "సమయం", "समय"],
    quantity: ["Quantity", "ఎంత ఇస్తారు?", "कितनी मात्रा?"],
    channel: ["How they get it", "వాళ్లు ఎలా తీసుకుంటారు?", "उन्हें कैसे मिलेगा?"],
    price: ["Sample price only", "ఉదాహరణ ధర మాత్రమే", "सिर्फ़ उदाहरण का दाम"],
    comparison: ["Which option works in this example?", "ఈ ఉదాహరణలో ఏది కుదురుతుంది?", "इस उदाहरण में कौन-सा तरीका ठीक है?"],
    a: ["Option A", "మొదటి పద్ధతి", "पहला तरीका"],
    b: ["Option B", "రెండో పద్ధతి", "दूसरा तरीका"],
    usual: ["Keep the usual way", "ఎప్పటిలాగే చేసుకోవడం", "हमेशा वाला तरीका रखें"],
    neither: ["Neither works", "రెండూ కుదరవు", "दोनों ठीक नहीं हैं"],
    unsure: ["Not sure", "ఇంకా తెలియదు", "अभी पता नहीं"],
    example: ["Try a fictional example", "ఒక ఊహా ఉదాహరణ చూడండి", "एक काल्पनिक उदाहरण आज़माएँ"],
    sample: ["Example: one item, same pickup place, and two pickup times. The mock buyer can come only after 6 pm.", "ఉదాహరణ: ఒక వస్తువు, తీసుకునే చోటు ఒకటే, సమయాలు రెండు. ఈ ఊహా కొనుగోలుదారు సాయంత్రం ఆరు తర్వాతే రాగలరు.", "उदाहरण: सामान एक, लेने की जगह एक और दो अलग समय। काल्पनिक ग्राहक शाम छह बजे के बाद ही आ सकता है।"],
    exception: ["What could go wrong?", "ఏ ఇబ్బంది రావచ్చు?", "क्या दिक्कत हो सकती है?"],
    missed_handover: ["They miss the pickup", "వాళ్లు సమయానికి రాలేదు", "वे समय पर लेने नहीं आए"],
    unavailable_item: ["The item is unavailable", "వస్తువు దొరకలేదు", "सामान नहीं मिला"],
    out_of_scope: ["They ask for a different job", "వాళ్లు వేరే పని అడిగారు", "उन्होंने दूसरा काम माँगा"],
    cannot_finish: ["I can't finish in time", "నేను సమయానికి పూర్తి చేయలేను", "समय पर पूरा नहीं हो पाएगा"],
    refusal: ["They say no", "వాళ్లు వద్దన్నారు", "उन्होंने मना कर दिया"],
    other: ["Another problem", "ఇంకో ఇబ్బంది", "कोई और दिक्कत"],
    fallback: ["What can you do without spending?", "డబ్బు ఖర్చు చేయకుండా ఏం చేయొచ్చు?", "बिना खर्च किए क्या कर सकते हैं?"],
    stop_unavailable: ["Stop the rehearsal", "ఈ ప్రయత్నం ఆపండి", "अभ्यास रोक दें"],
    recheck_on_paper: ["Check the plan on paper", "కాగితం మీద లెక్క లేదా పద్ధతి చూసుకోండి", "कागज़ पर योजना फिर से देखें"],
    time_dry_run: ["Time an imaginary run", "ఊహా ప్రయత్నానికి ఎంత సమయం పడుతుందో చూడండి", "काल्पनिक कोशिश में कितना समय लगेगा, देखें"],
    roleplay: ["Practise what you would say", "ఏం చెబుతారో అభ్యాసం చేయండి", "क्या कहेंगे, उसका अभ्यास करें"],
    sketch: ["Draw the steps", "చేయాల్సిన పనులు గీసి చూడండి", "कदमों का खाका बनाएँ"],
    compareAgain: ["Compare again", "మళ్లీ పోల్చండి", "फिर से तुलना करें"],
    stop: ["Stop and clear", "ఆపి, ఈ వివరాలు తీసేయండి", "रोकें और यह अभ्यास मिटाएँ"],
    stopped: ["Practice cleared. Nothing was saved.", "అభ్యాసం ముగిసింది. ఏ వివరాలూ దాచలేదు.", "अभ्यास मिटा दिया। कुछ भी सहेजा नहीं गया।"],
    practise: ["This example fits. Try a dry run only.", "ఈ ఉదాహరణ కుదిరింది. నిజంగా చేయకుండా ఒకసారి అభ్యాసం చేయండి.", "यह उदाहरण ठीक बैठता है। अभी सिर्फ़ अभ्यास करें।"],
    revise: ["Change one thing and compare again.", "ఒక్క విషయం మార్చి మళ్లీ పోల్చండి.", "एक चीज़ बदलें और फिर तुलना करें।"],
    pause: ["Pause here. There's nothing to buy or arrange.", "ఇక్కడే ఆపొచ్చు. ఏదీ కొనాల్సిన పని లేదు, ఏర్పాటు చేయాల్సిన అవసరం లేదు.", "यहीं रुक सकते हैं। कुछ खरीदना या तय करना नहीं है।"],
    unknown: ["We don't know enough yet.", "ఇంకా కావాల్సిన వివరాలు తెలియలేదు.", "अभी पूरी जानकारी नहीं है।"],
    missing: ["Check one missing detail, or try a fictional example.", "తెలియని ఒక్క విషయం తెలుసుకోండి, లేదా ఒక ఊహా ఉదాహరణ చూడండి.", "एक छूटी बात साफ़ करें, या काल्पनिक उदाहरण आज़माएँ।"],
    noDetail: ["Use an anonymous example. Do not enter anyone's details.", "ఎవరి వివరాలూ ఇవ్వకండి. పేరు లేని ఉదాహరణ వాడండి.", "किसी की निजी जानकारी न दें। बिना नाम वाला उदाहरण लें।"],
    noAction: ["You can only rehearse here. Nothing is sent or booked.", "ఇక్కడ అభ్యాసం మాత్రమే చేయొచ్చు. ఏదీ పంపం, ఏదీ బుక్ చేయం.", "यहाँ सिर्फ़ अभ्यास कर सकते हैं। कुछ भेजा या बुक नहीं होता।"],
    lead: ["Earlier", "ముందు", "पहले"],
    later: ["Later", "తర్వాత", "बाद में"],
    smaller: ["Smaller amount", "తక్కువ పరిమాణం", "कम मात्रा"],
    larger: ["Larger amount", "ఎక్కువ పరిమాణం", "ज़्यादा मात्रा"],
    pointOne: ["First sample point", "ఉదాహరణలో మొదటి చోటు", "उदाहरण की पहली जगह"],
    pointTwo: ["Second sample point", "ఉదాహరణలో రెండో చోటు", "उदाहरण की दूसरी जगह"],
    pickup: ["Buyer picks it up", "కొనేవాళ్లే వచ్చి తీసుకుంటారు", "ग्राहक खुद लेने आएँ"],
    counter: ["Collect at the counter", "కౌంటర్ దగ్గర తీసుకుంటారు", "काउंटर से लें"],
    delivery: ["Pretend delivery", "ఊహా డెలివరీ", "काल्पनिक डिलीवरी"],
    buyer: ["Who might need it?", "ఇది ఎవరికి అవసరం కావచ్చు?", "इसकी ज़रूरत किसे हो सकती है?"],
    buyerNeed: ["What did they need last time?", "గతసారి వాళ్లకు ఏం అవసరం పడింది?", "पिछली बार उन्हें क्या चाहिए था?"],
    sellingLocality: ["Where would you serve them?", "మీరు వాళ్లకు ఎక్కడ అందిస్తారు?", "आप उन्हें किस इलाके में सेवा देंगे?"],
    usualWay: ["What do they normally do?", "మామూలుగా వాళ్లు ఏం చేస్తారు?", "वे आम तौर पर क्या करते हैं?"],
    offerUnit: ["What's one small offer you can compare?", "పోల్చడానికి మీరు ఇవ్వగల చిన్న పని లేదా వస్తువు ఏది?", "तुलना के लिए आप एक छोटी चीज़ या सेवा क्या दे सकते हैं?"],
    capacity: ["What time or tools can you actually use?", "మీకు నిజంగా ఎంత సమయం ఉంది? ఏ పనిముట్లు ఉన్నాయి?", "आपके पास सच में कितना समय है, और कौन-से औज़ार हैं?"],
  });

  const status = ["practise", "revise", "pause", "unknown"];
  const mountedContainers = new WeakMap();
  const variables = ["time", "handover", "quantity", "channel", "price"];
  const exceptionKeys = ["missed_handover", "unavailable_item", "out_of_scope", "cannot_finish", "refusal", "other"];
  const fallbackKeys = ["stop_unavailable", "recheck_on_paper", "time_dry_run", "roleplay", "sketch"];
  const inputFacts = [
    "idea", "question", "sellingLocality", "buyer", "buyerNeed", "usualWay",
    "offerUnit", "channel", "capacity",
  ];
  const clarifications = ["buyer", "buyerNeed", "sellingLocality", "usualWay", "offerUnit", "capacity"];
  // Safe optional labels, supplied by a host that knows the fictional option.
  // An unrecognized term is never guessed or echoed.
  const labelsByAxis = Object.freeze({
    time: ["lead", "later"], handover: ["pointOne", "pointTwo"],
    quantity: ["smaller", "larger"], channel: ["pickup", "counter", "delivery"], price: [],
  });
  const present = (set, value) => set.includes(value);
  const owns = (value, key) => value != null && Object.prototype.hasOwnProperty.call(value, key);
  const own = (value, key) => owns(value, key) ? value[key] : undefined;
  const language = (value) => {
    const key = typeof value === "string" ? value.toLowerCase().split("-")[0] : "";
    return present(["te", "hi", "en"], key) ? key : "en";
  };
  const translate = (locale, key) => copy[key][["en", "te", "hi"].indexOf(locale)];
  const textFieldsOnly = (value, keys) => Object.fromEntries(keys.flatMap((key) => {
    const item = own(value, key);
    return typeof item === "string" ? [[key, item]] : [];
  }));

  // Copy only the recognised fields into transient memory. Route metadata,
  // identity and credentials are not part of this interface.
  function brief(input) {
    if (own(input, "fictional") !== true) return { fictional: false };
    const options = own(input, "options");
    const fit = own(input, "fit");
    return {
      fictional: true,
      ...textFieldsOnly(input, [...inputFacts, "variable", "safety"]),
      repairable: own(input, "repairable") === true,
      options: options ? {
        a: textFieldsOnly(own(options, "a"), variables), b: textFieldsOnly(own(options, "b"), variables),
      } : undefined,
      fit: fit ? {
        a: textFieldsOnly(own(fit, "a"), ["buyer", "capacity"]),
        b: textFieldsOnly(own(fit, "b"), ["buyer", "capacity"]),
      } : undefined,
    };
  }

  function defaultPlanner() {
    return own(own(root, "FirstCustomerPractice"), "plan");
  }

  function safeNumeric(axis, raw) {
    if (typeof raw !== "string") return "";
    if (axis === "time" && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(raw)) return raw;
    if (axis === "quantity" && /^(?:[1-9]\d{0,2})$/u.test(raw)) return raw;
    return "";
  }

  // Project only our own text and closed enums. Never trust planner-supplied
  // DOM, text, price, named recipients, dates, status "approved" or evidence.
  function project(result, { lang, labels } = {}) {
    const locale = language(lang);
    const t = (key) => translate(locale, key);
    const safe = own(result, "fictional") === true && own(result, "evidence") === "none"
      && present(status, own(result, "status"));
    const reason = safe ? own(result, "reason") : "";
    const cleared = safe && reason === "cleared";
    const outcome = safe ? result.status : "unknown";
    const decision = outcome === "practise" && reason !== "fictional_example_fits" ? "unknown" : outcome;
    const comparison = safe ? own(result, "comparison") : null;
    const variable = own(comparison, "variable");
    const hasComparison = !cleared && present(variables, variable);
    const localizedOption = (key) => {
      const label = own(labels, key);
      const safeNumber = safeNumeric(variable, own(comparison, key));
      const detail = present(labelsByAxis[variable], label) ? t(label) : safeNumber;
      return Object.freeze({ key, text: detail ? t(key) + ": " + detail : t(key) });
    };
    let guidance = "";
    if (reason === "personal_detail_not_used") guidance = t("noDetail");
    else if (reason === "practice_only" || reason === "prohibited_action") guidance = t("noAction");
    else if (decision === "unknown" && reason !== "no_mock_response") {
      const key = own(result, "clarification");
      guidance = present(clarifications, key) ? t(key) : t("missing");
    }
    return Object.freeze({
      locale, decision, cleared, hasComparison,
      reason: !safe || cleared ? "" : [
        "fictional_example_fits", "safe_exception_answer_missing", "no_mock_response",
        "keep_usual_or_neither", "practice_only", "prohibited_action",
      ].includes(reason) ? reason : "",
      title: t("title"), notice: t("notice"),
      resultText: t(cleared ? "stopped" : decision), guidance,
      axis: hasComparison ? t(variable) : "",
      options: Object.freeze(hasComparison ? [localizedOption("a"), localizedOption("b")] : []),
    });
  }

  function example() {
    // Internal planner tokens are not displayed. User-facing copy is localized.
    return {
      fictional: true, idea: "One item for pickup", sellingLocality: "A pretend area",
      buyer: "A fictional buyer", buyerNeed: "After the workday", usualWay: "Keep their usual way",
      offerUnit: "One item", channel: "Pickup", capacity: "Can cover either time for the practice",
      variable: "time", options: { a: { time: "17:00" }, b: { time: "18:30" } },
      fit: { a: { buyer: "mismatch", capacity: "fits" }, b: { buyer: "fits", capacity: "fits" } },
      repairable: true,
    };
  }

  function mount(container, { input, lang, labels, planner = defaultPlanner() } = {}) {
    if (!container || !container.ownerDocument || container.nodeType !== 1
      || typeof container.replaceChildren !== "function") throw new TypeError("An element is required.");
    const document = container.ownerDocument;
    const old = mountedContainers.get(container);
    if (old) old();
    let base = brief(input);
    let locale = language(lang);
    let display = textFieldsOnly(labels, ["a", "b"]);
    input = labels = undefined;
    let choice, exception, fallback;
    let sample = false;
    let stopped = false;
    let disposed = false;
    let current;
    let revision = 0;
    const resetChoice = () => { choice = exception = fallback = undefined; };
    const clearBase = () => { base = null; display = {}; sample = false; resetChoice(); };
    const t = (key) => translate(locale, key);

    function draw(focus = false) {
      if (disposed) return;
      const activeRevision = ++revision;
      let result;
      try {
        if (!stopped && typeof planner === "function") {
          result = planner({ ...brief(base), choice, exception, fallback });
        }
      } catch {
        // An unavailable local planner is not evidence of buyer fit.
      }
      if (stopped) result = { fictional: true, evidence: "none", status: "pause", reason: "cleared" };
      current = project(result, { lang: locale, labels: display });
      const panel = document.createElement("section");
      panel.lang = locale;
      panel.dataset.firstCustomerPractice = "";
      panel.style.overflowWrap = "anywhere";
      const add = (tag, text, parent = panel) => {
        const el = document.createElement(tag);
        if (text != null) el.textContent = text;
        parent.appendChild(el);
        return el;
      };
      const title = add("h2", current.title);
      add("p", current.notice);
      let heading = title;
      const button = (text, key, action, parent = panel) => {
        const el = add("button", text, parent);
        el.type = "button";
        el.dataset.practiceAction = key;
        el.style.minHeight = "48px";
        el.style.minWidth = "48px";
        el.style.maxWidth = "100%";
        el.style.margin = "0.2rem";
        el.style.whiteSpace = "normal";
        el.addEventListener("click", () => {
          if (!disposed && revision === activeRevision && container.contains(el)) action();
        });
        return el;
      };
      const promptGroup = (key) => {
        const prompt = t(key);
        heading = add("h3", prompt);
        const group = add("fieldset");
        group.setAttribute("aria-label", prompt);
        group.style.minInlineSize = "0";
        return group;
      };
      if (stopped) {
        heading = add("h3", current.resultText);
      } else if (!choice && current.hasComparison) {
        if (sample) add("p", t("sample"));
        add("p", t("start"));
        add("p", current.axis);
        const choices = promptGroup("comparison");
        const choose = (value) => () => { resetChoice(); choice = value; draw(true); };
        for (const option of current.options) button(option.text, option.key, choose(option.key), choices);
        button(t("usual"), "usual", choose("usual"), choices);
        button(t("neither"), "neither", choose("neither"), choices);
        button(t("unsure"), "not_sure", choose("not_sure"), choices);
      } else {
        if (current.reason === "safe_exception_answer_missing" && !exception) {
          const group = promptGroup("exception");
          for (const value of exceptionKeys) button(t(value), value, () => { exception = value; draw(true); }, group);
        } else if (current.reason === "safe_exception_answer_missing") {
          const group = promptGroup("fallback");
          for (const value of fallbackKeys) button(t(value), value, () => {
            if (value === "stop_unavailable") stop();
            else { fallback = value; draw(true); }
          }, group);
        } else {
          heading = add("h3", current.resultText);
          if (current.guidance) add("p", current.guidance);
        }
        if (choice) button(t("compareAgain"), "compare_again", () => { resetChoice(); draw(true); });
        if ((!current.hasComparison || choice === "not_sure") &&
            !["practice_only", "prohibited_action"].includes(current.reason) && !sample
            && typeof planner === "function" && current.reason !== "keep_usual_or_neither") {
          button(t("example"), "try_example", () => {
            clearBase(); base = example(); sample = true; draw(true);
          });
        }
      }
      if (!stopped) button(t("stop"), "clear", stop);
      heading.tabIndex = -1;
      container.replaceChildren(panel);
      if (focus) heading.focus();
    }

    function stop() {
      clearBase();
      planner = undefined;
      stopped = true;
      draw(true);
      // No detail, identity or result payload: the host can clear its own
      // form without inspecting any rehearsal values.
      const clearedEvent = document.createEvent("Event");
      clearedEvent.initEvent("first-customer-practice-clear", true, false);
      container.dispatchEvent(clearedEvent);
    }

    function destroy() {
      if (!disposed) {
        clearBase();
        planner = undefined;
        ++revision;
        current = undefined;
        disposed = true;
        mountedContainers.delete(container);
        container.replaceChildren();
      }
    }

    mountedContainers.set(container, destroy);
    draw();
    return Object.freeze({
      snapshot() { return current; },
      setLocale(nextLang) {
        if (disposed) return false;
        locale = language(nextLang);
        draw();
        return true;
      },
      update(next, { lang: nextLang = locale, labels: nextLabels } = {}) {
        // A scenario edit cannot keep a previous simulated choice.
        if (disposed || stopped) return false;
        clearBase();
        base = brief(next);
        locale = language(nextLang);
        display = textFieldsOnly(nextLabels, ["a", "b"]);
        draw();
        return true;
      },
      destroy,

    });
  }

  return Object.freeze({ mount, project });
});
