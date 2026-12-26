/* Private file-entry copy review. These fixed scenarios are not app routes. */
(() => {
  "use strict";
  const id = key => document.getElementById(key);
  const written = globalThis.OpenBusinessTamilWrittenQuoteDraft;
  const order = globalThis.OpenBusinessTamilFirstOrderCloseDraft;
  const late = globalThis.OpenBusinessTamilLatePreviewDraft;
  const wave10 = "07a11d5846fc84f0ce618aecaad0daff34c0e202";
  const wave11 = "4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4";
  const latePins = {
    "first-customer-numbers": "68fcabb72cbfb26ded3a01990109492d746d1ddc",
    "intake-typed-clear": "c104febd479990a16d25a9970d32abeb57e92ed8",
    "evidence-delivery": "bd62b44d7a232f7539b861c1bdc6fadc90ade955",
  };
  try {
    for (const [draft, pin] of [[written, wave10], [order, wave11], [late, null]]) {
      if (draft?.locale !== "ta" || !Object.isFrozen(draft) ||
          (pin !== null && draft.sourceRevision !== pin)) throw new Error("Draft pin not available");
    }
    for (const [area, pin] of Object.entries(latePins)) {
      if (late.pins?.[area]?.source !== pin) throw new Error("Delta pin not available");
    }
    const adapter = globalThis.FirstCustomerLocalHandoverNumbers?.create(globalThis.LocalNumbers);
    if (typeof adapter?.parseOption !== "function" || !globalThis.LocalNumbers?.localeDigits?.ta) {
      throw new Error("Local parser not available");
    }
    const groups = Object.freeze({
      "written-host": written.hostCopy,
      "written-view": written.viewCopy,
      "order-host": order.hostCopy,
      "order-view": order.viewCopy,
      "numbers": late.copies["first-customer-numbers"],
      "clear-host": late.copies["intake-typed-clear"],
      "delivery-view": late.copies["evidence-delivery"],
    });
    const counts = [3, 70, 3, 47, 7, 5, 8];
    if (!Object.values(groups).every((group, i) => Object.isFrozen(group) && Object.keys(group).length === counts[i])) {
      throw new Error("Expected 143 scoped draft strings");
    }
    function t(group, key) {
      const copy = Object.hasOwn(groups, group) ? groups[group] : null;
      if (!copy || !Object.hasOwn(copy, key) || typeof copy[key] !== "string") {
        throw new Error("Missing copy key");
      }
      return copy[key];
    }
    function bind(el, group, key) {
      el.dataset.copy = group + "." + key;
      el.textContent = t(group, key);
    }
    function applyBindings() {
      for (const node of document.querySelectorAll("[data-copy]")) {
        const name = node.dataset.copy;
        const end = name.indexOf(".");
        bind(node, name.slice(0, end), name.slice(end + 1));
      }
    }
    function element(tag, text) {
      const out = document.createElement(tag);
      if (text != null) out.textContent = text;
      return out;
    }
    function inventory() {
      const headings = {
        "written-host": "எழுதிய விலை விவரம்: திறக்கும் பக்கம்",
        "written-view": "எழுதிய விலை விவரம்: பயிற்சி",
        "order-host": "ஆர்டர்: திறக்கும் பக்கம்",
        "order-view": "ஆர்டர்: பயிற்சி",
        "numbers": "நேரம், அளவு மற்றும் இலக்கங்கள்",
        "clear-host": "வைத்திருக்கும் அல்லது நீக்கும் உறுதிப்படுத்தல்",
        "delivery-view": "பொருட்கள் சேர வேண்டிய பகுதி",
      };
      for (const [group, copy] of Object.entries(groups)) {
        const list = element("dl");
        for (const key of Object.keys(copy)) {
          const row = element("div");
          row.dataset.copyKey = group + "." + key;
          const term = element("dt", key);
          term.lang = "en";
          const detail = element("dd");
          bind(detail, group, key);
          row.append(term, detail);
          list.append(row);
        }
        id("all-copy").append(element("h3", headings[group]), list);
      }
    }
    const on = (key, type, fn) => id(key).addEventListener(type, fn);
    const focus = key => id(key).focus();
    const render = (idName, group, key) => bind(id(idName), group, key);

    function quoteChanged() {
      const hadResult = !id("quote-result").hidden;
      id("quote-result").hidden = true;
      id("quote-panel").dataset.state = "ready";
      id("quote-status").textContent = hadResult ? t("written-view", "changed") : "";
    }
    on("quote-open", "click", () => {
      id("quote-panel").hidden = false;
      id("quote-open").setAttribute("aria-expanded", "true");
      focus("quote-case");
    });
    on("quote-close", "click", () => {
      id("quote-panel").hidden = true;
      id("quote-open").setAttribute("aria-expanded", "false");
      id("quote-case").value = "zero";
      id("quote-role").value = "delivery";
      id("quote-date").value = "fits";
      quoteChanged();
      id("quote-status").textContent = "";
      focus("quote-open");
    });
    for (const key of ["quote-case", "quote-role", "quote-date"]) on(key, "change", quoteChanged);
    on("quote-review", "click", () => {
      const role = id("quote-role").value;
      const date = id("quote-date").value;
      const unknown = id("quote-case").value === "unknown";
      const dates = {fits:"dateFits", early:"dateEarly", expired:"dateExpired", unknown:"dateUnknown"};
      render("quote-date-result", "written-view", Object.hasOwn(dates, date) ? dates[date] : "dateUnknown");
      render("quote-role-result", "written-view", role === "delivery" ? "roleMatch" :
        role === "operating" || role === "selling" ? "roleWrong" : "roleUnknown");
      render("quote-tax", "written-view", unknown ? "quoted_nonzero" : "included");
      render("quote-fee", "written-view", unknown ? "feeUnknown" : "quoted_zero");
      render("quote-next", "written-view", role !== "delivery" ? "nextRole" :
        date !== "fits" ? "nextDate" : unknown ? "nextFee" : "noNext");
      id("quote-status").textContent = "";
      id("quote-panel").dataset.state = "not-verified";
      id("quote-result").hidden = false;
      focus("quote-result-title");
    });

    function orderFields() {
      const handed = id("order-state").value === "fulfilled";
      id("order-split-row").hidden = !handed;
      id("order-terms-split").hidden = !handed;
      id("order-count-row").hidden = !handed || id("order-split").value !== "valid";
    }
    function hideOrder(message) {
      id("order-result").hidden = true;
      id("order-result").dataset.state = "ready";
      id("order-amounts").replaceChildren();
      id("order-note").textContent = "";
      delete id("order-note").dataset.copy;
      id("order-status").textContent = message ? t("order-view", message) : "";
      orderFields();
    }
    for (const key of ["order-state", "order-split", "order-count"]) on(key, "change", () => {
      if (key === "order-state") id("order-split").value = "valid";
      if (key !== "order-count") id("order-count").value = "blank";
      hideOrder(id("order-result").hidden ? "" : "changed");
    });
    on("order-clear", "click", () => {
      id("order-state").value = "fulfilled";
      id("order-split").value = "valid";
      id("order-count").value = "blank";
      hideOrder("cleared");
      focus("order-state");
    });
    function amount(key, value) {
      const row = element("div");
      row.dataset.amount = key;
      row.dataset.state = value === null ? "unknown" : "fictional";
      const detail = element("dd", value);
      if (value === null) bind(detail, "order-view", "unknown");
      row.append(element("dt", t("order-view", key)), detail);
      id("order-amounts").append(row);
    }
    on("order-review", "click", () => {
      hideOrder("");
      const status = id("order-state").value;
      const split = id("order-split").value;
      const count = id("order-count").value;
      let note, next, state;
      if (status !== "fulfilled") {
        const cancelled = status === "cancelled";
        note = cancelled ? "cancelled_note" : "pending_note";
        next = cancelled ? "nextCancelled" : "nextHandover";
        state = cancelled ? "cancelled" : "pending";
      } else if (split !== "valid") {
        note = "tender_note"; next = "nextSplit"; state = "split-mismatch";
      } else {
        for (const [key,value] of [["sale","₹100"],["received","₹70"],["cash","₹40"],["digital","₹30"],["unpaid","₹30"],["expected","₹40"]]) amount(key,value);
        const known = { zero:["₹0","−₹40"], short:["₹35","−₹5"], match:["₹40","₹0"] };
        const pair = Object.hasOwn(known, count) ? known[count] : [null,null];
        amount("counted", pair[0]);
        amount("difference", pair[1]);
        state = pair[0] === null ? "unknown" : count;
        next = pair[0] === null ? "nextCount" : count === "match" ? "noNext" : "nextRecount";
      }
      if (note) render("order-note", "order-view", note);
      render("order-next", "order-view", next);
      id("order-result").dataset.state = state;
      id("order-result").hidden = false;
      focus("order-result-title");
    });

    const presets = Object.freeze({
      "time-ascii": ["time", "17:00"],
      "time-tamil": ["time", "௧௭:௦௦"],
      "time-mixed": ["time", "1௭:௦௦"],
      "time-outside": ["time", "24:00"],
      "quantity-ascii": ["quantity", "3"],
      "quantity-tamil": ["quantity", "௩"],
      "quantity-mixed": ["quantity", "3௩"],
      "quantity-zero": ["quantity", "0"],
    });
    let locale = "ta", receipt = null;
    function preset() {
      const key = id("number-case").value;
      return Object.hasOwn(presets, key) ? presets[key] : presets["time-ascii"];
    }
    function numberHints() {
      const [axis] = preset();
      render("number-format", "numbers", locale === "ta"
        ? axis === "time" ? "timeExample" : "quantityExample"
        : axis === "time" ? "asciiTime" : "asciiQuantity");
      id("number-mode").textContent = locale === "ta" ? "தமிழ் + 0–9" : "0–9";
      id("number-mode").dataset.locale = locale;
    }
    function numberStatus() {
      const state = id("number-result");
      const error = id("number-error");
      numberHints();
      id("number-raw").removeAttribute("aria-invalid");
      error.hidden = true;
      error.textContent = "";
      delete error.dataset.copy;
      state.textContent = "";
      if (!receipt) { state.dataset.state = "ready"; return; }
      if (receipt.result.status === "ok") {
        state.dataset.state = "ok";
        state.textContent = "பயிற்சிக்கான எண்: " + receipt.result.value;
        return;
      }
      id("number-raw").setAttribute("aria-invalid", "true");
      error.hidden = false;
      const held = receipt.locale !== locale;
      const key = held ? "editNumber" : receipt.result.reason === "mixed_digit_scripts" ? "mixedDigits" :
        receipt.result.reason === "character_not_allowed" && locale === "ta" ? "unsupportedDigits" :
        preset()[0] === "time" ? "asciiTime" : "asciiQuantity";
      render("number-error", "numbers", key);
      state.dataset.state = held ? "held" : "invalid";
    }
    function loadPreset() {
      const [, raw] = preset();
      id("number-raw").value = raw;
      receipt = null;
      numberStatus();
    }
    on("number-case", "change", loadPreset);
    on("number-check", "click", () => {
      const [axis, raw] = preset();
      if (!receipt) receipt = { locale, result:adapter.parseOption(raw, { role:"a", axis, locale }) };
      numberStatus();
      if (receipt.result.status !== "ok") focus("number-raw");
    });
    on("number-flip", "click", () => {
      locale = locale === "ta" ? "en" : "ta";
      numberStatus();
    });
    on("number-reapply", "click", () => { loadPreset(); focus("number-check"); });

    const dialog = id("clear-dialog");
    function dismissClear() {
      if (dialog.open) dialog.close();
      focus("clear-open");
    }
    on("clear-open", "click", () => {
      if (dialog.open) return;
      try { dialog.showModal(); focus("clear-keep"); }
      catch { render("clear-status", "clear-host", "typedClearUnavailable"); }
    });
    on("clear-keep", "click", () => {
      if (!dialog.open) return;
      id("clear-status").textContent = "மாதிரிப் பதிவு அப்படியே இருக்கிறது.";
      dismissClear();
    });
    on("clear-confirm", "click", () => {
      if (!dialog.open) return;
      id("clear-marker").dataset.state = "cleared";
      id("clear-marker").hidden = true;
      id("clear-status").textContent = "மாதிரிப் பதிவு மட்டும் நீக்கப்பட்டது.";
      dismissClear();
    });
    on("clear-dialog", "cancel", event => {
      event.preventDefault();
      dismissClear();
    });
    on("clear-restore", "click", () => {
      id("clear-marker").hidden = false;
      id("clear-marker").dataset.state = "kept";
      id("clear-status").textContent = "";
      focus("clear-open");
    });

    function deliveryState(state) {
      id("delivery-panel").dataset.state = state;
      id("delivery-controls").hidden = state !== "entry";
      id("delivery-add").hidden = state !== "unknown" && state !== "different-role";
      id("delivery-edit").hidden = state !== "unverified";
      id("delivery-error").hidden = true;
      id("delivery-case").removeAttribute("aria-invalid");
      id("delivery-case").value = "blank";
      if (state === "unverified") render("delivery-state", "delivery-view", "deliverySupplied");
      else {
        delete id("delivery-state").dataset.copy;
        id("delivery-state").textContent = state === "different-role"
          ? "வேலை செய்யும் இடமும் விற்கும் இடமும், பொருட்கள் வந்து சேரும் இடமும் ஒன்றல்ல."
          : "பொருட்கள் வந்து சேர வேண்டிய பகுதி இன்னும் தெரியவில்லை.";
      }
    }
    on("delivery-apply", "click", () => {
      const state = id("delivery-case").value;
      if (state === "invalid") {
        id("delivery-case").setAttribute("aria-invalid", "true");
        id("delivery-error").hidden = false;
        focus("delivery-case");
      } else if (state === "broad") {
        deliveryState("unverified");
        focus("delivery-edit");
      } else {
        deliveryState("unknown");
        focus("delivery-add");
      }
    });
    on("delivery-case", "change", () => {
      id("delivery-error").hidden = true;
      id("delivery-case").removeAttribute("aria-invalid");
    });
    on("delivery-unknown", "click", () => { deliveryState("unknown"); focus("delivery-add"); });
    for (const key of ["delivery-add", "delivery-edit"]) on(key, "click", () => {
      deliveryState("entry"); focus("delivery-case");
    });
    on("delivery-role", "click", () => { deliveryState("different-role"); focus("delivery-add"); });
    applyBindings();
    inventory();
    hideOrder("");
    loadPreset();
    deliveryState("entry");
    id("fixture").hidden = false;
  } catch {
    id("load-error").hidden = false;
  }
})();
