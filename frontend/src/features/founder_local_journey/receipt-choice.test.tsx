import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "./index";
import { journeyCopy } from "./copy";

const id = (name: string) => "local-founder-" + name;
const get = (name: string) => screen.getByTestId(id(name));
const click = (name: string) => fireEvent.click(get(name));
const write = (name: string, value: string) => fireEvent.change(get(name), { target: { value } });
const standard = ["try", "revise", "decline", "notYet", "pause"] as const;
const cases = (["en", "te", "hi"] as const).flatMap(locale =>
  (["discover", "critique", "operate"] as const).flatMap(mode =>
    ([
      ["notHandedOver", null, "handoverMissed", "revise"],
      ["unknown", null, "handoverUnknown", "notYet"],
      ["handedOver", "unpaid", "collectionOpen", "notYet"],
    ] as const).map(([handover, payment, reason, suggestion]) => ({ locale, mode, handover, payment, reason, suggestion }))));

afterEach(cleanup);

test.each(cases)("$locale / $mode / $reason: only returning operators can keep running", ({ locale, mode, handover, payment, reason, suggestion }) => {
  render(<FounderLocalJourney initialLocale={locale} onExit={vi.fn()} />);
  click("adult");
  click("mode-" + mode);
  write("offer", "Fictional basket repair");
  write("unit", "basket");
  write("quantity", "2");
  write("availableMinutes", "60");
  write("minutesPerUnit", "20");
  for (const role of ["work", "sell", "deliver"]) write(role, "Fictional " + role + " area");
  click("source-not-applicable");
  click("cash-estimate");
  write("unitCost", "51.33");
  write("businessCash", "142.71");
  click("terms-noOther");
  click("review-offer");
  click("begin-practice");
  click("handover-" + handover);
  if (payment) click("payment-" + payment);
  click("next-receipt");

  const receipt = get("receipt"), c = journeyCopy[locale];
  expect(receipt).toHaveAttribute("data-reason", reason);
  expect(receipt).toHaveAttribute("data-suggested", suggestion);
  expect(receipt).not.toHaveAttribute("data-chosen");
  expect(get("rehearsal-outcome")).toHaveTextContent(c.handovers[handover]);
  if (payment) expect(get("rehearsal-outcome")).toHaveTextContent(c.payments[payment]);
  const actual = screen.getAllByRole("button")
    .map(el => el.getAttribute("data-testid"))
    .filter(name => name?.startsWith(id("choose-")));
  const expected = [...standard, ...(mode === "operate" ? ["keepRunning"] : [])];
  expect(actual).toEqual(expected.map(value => id("choose-" + value)));
  if (mode === "operate") {
    expect(screen.getByRole("button", { name: c.decisions.keepRunning })).toBe(get("choose-keepRunning"));
    click("choose-keepRunning");
    expect(receipt).toHaveAttribute("data-chosen", "keepRunning");
  } else {
    expect(screen.queryByRole("button", { name: c.decisions.keepRunning })).not.toBeInTheDocument();
    expect(receipt).not.toHaveTextContent(c.decisions.keepRunning);
  }
  for (const choice of ["pause", "revise"] as const) {
    expect(screen.getByRole("button", { name: c.decisions[choice] })).toBe(get("choose-" + choice));
    click("choose-" + choice);
    expect(get("choose-" + choice)).toHaveAttribute("aria-pressed", "true");
    expect(receipt).toHaveAttribute("data-chosen", choice);
  }
});
