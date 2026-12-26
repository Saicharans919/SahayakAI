(() => {
  "use strict";

  const pin = "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202";
  const evidence = globalThis.OpenBusinessTamilEvidenceDraft;
  const quote = globalThis.QuoteNumberDeltaDrafts;
  const parser = globalThis.LocalNumbers;
  const hostKeys = "evidenceOpen evidenceHint evidenceCleared evidenceUnavailable".split(" ");
  const viewKeys = ("title boundary chooseTopic topicField roleField missingTitle chooseOne rate_evidence policy_evidence location_evidence funding_evidence topicAction roleTitle roleHelp selling operating delivery roleAction missing_selling missing_operating missing_delivery leave roleUnknown change clear cleared unchecked sourceLabel validityLabel designated generic dated_local_quote current_competent_authority_publication official_service_area_reference current_provider_terms_disclosure match_exact_item_spec_unit_and_quantity match_activity_and_governing_area match_activity_and_responsible_service_area identify_published_scheme_scope_without_selecting_a_provider rateDetails policyDetails locationDetails fundingDetails").split(" ");
  const numberKeys = "quantityHint moneyHint numberQuantity numberRupees numberSwitch".split(" ");
  const $ = id => document.getElementById(id);
  const match = (copy, keys) => Boolean(copy) && Object.keys(copy).length === keys.length &&
    keys.every(key => Object.hasOwn(copy, key) && typeof copy[key] === "string" && copy[key].trim() !== "");
  const host = evidence?.hostCopy;
  const view = evidence?.viewCopy;
  const numbers = quote?.copies?.ta;
  if (evidence?.sourceRevision !== pin || evidence.locale !== "ta" ||
      evidence.status !== "unreviewed_copy_draft" ||
      quote?.sourceRevision !== pin || quote.status !== "unreviewed_copy_delta" ||
      !match(host, hostKeys) || !match(view, viewKeys) || !match(numbers, numberKeys) ||
      parser?.localeDigits?.ta?.numberingSystem !== "tamldec" ||
      typeof parser.parseQuantity !== "function" || typeof parser.parseRupees !== "function") {
    $("load-error").hidden = false;
    return;
  }

  const element = (name, text) => {
    const node = document.createElement(name);
    if (text !== undefined) node.textContent = text;
    return node;
  };

  for (const [prefix, copy, keys, title] of [
    ["host", host, hostKeys, "முதன்மைப் பகுதி"],
    ["view", view, viewKeys, "சரிபார்ப்புப் பட்டியல்"],
    ["number", numbers, numberKeys, "எண் வழிமுறைகள்"],
  ]) {
    for (const node of document.querySelectorAll("[data-" + prefix + "-copy]")) {
      const id = node.getAttribute("data-" + prefix + "-copy");
      if (Object.hasOwn(copy, id)) node.textContent = copy[id];
    }
    const list = element("dl");
    for (const key of keys) {
      const row = element("div");
      row.dataset.copyKey = prefix + ":" + key;
      const code = element("dt", key);
      code.lang = "en";
      row.append(code, element("dd", copy[key]));
      list.append(row);
    }
    $("all-copy").append(element("h3", title), list);
  }

  // Closed, fictional review scenarios. This does not call the intake router
  // or evidence engine, and cannot accept a founder question or locality.
  const gated = "இந்த உதாரணத்தில் உண்மையான ஆதாரத்தை இங்கே உறுதி செய்ய முடியாது.";
  const scenarios = Object.freeze({
    rate: { prompt: "கற்பனைச் சந்தையில் பெட்டிகளின் இன்றைய விலை என்ன?", topics: ["rate_evidence"] },
    policy: { prompt: "இந்தக் கற்பனைச் சிறு வேலைக்கு இப்போது என்ன விதி பொருந்தும்?", topics: ["policy_evidence"] },
    location: { prompt: "இந்தக் கற்பனை வேலையைச் செய்யும் பகுதியில் எந்த அலுவலகத்தின் சேவை கிடைக்கும்?", topics: ["location_evidence"] },
    funding: { prompt: "கற்பனைத் தொழிலுக்கான நிதித் திட்ட நிபந்தனைகளை எங்கே பார்க்கலாம்?", topics: ["funding_evidence"] },
    multiple: { prompt: "இந்தக் கற்பனை வேலைக்காக இன்றைய விலையையா, நிதித் திட்ட நிபந்தனைகளையா முதலில் பார்ப்பது?", topics: ["rate_evidence", "funding_evidence"] },
    ordinary: { prompt: "ஒரு கற்பனை வாடிக்கையாளருக்கு முதலில் என்ன முயற்சி செய்யலாம்?", answer: "பணம் செலவிடாமல் காகிதத்தில் ஒரு முறை செய்து பாருங்கள்." },
    sensitive: { prompt: "தனிப்பட்ட விவரம் உள்ளதாகக் கருதும் மாதிரி. உண்மையான விவரம் எதுவும் இல்லை.", answer: "தனிப்பட்ட விவரங்களை இங்கே காட்டுவதில்லை." },
    regulated: { prompt: "தகுதி வாய்ந்த நிபுணரிடம் கேட்க வேண்டிய கேள்விக்கான மாதிரி.", answer: "இந்த மாதிரி அதற்குப் பதில் தராது. சரிபார்ப்புப் பட்டியலும் இல்லை." },
    "missing-core": { prompt: "பட்டியலின் ஆதாரப் பகுதி கிடைக்காததாகக் கொள்கிறோம்.", topics: ["rate_evidence"], omission: "core" },
    "missing-view": { prompt: "பட்டியலின் காட்சிப் பகுதி கிடைக்காததாகக் கொள்கிறோம்.", topics: ["rate_evidence"], omission: "view" },
  });
  const relation = Object.freeze({
    rate_evidence: ["dated_local_quote", "match_exact_item_spec_unit_and_quantity", "rateDetails"],
    policy_evidence: ["current_competent_authority_publication", "match_activity_and_governing_area", "policyDetails"],
    location_evidence: ["official_service_area_reference", "match_activity_and_responsible_service_area", "locationDetails"],
    funding_evidence: ["current_provider_terms_disclosure", "identify_published_scheme_scope_without_selecting_a_provider", "fundingDetails"],
  });
  const roles = ["selling", "operating", "delivery"];
  const checklist = $("checklist");
  const openButton = $("open-checklist");
  const status = $("announcement");
  let selected = scenarios.rate;

  function closeChecklist() {
    checklist.replaceChildren();
    checklist.hidden = true;
    checklist.dataset.stage = "closed";
    openButton.setAttribute("aria-expanded", "false");
  }

  function loadEvidence(id) {
    selected = Object.hasOwn(scenarios, id) ? scenarios[id] : scenarios.rate;
    closeChecklist();
    status.textContent = "";
    $("prompt").textContent = selected.prompt;
    $("original-answer").textContent = selected.answer ?? gated;
    openButton.hidden = $("checklist-hint").hidden = !selected.topics;
  }

  function button(id, text, handler) {
    const node = element("button", text);
    node.type = "button";
    node.id = id;
    node.addEventListener("click", handler);
    return node;
  }

  function draw(stage, heading, nodes) {
    const title = element("h3", heading);
    title.tabIndex = -1;
    checklist.replaceChildren(title, element("p", view.boundary), ...nodes);
    checklist.hidden = false;
    checklist.dataset.stage = stage;
    openButton.setAttribute("aria-expanded", "true");
    title.focus();
  }

  function choice(id, labelText, keys, messageText, action) {
    const group = element("fieldset");
    group.id = id;
    group.append(element("legend", labelText), element("p", view.chooseOne));
    const go = button(id + "-apply", messageText, () => {
      const picked = group.querySelector("input:checked");
      if (picked && keys.includes(picked.value)) action(picked.value);
    });
    go.disabled = true;
    for (const key of keys) {
      const label = element("label");
      const option = element("input");
      option.type = "radio";
      option.name = id;
      option.value = key;
      option.addEventListener("change", () => { go.disabled = !keys.includes(option.value); });
      label.append(option, element("span", view[key]));
      group.append(label);
    }
    return [group, go];
  }

  function closeFromChecklist() {
    closeChecklist();
    openButton.focus();
    status.textContent = host.evidenceCleared;
  }

  const clearButton = () => button("clear-checklist", view.clear, closeFromChecklist);
  const changeButton = () => button("change-topic", view.change, showTopic);

  function showTopic() {
    draw("topic", view.chooseTopic, [
      ...choice("topic", view.topicField, selected.topics, view.topicAction, topic => {
        if (topic === "funding_evidence") showDetails(topic, null);
        else showRole(topic);
      }),
      clearButton(),
    ]);
  }

  function showRole(topic) {
    const available = topic === "rate_evidence" ? roles : roles.slice(0, 2);
    draw("role", view.roleTitle, [
      element("p", view.roleHelp),
      ...choice("place-role", view.roleField, available, view.roleAction, role => {
        if (role === "delivery") showMissing();
        else showDetails(topic, role);
      }),
      changeButton(),
      clearButton(),
    ]);
  }

  function showMissing() {
    draw("missing-delivery", view.missingTitle, [
      element("p", view.missing_delivery),
      button("leave-unknown", view.leave, () => {
        draw("unknown", view.missingTitle, [element("p", view.roleUnknown), changeButton(), clearButton()]);
      }),
      changeButton(),
      clearButton(),
    ]);
  }

  function showDetails(topic, role) {
    const [source, check, detail] = relation[topic];
    const boxed = element("dl");
    if (role) boxed.append(element("dt", view.designated), element("dd", view[role]));
    boxed.append(element("dt", view.sourceLabel), element("dd", view[source]),
      element("dt", view.validityLabel), element("dd", view[detail]));
    draw("not-verified", view.title, [
      element("p", view.unchecked),
      !role ? element("p", view.generic) : element("p", view[topic]),
      boxed,
      element("p", view[check]),
      changeButton(),
      clearButton(),
    ]);
  }

  $("scenario").addEventListener("change", () => loadEvidence($("scenario").value));
  $("reset-evidence").addEventListener("click", () => {
    $("scenario").value = "rate";
    loadEvidence("rate");
    $("scenario").focus();
  });
  openButton.addEventListener("click", () => {
    if (!selected.topics) return;
    status.textContent = "";
    if (selected.omission) {
      closeChecklist();
      status.textContent = host.evidenceUnavailable;
      return;
    }
    if (!checklist.hidden) closeFromChecklist();
    else showTopic();
  });
  loadEvidence("rate");

  // Numbers are a real parser call on preset inputs, never a verified quote.
  // The samples share a fictional item, destination and date. No buying,
  // signals to a provider, or inference about any locale/device is possible.
  const latin = Object.freeze({ quantity: "2", amount: "12.50", tax: "0", freight: "0" });
  const examples = Object.freeze({
    ascii: latin,
    tamil: Object.freeze({ quantity: "௨", amount: "௧௨.௫௦", tax: "௦", freight: "௦" }),
    "tax-unknown": Object.freeze({ ...latin, tax: "" }),
    "freight-unknown": Object.freeze({ ...latin, freight: "" }),
    "mixed-quantity": Object.freeze({ ...latin, quantity: "௧2" }),
    "mixed-money": Object.freeze({ ...latin, amount: "12.௫௦" }),
    foreign: Object.freeze({ ...latin, amount: "१२.५०" }),
  });
  let numberLocale = "ta";
  let example = latin;
  let held = new Set();
  const output = $("number-result");
  const inputs = { quantity: $("quantity"), amount: $("amount") };
  const errors = { quantity: $("quantity-error"), amount: $("amount-error") };
  const emptyText = "குறிப்பிடப்படவில்லை";

  function parse() {
    return {
      quantity: parser.parseQuantity(example.quantity, { locale: numberLocale }),
      amount: parser.parseRupees(example.amount, { locale: numberLocale }),
      tax: parser.parseRupees(example.tax, { locale: numberLocale }),
      freight: parser.parseRupees(example.freight, { locale: numberLocale }),
    };
  }

  function fieldState(field, invalid) {
    inputs[field].setAttribute("aria-invalid", String(invalid));
    const base = field === "quantity" ? "quantity-hint quantity-error" : "money-hint amount-error";
    inputs[field].setAttribute("aria-describedby", base + (held.has(field) ? " number-hold" : ""));
    errors[field].hidden = !invalid || held.has(field);
  }

  function outputState(stage, text) {
    output.dataset.stage = stage;
    output.textContent = text;
  }

  function chooseNumbers() {
    const key = $("number-case").value;
    example = Object.hasOwn(examples, key) ? examples[key] : latin;
    held = new Set();
    for (const field of Object.keys(inputs)) {
      inputs[field].value = example[field];
      fieldState(field, false);
    }
    $("tax-token").textContent = example.tax || emptyText;
    $("freight-token").textContent = example.freight || emptyText;
    $("number-hold").hidden = true;
    outputState("idle", "");
  }

  function showParser() {
    $("parser-language").textContent = numberLocale === "ta" ? "தமிழ்" : "ஆங்கிலம்";
    $("parser-language").dataset.locale = numberLocale;
  }

  $("switch-parser").addEventListener("click", () => {
    const old = parse();
    for (const field of Object.keys(inputs)) {
      if (old[field].status === "invalid") held.add(field);
      fieldState(field, held.has(field));
    }
    numberLocale = numberLocale === "ta" ? "en" : "ta";
    showParser();
    $("number-hold").hidden = held.size === 0;
    outputState(held.size ? "held" : "idle", "");
  });
  $("check-numbers").addEventListener("click", () => {
    if (held.size) {
      outputState("held", "இந்த மாதிரியை மீண்டும் ஏற்றிய பிறகு பார்க்கலாம்.");
      return;
    }
    const { quantity, amount, tax, freight } = parse();
    fieldState("quantity", quantity.status !== "ok");
    fieldState("amount", amount.status !== "ok");
    if (quantity.status !== "ok" || amount.status !== "ok" || tax.status === "invalid" || freight.status === "invalid") {
      outputState("invalid", "இந்த மாதிரிக்கு மொத்தம் காட்டப்படவில்லை.");
      return;
    }
    if (tax.status === "missing" || freight.status === "missing") {
      outputState("unknown", "கட்டணம் தெரியாததால் மொத்தம் கணக்கிடப்படவில்லை.");
      return;
    }
    const paise = quantity.value * amount.paise + tax.paise + freight.paise;
    outputState("complete", "கற்பனை மொத்தம்: " + paise + " பைசா");
  });
  $("number-case").addEventListener("change", chooseNumbers);
  $("reload-sample").addEventListener("click", chooseNumbers);
  chooseNumbers();
  showParser();
  $("fixture").hidden = false;
})();
