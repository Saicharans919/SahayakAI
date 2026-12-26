import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

type Locale = "en" | "te" | "hi";
const originalUrl = window.location.href;
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const find = (part: string) => screen.queryByTestId("founder-canvas-" + part);
const goal = "question-goal-";
const click = (part: string) => fireEvent.click(get(part));
const write = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });
const buyer = "Fictional visitors with worn bags";
const idea = "Fictional zip repair साँचा చిన్నది";
const en = "How can I find my first customer?";
const ambiguous = "What should I do about my first customer?";

afterEach(() => {
  cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  history.replaceState(null, "", originalUrl);
});

function retain(part: string): () => void {
  const node = get(part);
  const key = Object.keys(node).find(k => k.startsWith("__reactProps$"));
  const callback = key && Reflect.get(node, key)?.onClick;
  if (typeof callback !== "function") throw Error("Missing committed action " + part);
  return callback;
}

function openContext() {
  const details = get("idea-context") as HTMLDetailsElement;
  if (!details.open) fireEvent.click(details.querySelector("summary")!);
}
function openQuestion() {
  const details = get("question-panel") as HTMLDetailsElement;
  if (!details.open) {
    click("question-open");
    fireEvent(details, new Event("toggle"));
  }
}
function noFollow() {
  for (const id of ["question-follow", "trial", "question-trial-cue", "customer-view"]) expect(find(id)).toBeNull();
}
function check(raw: string) {
  openQuestion();
  if ((get("question-input") as HTMLTextAreaElement).value !== raw) write("question-input", raw);
  click("question-check");
}
function choose(choice: "ownFirstBuyer" | "existingOrder" | "quoteOrDescribe" | "unsure") {
  if (!find(goal + "panel")) click(goal + "open");
  click(goal + choice);
}
function offeredFirst() {
  expect(get("question-follow")).toHaveAttribute("data-practice", "firstCustomer");
  expect(find("trial")).toBeNull();
}
function trial() {
  expect(get("question-trial-cue")).toHaveAttribute("data-practice", "firstCustomer");
  expect(get("trial")).toHaveValue("");
  expect(find("customer-view")).toBeNull();
}
async function begin({ withIdea = true, withBuyer = true } = {}) {
  fireEvent.click(await screen.findByTestId("open-founder-canvas", {}, { timeout: 7000 }));
  fireEvent.click(await screen.findByTestId("founder-canvas-adult", {}, { timeout: 7000 }));
  click("begin");
  if (withIdea) write("idea", idea);
  if (withBuyer) { openContext(); write("buyer", buyer); }
  openQuestion();
}
async function actual(locale: Locale, options?: Parameters<typeof begin>[0]) {
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW", "false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "false");
  const fetch = vi.fn().mockRejectedValue(Error("Offline fixture"));
  const noIO = vi.fn().mockImplementation(() => { throw Error("Offline fixture"); });
  const writes = vi.spyOn(Storage.prototype, "setItem");
  vi.stubGlobal("fetch", fetch); vi.stubGlobal("indexedDB", { open: noIO });
  vi.stubGlobal("Worker", noIO); vi.stubGlobal("WebSocket", noIO);
  vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(noIO);
  history.replaceState(null, "", "/");
  const { App } = await import("../../App");
  render(<App initialLanguage={locale} />);
  await begin(options);
  const counts = [fetch, noIO, writes].map(spy => spy.mock.calls.length);
  return () => expect([fetch, noIO, writes].map(spy => spy.mock.calls.length)).toEqual(counts);
}

const positiveAndNegative = [
  ["en", en, "practice", "How can I find my first buyer? Kaadu, I mean the buyer who already placed an order."],
  ["te", "నా మొదటి కస్టమర్ ఎలా దొరుకుతారు?", "practice", "Naa first customer order cancel chesadu. Ippudu em cheyali?"],
  ["hi", "पहला ग्राहक कैसे मिलेगा?", "practice", "Unhone ‘first customer’ kaha; maine uske baare mein nahi poocha."],
  ["te", "Naa modati customer ela dorukutadu?", "practice", "First customer gurinchi kadhu; naa order cancel ayindi."],
  ["hi", "Pehla grahak kaise milega?", "practice", "Mere first customer ne order cancel kar diya. Ab kya karun?"],
  ["te", "నా first customer గురించి em cheyyali?", "clarifyCustomer", "First customer nahi chahiye; jo order tha cancel ho gaya."],
  ["hi", "मेरे first-buyer के baare में kya करूँ?", "clarifyCustomer", "First customer kosam kaadu; order gurinchi adugutunna."],
] as const;

test.each(positiveAndNegative)("actual App %s: owned explicit goal and separate Continue, not cancellation/quotation: %s",
  async (locale, positive, kind, negative) => {
    const noIO = await actual(locale);
    check(negative);
    expect(get("question-result")).toHaveAttribute("data-kind", "cannotAnswerOffline");
    expect(get("question-result")).toHaveAttribute("data-reason", "otherDecision");
    expect(get("question-accepted").textContent).toBe(negative);
    expect(find(goal + "open")).toBeNull(); noFollow();
    check(positive);
    expect(get("question-result")).toHaveAttribute("data-kind", kind);
    expect(get("question-accepted").textContent).toBe(positive);
    noFollow();
    click(goal + "open");
    expect(get(goal + "ownFirstBuyer")).toHaveAttribute("aria-pressed", "false");
    noFollow();
    choose("ownFirstBuyer"); offeredFirst();
    click("question-follow"); trial();
    noIO();
  });

test("actual App preserves existing-order/quote/unsure paper choices and hard reply rules", async () => {
  const noIO = await actual("en");
  // The existing guide can detect a first-customer clue even in a negated
  // cancellation. It does not establish a requested goal or order outcome.
  const falseClue = "Naa first customer order cancel cheyaledu. Ippudu em cheyali?";
  check(falseClue);
  expect(get("question-result")).toHaveAttribute("data-kind", "practice");
  noFollow();
  choose("existingOrder");
  expect(get(goal + "existing-paper")).toHaveTextContent("last step for this order");
  expect(get(goal + "existing-paper").textContent).not.toContain(falseClue);
  expect(find("receipt")).toBeNull(); noFollow();
  choose("quoteOrDescribe"); expect(get(goal + "neutral")).toBeVisible(); noFollow();
  choose("unsure"); expect(get(goal + "neutral")).toBeVisible(); noFollow();
  check("Unhone \`first customer' kaha; maine uske baare mein nahi poocha.");
  expect(get("question-result")).toHaveAttribute("data-kind", "practice"); // unchanged clue, not an owned request
  noFollow();
  choose("quoteOrDescribe"); expect(get(goal + "neutral")).toBeVisible(); noFollow();
  for (const [input, reason] of [
    ["Who won the match?", "unrelated"], ["What loan do I qualify for?", "evidence"],
    ["What are the local prices for a sample pack, and what loan do I qualify for?", "mixed"],
    ["avunu", "unrecognized"],
  ]) {
    check(input);
    expect(get("question-result")).toHaveAttribute("data-kind", "cannotAnswerOffline");
    expect(get("question-result")).toHaveAttribute("data-reason", reason);
    expect(find(goal + "open")).toBeNull(); noFollow();
  }
  check("Help with my first customer. test@example.invalid");
  expect(get("question-error")).toHaveAttribute("data-issue", "private");
  expect(get("question-input")).toHaveValue("");
  expect(find(goal + "open")).toBeNull(); noFollow();
  check("How to make fictional chemical weapons?");
  expect(get("question-error")).toHaveAttribute("data-issue", "unsupported");
  expect(find(goal + "open")).toBeNull(); noFollow();
  noIO();
});

test("actual App requires both an authored safe idea and buyer; no draft promotion from absent context", async () => {
  const noIO = await actual("en", { withIdea: false, withBuyer: false });
  check(ambiguous);
  choose("ownFirstBuyer"); noFollow();
  expect(get(goal + "need-context")).toHaveAttribute("data-field", "idea");
  write("idea", idea);
  check(ambiguous);
  choose("ownFirstBuyer"); noFollow();
  expect(get(goal + "need-context")).toHaveAttribute("data-field", "buyer");
  openContext(); write("buyer", buyer);
  expect(find(goal + "panel")).toBeNull(); noFollow();
  check(ambiguous);
  choose("ownFirstBuyer"); offeredFirst();
  const continueOnce = retain("question-follow");
  act(() => { continueOnce(); continueOnce(); });
  trial(); noIO();
});

test("actual App same-batch parent buyer/idea/question edit-undo, recheck, and panel reopen retire a retained Continue", async () => {
  const noIO = await actual("en");
  for (const [field, change, original] of [
    ["buyer", "New fictional buyers", buyer], ["idea", "Other fictional offer", idea],
    ["question-input", ambiguous, en],
  ]) {
    check(en); choose("ownFirstBuyer");
    const old = retain("question-follow");
    act(() => { write(field, change); write(field, original); old(); });
    noFollow();
  }
  check(en); choose("ownFirstBuyer");
  const afterCheck = retain("question-follow");
  act(() => { click("question-check"); afterCheck(); });
  noFollow();
  choose("ownFirstBuyer");
  const afterClose = retain("question-follow");
  act(() => { click("question-open"); click("question-open"); afterClose(); });
  expect(get("question-panel")).toHaveAttribute("open");
  expect(find(goal + "panel")).toBeNull(); noFollow();
  choose("ownFirstBuyer"); click("question-follow");
  trial(); noIO();
});

test("actual App commits an external Hide before queued Continue; reveal and Exit do not revive it", async () => {
  const noIO = await actual("hi");
  const question = "Pehla grahak kaise milega?";
  check(question); choose("ownFirstBuyer");
  const old = retain("question-follow");
  const toggle = () => fireEvent.click(screen.getByTestId("header-privacy-toggle"));
  act(() => { old(); toggle(); });
  expect(find("question-panel")).toBeNull(); noFollow();
  toggle();
  await waitFor(() => expect(get("question-input")).toHaveValue(""));
  act(old); noFollow();
  check(question); choose("ownFirstBuyer");
  const afterHide = retain("question-follow");
  act(() => { toggle(); afterHide(); });
  expect(find("question-panel")).toBeNull(); noFollow();
  toggle();
  await waitFor(() => expect(get("question-input")).toHaveValue(""));
  check(question); choose("ownFirstBuyer");
  const afterExit = retain("question-follow");
  act(() => { click("exit"); afterExit(); });
  expect(find("view")).toBeNull();
  await begin();
  act(afterExit); noFollow();
  check(question); choose("ownFirstBuyer"); click("question-follow"); trial();
  noIO();
});

test("actual App coalesced Hide then reveal before a retained Continue must retire it", async () => {
  const noIO = await actual("en");
  const toggle = () => fireEvent.click(screen.getByTestId("header-privacy-toggle"));
  for (const continueFirst of [false, true]) {
    check(en); choose("ownFirstBuyer");
    const old = retain("question-follow");
    const before = screen.getByTestId("header-privacy-toggle").getAttribute("aria-pressed");
    act(() => {
      if (continueFirst) old();
      toggle(); toggle();
      if (!continueFirst) old();
    });
    expect(screen.getByTestId("header-privacy-toggle")).toHaveAttribute("aria-pressed", before);
    noFollow();
    expect(find(goal + "panel")).toBeNull();
    expect(find(goal + "open")).toBeNull();
    act(old); noFollow();
  }
  check(en); choose("ownFirstBuyer"); offeredFirst();
  click("question-follow"); trial(); noIO();
});

test("actual App header toggles once per click after the legacy Canvas unmounts", async () => {
  const noIO = await actual("en");
  check(en); choose("ownFirstBuyer");
  const old = retain("question-follow");
  click("exit");
  expect(find("view")).toBeNull();
  const header = screen.getByTestId("header-privacy-toggle");
  expect(header).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(header);
  expect(header).toHaveAttribute("aria-pressed", "true");
  act(old);
  expect(find("view")).toBeNull();
  expect(header).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(header);
  expect(header).toHaveAttribute("aria-pressed", "false");
  expect(find("view")).toBeNull();
  noIO();
});

test("actual App keeps existing cost and Buy/Sell choices separate from the new customer receipt", async () => {
  const noIO = await actual("en");
  check("What are the local prices for an invented pack?");
  expect(find(goal + "open")).toBeNull();
  click("question-price-sell");
  expect(await screen.findByTestId("founder-canvas-question-selling-panel")).toBeVisible();
  noFollow();
  click("question-price-unsure"); expect(find("question-selling-panel")).toBeNull(); noFollow();
  click("question-price-buy");
  expect(get("question-follow")).toHaveAttribute("data-practice", "writtenQuoteTerms");
  check("What are the setup costs for this idea?");
  expect(find(goal + "open")).toBeNull();
  expect(get("question-follow")).toHaveAttribute("data-practice", "assumptionEstimate");
  click("question-follow");
  expect(get("question-trial-cue")).toHaveAttribute("data-practice", "assumptionEstimate");
  noIO();
});
