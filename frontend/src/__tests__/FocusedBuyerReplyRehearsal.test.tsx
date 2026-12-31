import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import en from "../i18n/buyer-rehearsal/en.json";
import hi from "../i18n/buyer-rehearsal/hi.json";
import te from "../i18n/buyer-rehearsal/te.json";

const copy = { en, hi, te };
const get = (s: string) => screen.getByTestId("local-founder-" + s);
const absent = (s: string) => expect(screen.queryByTestId("local-founder-" + s)).toBeNull();
const click = (s: string) => fireEvent.click(get(s));
const roleplay = (s: string) => "reply-practice-" + s;
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function start(locale: keyof typeof copy, adultConfirmed = true) {
  const fetch = vi.fn(), records = vi.fn(), owner = vi.fn(), exit = vi.fn();
  const store = vi.spyOn(Storage.prototype, "setItem");
  vi.stubGlobal("fetch", fetch);
  render(<FounderLocalJourney initialLocale={locale} presentation="focused" adultConfirmed={adultConfirmed}
    onExit={exit} onOpenRecords={records} onOpenOwnerTask={owner} />);
  return { exit, safe: () => { for (const fn of [fetch, records, owner, store]) expect(fn).not.toHaveBeenCalled(); } };
}
test.each(["en", "te", "hi"] as const)("%s: rehearsing three hypothetical replies doesn't change a founder's stated buyer evidence", locale => {
  const { safe } = start(locale), c = copy[locale];
  click("mode-discover"); click("skill-cook"); click("skill-idea-0"); click("buyer-open");
  absent(roleplay("toggle")); click("buyer-hypothesis"); click("buyer-review");
  const original = get("buyer-result").textContent;
  expect(get(roleplay("toggle"))).toHaveAttribute("aria-expanded", "false");
  click(roleplay("toggle")); expect(screen.getByRole("group", { name: c.prompt })).toBeVisible();
  for (const type of ["praise", "difficulty", "works"] as const) {
    click(roleplay(type));
    expect(screen.getByRole("button", { name: c.replies[type][0] })).toHaveAttribute("aria-pressed", "true");
    expect(get(roleplay("result"))).toHaveTextContent(c.replies[type][1]);
    expect(get(roleplay("result"))).toHaveTextContent(c.replies[type][2]);
    expect(get("buyer-result")).toHaveTextContent(original!);
    expect(get("buyer-result")).toHaveAttribute("data-basis", "founderHypothesis");
    expect(get("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
    expect(within(screen.getByRole("group", { name: c.prompt })).getAllByRole("button", { pressed: true })).toHaveLength(1);
    for (const field of ["quantity", "businessCash", "customer-price", "receipt", "test-plan-handoff"]) absent(field);
  }
  click(roleplay("toggle")); absent(roleplay("result")); click(roleplay("toggle")); absent(roleplay("result"));
  click(roleplay("difficulty")); click("buyer-unknown"); absent(roleplay("toggle")); click("buyer-review");
  expect(get(roleplay("toggle"))).toHaveAttribute("aria-expanded", "false"); absent(roleplay("result"));
  safe();
});
test("critique works without selected skills, clears on edited offer, Close, Hide, step, language and Leave", () => {
  const { safe, exit } = start("en"); click("mode-critique");
  const write = (value: string) => fireEvent.change(get("offer"), { target: { value } });
  const practice = () => { click("buyer-review"); click(roleplay("toggle")); click(roleplay("difficulty")); };
  write("Fictional bag repair");click("buyer-open");practice();write("Fictional sock repair");absent(roleplay("result"));
  practice(); click("buyer-close"); absent(roleplay("toggle")); click("buyer-open"); practice();
  click("amounts-visibility"); absent(roleplay("result")); absent(roleplay("toggle")); click("amounts-visibility");
  if (screen.queryByTestId("local-founder-reply-practice-toggle") === null) click("buyer-review");
  expect(get(roleplay("toggle"))).toHaveAttribute("aria-expanded", "false");
  click(roleplay("toggle")); click(roleplay("works")); click("step-next"); absent(roleplay("result"));
  click("step-back"); absent(roleplay("result")); practice(); click("language-hi");
  absent(roleplay("toggle")); absent(roleplay("result")); click("language-switch-stay");
  expect(get(roleplay("toggle"))).toHaveAttribute("aria-expanded", "false");
  click(roleplay("toggle")); click(roleplay("works")); click("language-hi"); click("language-switch-clear");
  absent(roleplay("toggle")); click("adult"); click("mode-critique"); write("दूसरा काम");
  click("buyer-open"); practice(); click("exit"); expect(exit).toHaveBeenCalledOnce(); absent(roleplay("result"));safe();
});
test("no rehearsal is introduced into an unconfirmed adult or existing operator flow", () => {
  const { safe } = start("en",false); absent(roleplay("toggle")); click("adult"); click("mode-operate");
  click("private-one-order"); fireEvent.change(get("offer"),{target:{value:"Fictional repair"}});
  click("buyer-open");click("buyer-review"); expect(get("buyer-result")).toBeInTheDocument();
  absent(roleplay("toggle"));safe();
});
