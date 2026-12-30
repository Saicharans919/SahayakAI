import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import { buyerCopy } from "../features/founder_local_journey/copy";
const id = (s: string) => "local-founder-" + s;
const el = (s: string) => screen.getByTestId(id(s));
const absent = (s: string) => expect(screen.queryByTestId(id(s))).toBeNull();
const click = (s: string) => fireEvent.click(el(s));
const write = (s: string, value: string) => fireEvent.change(el(s), {target:{value}});
const retain = (s: string) => {
  const button = el(s), key = Object.keys(button).find(k => k.startsWith("__reactProps$"))!;
  return (button as unknown as Record<string, { onClick: () => void }>)[key].onClick;
};
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function mount(locale: "en"|"te"|"hi" = "en", adultConfirmed = true) {
  const fetch = vi.fn(), open = vi.fn(), records = vi.fn(), exit = vi.fn(), storage = vi.spyOn(Storage.prototype, "setItem");
  vi.stubGlobal("fetch", fetch);
  render(<FounderLocalJourney initialLocale={locale} adultConfirmed={adultConfirmed}
    presentation="focused" onExit={exit} onOpenOwnerTask={open} onOpenRecords={records} />);
  return () => { for(const spied of [fetch, open, records, exit, storage]) expect(spied).not.toHaveBeenCalled(); };
}
const examples = [
  ["en", "What do you usually eat for lunch", "pickup time", "How do you handle this need now", "what's inconvenient about the bag"],
  ["te", "సాధారణంగా ఏం తింటారు", "తీసుకునే సమయం", "ఈ అవసరాన్ని ఇప్పుడెలా తీర్చుకుంటున్నారు", "సంచితో ఏం ఇబ్బంది"],
  ["hi", "आम तौर पर क्या खाते हैं", "लेने का समय", "अभी यह ज़रूरत कैसे पूरी करते हैं", "थैले में क्या परेशानी"],
] as const;
test.each(examples)("%s: deliberate lunch choice offers a practical buyer question and change criterion without spending", (locale, question, criterion, fallback, bagQuestion) => {
  const safe = mount(locale);
  click("mode-discover"); click("skill-cook"); click("skill-idea-0");
  const lunchText = (el("offer") as HTMLTextAreaElement).value;
  click("buyer-open"); click("buyer-hypothesis"); click("buyer-review");
  expect(el("buyer-result")).toHaveTextContent(question);
  expect(el("buyer-change-criterion")).toHaveTextContent(criterion);
  expect(el("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
  for (const f of ["quantity", "availableMinutes", "businessCash", "review-offer"]) absent(f);
  const oldReview = retain("buyer-review"), oldSelect = retain("skill-idea-0");
  // Wording typed by the founder, even matching a previous suggestion, is not a suggestion click.
  write("offer", "Synthetic authored trial"); write("offer", lunchText);
  oldReview(); oldSelect(); absent("buyer-result");
  click("buyer-review");
  expect(el("buyer-result")).toHaveTextContent(fallback);
  expect(el("buyer-result")).not.toHaveTextContent(question);
  click("skill-sew"); click("skill-idea-1"); click("buyer-review");
  expect(el("buyer-result")).toHaveTextContent(bagQuestion);
  expect(el("buyer-result")).not.toHaveTextContent(question);
  safe();
});
test.each(["en","te","hi"] as const)("%s: unknown skill remains an observation, not batch or spending", locale => {
  const safe = mount(locale); click("mode-discover"); click("no-skill-observation-open");
  expect(el("skill-observation")).toBeVisible();
  for (const f of ["buyer-change-criterion","quantity","availableMinutes","businessCash","review-offer"]) absent(f);
  safe();
});
test("hide and consented language switch retire old interactions and don't carry the selected idea to another language", () => {
  const safe = mount(); click("mode-discover"); click("skill-cook"); click("skill-idea-0");
  click("buyer-open"); const review = retain("buyer-review"), choose = retain("skill-idea-1");
  click("amounts-visibility"); review(); choose(); absent("buyer-result"); absent("offer");
  click("amounts-visibility"); absent("buyer-result"); review(); absent("buyer-result");
  click("buyer-review"); expect(el("buyer-result")).toHaveTextContent("What do you usually eat for lunch");
  click("language-hi"); expect(el("language-switch")).toBeVisible();
  click("language-switch-clear"); absent("buyer-result"); review(); choose(); absent("offer");
  click("adult"); click("mode-discover"); expect(el("offer")).toHaveValue("");
  absent("early-buyer-inquiry"); absent("buyer-result"); absent("buyer-change-criterion"); safe();
});
test("existing business retains its private order review, not selected-idea prompt", () => {
  const safe = mount(); click("mode-operate"); click("private-one-order"); write("offer","Repair a fictional bag");
  click("step-next"); expect(el("quantity")).toBeVisible(); absent("buyer-change-criterion"); safe();
});
test("unconfirmed adult gets no customer-discovery output", () => {
  const safe = mount("en",false); expect(el("adult")).toBeVisible(); absent("buyer-result"); absent("buyer-change-criterion"); safe();
});

test.each(examples)("%s: contextual question complements five distinct reviewed evidence-basis actions", (locale, question) => {
  const safe = mount(locale); click("mode-discover"); click("skill-cook"); click("skill-idea-0"); click("buyer-open");
  const distinct = new Set<string>();
  const expectBasis = (key: keyof typeof buyerCopy.en.checks) => {
    click("buyer-review");
    expect(el("buyer-result")).toHaveTextContent(question);
    const action = el("buyer-basis-next");
    expect(action).toBeVisible();
    expect(action).toHaveTextContent(buyerCopy[locale].checks[key]);
    expect(el("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
    distinct.add(action.textContent!);
  };
  click("buyer-unknown"); expectBasis("noticeOneRepeatedTask");
  click("buyer-hypothesis"); expectBasis("compareTwoUsesOfSameAbility");
  click("buyer-observed"); click("buyer-repeatedQuestion"); expectBasis("compareOneAbilityToRepeatedQuestion");
  click("buyer-existingWorkaround"); expectBasis("findOneStepAbilityCouldSimplify");
  click("buyer-directFeedback"); expectBasis("compareOneAbilityToObservedConcern");
  expect(distinct.size).toBe(5); safe();
});
