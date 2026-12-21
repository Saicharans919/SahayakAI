/**
 * Isolated SahayakAI Phase-1 acceptance evidence, not an app import or release.
 * Product commit: c22410305a52b943dd555ad5358f1319baa9c861.
 * From the repository, export only frontend/ at that exact commit into a new
 * disposable scratch directory. Verify frontend/package-lock.json SHA-256
 * 9892b8a4e0b54d5f0196c5f8179bee63b0ee3673e132ea48acc15885195fdafb.
 * Provision clean, lock-matched dependencies from an existing offline cache.
 * Do not copy a browser/account profile, local env file, or a modified tree.
 * Copy only this test to the exported frontend/src/__tests__ (below), not to
 * the real app tree. From the scratch frontend, run (Node v26.14.0 verified):
 *
 * node ./node_modules/vitest/vitest.mjs run --cache=false --maxWorkers=1 --minWorkers=1 --testTimeout=30000 src/__tests__/Phase1IntegratedAcceptance.test.tsx
 *
 * Do not use the scratch test-injected tree for packaging: Tailwind scans src.
 * Clean up the scratch export when finished. Local and legacy flags are set
 * separately; the latter shell attempts exactly one unauthenticated config
 * GET and one offline queue open before inputs. Both are blocked stubs.
 * Founder actions add neither traffic nor writes. No device/voice/model,
 * ordinary-language comprehension, real evidence or release is proven.
 */
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { formatPaise } from "../i18n/localNumbers";
import { decisionBasisCopy } from "../features/founder_local_journey/decision-basis-view";
import { skillObservationCopy } from "../features/founder_local_journey/skill-observation-copy";
import { questionPaperHelpCopy } from "../features/founder_canvas/business-question-paper-help";

const locales = ["en", "te", "hi"] as const;
type Locale = typeof locales[number];
const l = (name: string) => "local-founder-" + name;
const c = (name: string) => "founder-canvas-" + name;
const get = (id: string) => screen.getByTestId(id);
const visible = (id: string) => expect(get(id)).toBeVisible();
const absent = (...ids: string[]) => ids.forEach(id => expect(screen.queryByTestId(id)).not.toBeInTheDocument());
const click = (id: string) => fireEvent.click(get(id));
const write = (id: string, value: string) => fireEvent.change(get(id), { target: { value } });
const open = (id: string) => {
  const d = get(id) as HTMLDetailsElement;
  if (!d.open) fireEvent.click(d.querySelector("summary")!);
};
const homeHash = "/#/founder-canvas";
const startUrl = window.location.href;
const tokens = {
  en: { opening: "Loan vaddu; paper exercise near Hyderabad, not a loan request.", offer: "Paper sketch of a strap repair", skill: "I can patch a schoolbag strap", unit: "repair" },
  te: { opening: "Loan vaddu. హైదరాబాద్ లో practice గురించి అడగాలి.", offer: "Bag zip సరిచేసే ఊహా సాధన", skill: "Nenu cycle bell baaga repair chestanu", unit: "మరమ్మతు" },
  hi: { opening: "मुझे loan नहीं चाहिए; Kurnool mein practice karna hai.", offer: "बैग की zip बदलने का काग़ज़ी अभ्यास", skill: "Main purane pouch sil sakti hoon", unit: "मरम्मत" },
};
const digits = (locale: Locale, text: string) => {
  const zero = locale === "te" ? 0x0c66 : locale === "hi" ? 0x0966 : 48;
  return text.replace(/[0-9]/g, char => String.fromCharCode(zero + Number(char)));
};
const num = (locale: Locale, id: string, value: string) => write(l(id), digits(locale, value));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  window.history.replaceState(null, "", startUrl);
  window.localStorage.clear();
  window.sessionStorage.clear();
});

async function launch(locale: Locale, flags: "local" | "legacy" | "default") {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", flags === "default" ? undefined : "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", flags === "local" ? "true" : undefined);
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", undefined);
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", undefined);
  const fetcher = vi.fn().mockRejectedValue(new Error("Blocked real I/O in acceptance"));
  const xhr = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(() => { throw new Error("Blocked XHR"); });
  const socket = vi.fn(function () { throw new Error("Blocked socket"); });
  const worker = vi.fn(), mic = vi.fn(), beacon = vi.fn(), db = vi.fn();
  const read = vi.spyOn(Storage.prototype, "getItem");
  const writeStore = vi.spyOn(Storage.prototype, "setItem");
  const remove = vi.spyOn(Storage.prototype, "removeItem");
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("WebSocket", socket);
  vi.stubGlobal("Worker", worker);
  vi.stubGlobal("indexedDB", { open: db });
  const descriptors = ["serviceWorker", "mediaDevices", "sendBeacon"].map(key =>
    [key, Object.getOwnPropertyDescriptor(window.navigator, key)] as const);
  [
    ["serviceWorker", { register: worker }], ["mediaDevices", { getUserMedia: mic }], ["sendBeacon", beacon],
  ].forEach(([key, value]) => Object.defineProperty(window.navigator, key as string, { configurable: true, value }));
  window.history.replaceState(null, "", homeHash);
  const { App } = await import("../App");
  const mounted = render(<App initialLanguage={locale} />);
  return {
    ...mounted, read, writeStore, remove,
    checkIO(strictRead: boolean) {
      for (const spy of [xhr, socket, worker, mic, beacon, writeStore, remove]) expect(spy).not.toHaveBeenCalled();
      if (strictRead) {
        expect(read).not.toHaveBeenCalled();
        expect(fetcher).not.toHaveBeenCalled();
        expect(db).not.toHaveBeenCalled();
      } else {
        // Legacy AccountApp shell makes these two fixed probes before the
        // founder sees the form. Both are blocked stubs, not real I/O.
        expect(db).toHaveBeenCalledTimes(1);
        expect(db).toHaveBeenNthCalledWith(1, "sahayakai_offline_v1", 3);
        expect(fetcher).toHaveBeenCalledTimes(1);
        const [url, init] = fetcher.mock.calls[0];
        expect(url).toBe("http://127.0.0.1:8000/v1/config/bootstrap");
        expect(init.method ?? "GET").toBe("GET");
        expect(init.body).toBeUndefined();
        expect(Array.from(new Headers(init.headers).keys()).sort()).toEqual(["accept-language", "content-type"]);
        expect(new Headers(init.headers).get("accept-language")).toBe(locale + "-IN");
      }
    },
    restoreNavigator() {
      for (const [key, previous] of descriptors) {
        if (previous) Object.defineProperty(window.navigator, key, previous);
        else Reflect.deleteProperty(window.navigator, key);
      }
    },
  };
}

async function enter(locale: Locale, mode: "critique" | "discover" | "operate") {
  await screen.findByTestId(l("adult"), {}, { timeout: 6000 });
  expect(get(l("route"))).toHaveAttribute("lang", locale);
  absent(c("adult"), l("offer"));
  click(l("adult"));
  const raw = tokens[locale].opening;
  write(l("opening-line"), raw);
  expect(get(l("opening-line"))).toHaveValue(raw);
  absent(l("opening-line-continue"), l("offer"), l("receipt"));
  click(l("mode-" + mode));
  absent(l("offer"), l("receipt"));
  click(l("opening-line-continue"));
  absent(l("opening-line"), l("receipt"));
  expect(get(l("offer"))).toHaveValue("");
  expect(get(l("route"))).not.toHaveTextContent(raw);
  for (const role of ["work", "sell", "source", "deliver"]) expect(get(l(role))).toHaveValue("");
}

function plan(locale: Locale, returning = false) {
  write(l("offer"), tokens[locale].offer);
  write(l("unit"), tokens[locale].unit);
  num(locale, "quantity", "2");
  num(locale, "availableMinutes", "60");
  num(locale, "minutesPerUnit", "20");
  open(l("scope"));
  const places = { work: "Hyderabad", sell: "Kurnool", source: "Warangal", deliver: returning ? "Vijayawada" : "Markapuram district" };
  for (const [role, label] of Object.entries(places)) write(l(role), label);
  write(l("asOf"), "2028-02-29");
  click(l(returning ? "selling-channel-marketplace" : "selling-channel-direct"));
  click(l("cash-estimate"));
  num(locale, "unitCost", returning ? "450" : "37.25");
  if (!returning) num(locale, "fixedCost", "5");
  num(locale, "businessCash", returning ? "1100" : "100");
  click(l(returning ? "terms-noOther" : "terms-complete"));
  click(l("review-offer"));
  expect(get(l("authored-offer")).textContent).toBe(tokens[locale].offer);
  expect(get(l("accepted"))).toHaveAttribute("data-evidence", "noneAdmitted");
  expect(get(l("accepted"))).toHaveAttribute("data-intent", returning ? "operate" : "critique");
  expect(get(l("accepted-capacity"))).toHaveAttribute("data-capacity", "3");
  expect(get(l("scenario-cash"))).toHaveTextContent(formatPaise(returning ? 90_000 : 7_950, locale));
  open(l("reviewed-scope"));
  for (const [role, label] of Object.entries(places)) expect(get(l("reviewed-" + role))).toHaveTextContent(label);
  expect(get(l("reviewed-day"))).toHaveTextContent("2028-02-29");
  click(l("seller-check-open"));
  expect(get(l("seller-check-panel"))).toHaveAttribute("data-status", "noVerifiedPrice");
  click(l("delivery-check-open"));
  expect(get(l("delivery-check-panel"))).toHaveAttribute("data-status", "notVerified");
  for (const area of Object.values(places)) expect(get(l("delivery-check-panel"))).not.toHaveTextContent(area);
  click(l("delivery-check-close"));
  click(l("seller-check-close"));
  absent(l("receipt"));
}

test.each(locales)("%s known idea: exact scoped cash decision, explicitly fictional paid receipt and Hide", async locale => {
  const app = await launch(locale, "local");
  try {
    await enter(locale, "critique");
    plan(locale);
    expect(get(l("constraint"))).toHaveAttribute("data-binding", "neither");
    click(l("begin-practice"));
    absent(l("receipt"));
    click(l("handover-handedOver"));
    click(l("payment-digital"));
    click(l("next-receipt"));
    expect(get(l("decision-basis-outcome"))).toHaveAttribute("data-grade", "paidInPractice");
    expect(get(l("decision-basis-outcome"))).toHaveTextContent(decisionBasisCopy[locale].outcomes.paidInPractice);
    expect(get(l("decision-basis-evidence"))).toHaveAttribute("data-grade", "noneAdmitted");
    click(l("choose-revise"));
    expect(get(l("receipt"))).toHaveAttribute("data-chosen", "revise");
    const exact = get(l("receipt")).getAttribute("data-outcome-revision");
    const outcome = get(l("rehearsal-outcome")).textContent!;
    click(l("amounts-visibility"));
    expect(get(l("route"))).not.toHaveTextContent(tokens[locale].offer);
    expect(get(l("route"))).not.toHaveTextContent(formatPaise(7_950, locale));
    expect(get(l("masked-outcome"))).toHaveTextContent(outcome);
    absent(l("reviewed-deliver"), l("receipt"));
    click(l("amounts-visibility"));
    expect(get(l("receipt"))).toHaveAttribute("data-outcome-revision", exact);
    click(l("clear"));
    visible(l("adult"));
    absent(l("receipt"), l("authored-offer"));
    app.checkIO(true);
  } finally { app.restoreNavigator(); }
});

test.each(locales)("%s returning operator: cancellation distinct from unpaid; dated paper cash gap, no actual tender", async locale => {
  const app = await launch(locale, "local");
  try {
    await enter(locale, "operate");
    absent(l("skill"), l("hypotheses"));
    plan(locale, true);
    const revision = get(l("accepted")).getAttribute("data-case-revision");
    click(l("begin-practice"));
    click(l("handover-buyerCancelled"));
    absent(l("payment-digital"), l("payment-unpaid"));
    click(l("next-receipt"));
    expect(get(l("receipt"))).toHaveAttribute("data-reason", "buyerCancelled");
    expect(get(l("decision-basis-outcome"))).toHaveTextContent(decisionBasisCopy[locale].outcomes.cancelled);
    expect(get(l("decision-basis-cost"))).toHaveAttribute("data-grade", "notApplied");
    absent(l("choose-try"), l("choose-keepRunning"), l("timing-toggle"));
    click(l("edit"));
    absent(l("receipt"));
    click(l("review-offer"));
    expect(get(l("accepted"))).not.toHaveAttribute("data-case-revision", revision);
    click(l("begin-practice"));
    click(l("handover-handedOver"));
    click(l("payment-unpaid"));
    click(l("next-receipt"));
    expect(get(l("receipt"))).toHaveAttribute("data-reason", "collectionOpen");
    expect(get(l("decision-basis-outcome"))).toHaveTextContent(decisionBasisCopy[locale].outcomes.unsettled);
    click(l("timing-toggle"));
    num(locale, "timing-agreed", "700");
    click(l("timing-collection-none"));
    write(l("timing-outstandingDueDay"), "2028-07-22");
    click(l("timing-sameBatch"));
    write(l("timing-nextSpendDay"), "2028-07-20");
    click(l("timing-confirm-other"));
    num(locale, "timing-other", "1100");
    click(l("timing-review"));
    expect(get(l("timing-gap"))).toHaveTextContent(formatPaise(0, locale));
    click(l("second-day-toggle"));
    num(locale, "second-day-opening", "1100");
    num(locale, "second-day-later", "450");
    write(l("second-day-laterDay"), "2028-07-24");
    click(l("second-day-confirm"));
    click(l("second-day-review"));
    expect(get(l("second-day-peak-gap"))).toHaveTextContent(formatPaise(25_000, locale));
    expect(get(l("second-day-first-gap"))).toHaveTextContent("2028-07-24");
    expect(get(l("timing-gap"))).toHaveTextContent(formatPaise(0, locale));
    click(l("amounts-visibility"));
    absent(l("second-day-result"), l("receipt"));
    expect(get(l("route"))).not.toHaveTextContent(formatPaise(25_000, locale));
    visible(l("masked-outcome"));
    click(l("amounts-visibility"));
    expect(get(l("receipt"))).toHaveAttribute("data-reason", "collectionOpen");
    absent(l("second-day-toggle"));
    app.checkIO(true);
  } finally { app.restoreNavigator(); }
});

test.each(locales)("%s skill only: explicit reject, literal paper observation, pause/author, then deliberate fictional receipt", async locale => {
  const app = await launch(locale, "local");
  try {
    await enter(locale, "discover");
    expect(get(l("skill"))).toHaveValue("");
    write(l("skill"), tokens[locale].skill);
    click(l("hypothesis-none"));
    expect(get(l("offer"))).toHaveValue("");
    click(l("skill-observation-open"));
    expect(get(l("skill-observation-words"))).toHaveTextContent(tokens[locale].skill);
    expect(get(l("skill-observation-step"))).toHaveTextContent(skillObservationCopy[locale].steps.unknown);
    absent(l("receipt"), l("offer"), l("begin-practice"), l("scenario-cash"));
    click(l("skill-observation-pause"));
    expect(get(l("skill-observation"))).toHaveAttribute("data-status", "paused");
    absent(l("skill-observation-step"), l("receipt"));
    click(l("skill-observation-author"));
    expect(get(l("skill"))).toHaveValue(tokens[locale].skill);
    expect(get(l("offer"))).toHaveValue("");
    write(l("offer"), tokens[locale].offer);
    click(l("cash-noSpend"));
    click(l("review-offer"));
    expect(get(l("accepted"))).toHaveAttribute("data-intent", "discover");
    expect(get(l("scenario-cash"))).toHaveAttribute("data-cash-state", "noSpend");
    expect(get(l("accepted-capacity"))).toHaveAttribute("data-capacity", "unknown");
    expect(get(l("reviewed-deliver"))).toHaveAttribute("data-status", "unknown");
    absent(l("receipt"));
    click(l("begin-practice"));
    click(l("handover-unknown"));
    absent(l("payment-unpaid"));
    click(l("next-receipt"));
    expect(get(l("receipt"))).toHaveAttribute("data-reason", "handoverUnknown");
    expect(get(l("decision-basis-outcome"))).toHaveTextContent(decisionBasisCopy[locale].outcomes.unknownHandover);
    click(l("choose-pause"));
    expect(get(l("receipt"))).toHaveAttribute("data-chosen", "pause");
    fireEvent(window, new Event("pagehide"));
    visible(l("adult"));
    absent(l("receipt"), l("skill-observation"));
    app.checkIO(true);
  } finally { app.restoreNavigator(); }
});

const legacyQuestions = {
  en: ["Maaku appu akkarledu. Naa toli customer ela dorukutadu?", "We do not need a loan."],
  te: ["Loan అవసరం లేదు. Maa modati buyer ekkada dorukutaaru?", "నాకు loan వద్దు."],
  hi: ["Loan की ज़रूरत नहीं है। Hamare pehle buyers kahan milenge?", "मुझे loan नहीं चाहिए।"],
};
test.each(locales)("%s legacy Canvas only: actual App abstention, deliberate paper fallback and un-routed refusal", async locale => {
  const app = await launch(locale, "legacy");
  try {
    await screen.findByTestId(c("adult"), {}, { timeout: 6000 });
    await waitFor(() => app.checkIO(false));
    absent(l("route"));
    click(c("adult"));
    click(c("begin"));
    write(c("idea"), "Fictional pencil case repair");
    open(c("idea-context"));
    write(c("buyer"), "Fictional market shoppers");
    const questionPanel = get(c("question-panel")) as HTMLDetailsElement;
    await act(async () => {
      if (questionPanel.open) return;
      const toggled = new Promise<void>(resolve => questionPanel.addEventListener("toggle", () => resolve(), { once: true }));
      fireEvent.click(questionPanel.querySelector("summary")!);
      await toggled;
    });
    const raw = legacyQuestions[locale][0], second = legacyQuestions[locale][1], help = "question-paper-help-";
    write(c("question-input"), raw);
    click(c("question-check"));
    expect(get(c("question-result"))).toHaveAttribute("data-kind", "cannotAnswerOffline");
    expect(get(c("question-accepted")).textContent).toBe(raw);
    absent(c(help + "buyer"), c(help + "step"), c("question-follow"));
    click(c(help + "open"));
    absent(c(help + "step"));
    click(c(help + "buyer"));
    expect(get(c(help + "step"))).toHaveTextContent(questionPaperHelpCopy[locale].step);
    expect(get(c(help + "panel"))).not.toHaveTextContent(raw);
    absent(l("receipt"), c("trial"), c("question-follow"));
    click(c(help + "close"));
    write(c("question-input"), second);
    click(c("question-check"));
    expect(get(c("question-result"))).toHaveAttribute("data-kind", "cannotAnswerOffline");
    absent(c(help + "buyer"), c(help + "step"), c("question-follow"));
    write(c("question-input"), "Email: phase-one-test@example.invalid");
    click(c("question-check"));
    expect(get(c("question-error"))).toHaveAttribute("data-issue", "private");
    expect(get(c("question-input"))).toHaveValue("");
    absent(c(help + "open"), c("question-accepted"), l("route"));
    app.checkIO(false);
  } finally { app.restoreNavigator(); }
});

test("both founder flags unset: founder hash alone exposes neither private app route", async () => {
  const app = await launch("en", "default");
  try {
    // Resolve the shell, not just a transient lazy boundary.
    await screen.findByText(/SahayakAI/i, {}, { timeout: 6000 });
    absent(l("route"), l("adult"), c("adult"), "open-founder-canvas");
  } finally { app.restoreNavigator(); }
});
