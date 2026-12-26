import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { closeCopy } from "./operating-order-close-copy";
import { amounts, checkClose, rupees } from "./operating-order-close-model";
import type { CanvasLocale } from "./model";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const get = (k: string) => screen.getByTestId("founder-canvas-" + k);
const find = (k: string) => screen.queryByTestId("founder-canvas-" + k);
const click = (k: string) => fireEvent.click(get(k));
const choose = (k: string, value: string) => fireEvent.change(get(k), { target: { value } });
const missing = (k: string) => expect(find(k)).not.toBeInTheDocument();
const sample = (k: string) => "order-close-" + k;
const noop = () => {};
const fixture = {
  en: ["Try a lamp repair service", "Rehearse the workshop steps", "Set out the lamp", "Check the switch", "Return the lamp"],
  te: ["దీపాలు బాగు చేయాలి", "పని ఎలా చేస్తానో చూసుకుంటాను", "దీపం సిద్ధం చేస్తాను", "స్విచ్ చూస్తాను", "దీపం తిరిగి ఇస్తాను"],
  hi: ["लैंप ठीक करने का काम", "काम के चरण आज़माऊँगा", "लैंप तैयार करूँगा", "स्विच जाँचूँगा", "लैंप वापस दूँगा"],
} as const;
function start(locale: CanvasLocale = "en") {
  const ui = render(<FounderCanvasView locale={locale} hideAmounts={false} onExit={noop} />);
  click("adult"); click("begin"); choose("idea",fixture[locale][0]); click("next-trial");
  choose("trial",fixture[locale][1]); click("next-operating"); return ui;
}
function author(locale: CanvasLocale = "en", mask = 7) {
  (["prepare","do","handover"] as const).forEach((k,i) => { if (mask & (1 << i)) choose("operating-" + k, fixture[locale][i+2]); });
}
function select(k: string,v: string) { choose(sample(k),v); }
function mixed() {
  click(sample("entry")); select("stage","handed"); select("split","mixed");
  select("count","3500"); click(sample("check")); expect(get(sample("difference"))).toHaveTextContent("−₹5");
}
test.each(["en","te","hi"] as const)("typed review → optional practice → plan in %s", locale => {
  const fetch = vi.spyOn(globalThis,"fetch");
  const storage = vi.spyOn(Storage.prototype,"setItem");
  start(locale); const c = closeCopy[locale];
  author(locale); missing(sample("entry")); click("operating-review");
  expect(get(sample("entry"))).toHaveAccessibleName(c.entry); missing(sample("panel"));
  click(sample("entry")); expect(screen.getByRole("heading",{name:c.title})).toHaveFocus();
  expect(get(sample("stage"))).toHaveAccessibleName(c.handover); expect(get(sample("stage"))).toHaveValue("");
  for (const k of ["terms","split","count","check","result"]) missing(sample(k));
  for (const words of fixture[locale]) expect(get(sample("panel"))).not.toHaveTextContent(words);
  for (const [s,message] of [["pending",c.waiting],["cancelled",c.stopped]]) {
    select("stage",s); missing(sample("split")); missing(sample("result")); click(sample("check"));
    expect(get(sample("result"))).toHaveTextContent(message); missing(sample("received")); missing(sample("sale"));
  }
  select("stage","handed"); expect(get(sample("split"))).toHaveValue("");
  click(sample("check")); expect(get(sample("result"))).toHaveTextContent(c.needSplit); missing(sample("received"));
  select("split","mixed"); expect(get(sample("count"))).toHaveValue(""); missing(sample("result"));
  click(sample("check")); expect(get(sample("sale"))).toHaveTextContent("₹100");
  for (const [k,amount] of [["received","₹70"],["cash","₹40"],["digital","₹30"],["unpaid","₹30"],["expected","₹40"]])
    expect(get(sample(k)).textContent).toBe(amount);
  expect(get(sample("counted")).textContent).toBe(c.unknown);
  expect(get(sample("difference")).textContent).toBe(c.noCount);
  for (const [n,difference] of [["0","−₹40"],["3500","−₹5"],["3999","−₹0.01"],["4000","₹0"],["4001","₹0.01"]]) {
    select("count",n); missing(sample("result")); click(sample("check"));
    expect(get(sample("difference")).textContent).toBe(difference);
    expect(get(sample("result"))).toHaveTextContent(n === "4000" ? c.match : c.recount);
  }
  select("split","digital"); expect(get(sample("count"))).toHaveValue("");
  select("count","0"); click(sample("check")); expect(get(sample("expected")).textContent).toBe("₹0");
  expect(get(sample("received")).textContent).toBe("₹100"); expect(get(sample("difference")).textContent).toBe("₹0");
  select("split","unpaid"); missing(sample("result")); select("count","0"); click(sample("check"));
  expect(get(sample("sale")).textContent).toBe("₹100"); expect(get(sample("received")).textContent).toBe("₹0");
  expect(get(sample("unpaid")).textContent).toBe("₹100"); expect(get(sample("expected")).textContent).toBe("₹0");
  select("stage","cancelled"); select("stage","handed"); missing(sample("result")); expect(get(sample("split"))).toHaveValue("");
  for (const el of get(sample("panel")).querySelectorAll("button,select")) expect(el).toHaveClass("min-h-[48px]","min-w-[48px]");
  click(sample("leave")); expect(get(sample("entry"))).toHaveFocus(); missing(sample("panel"));
  expect(get("operating-result-handover").textContent).toBe(fixture[locale][4]);
  click(sample("entry")); expect(get(sample("stage"))).toHaveValue(""); missing(sample("result"));
  click("operating-back"); missing(sample("entry")); click("next-review");
  expect(get("plan-review-operating-status")).toHaveAttribute("data-status","self_reviewed");
  expect(get("plan-review-cost-status")).toHaveAttribute("data-status","notStarted");
  expect(get("plan-review-next")).toHaveAttribute("data-next","pickBuyer");
  click("plan-review-operating"); missing(sample("panel"));
  expect(get("operating-result-handover").textContent).toBe(fixture[locale][4]); click(sample("entry"));
  expect(get(sample("stage"))).toHaveValue(""); expect(fetch).not.toHaveBeenCalled(); expect(storage).not.toHaveBeenCalled();
});

test.each([0,1,2,3,4,5,6])("partial reviewed plan (step mask %i) never enables close practice", mask => {
  start(); author("en",mask);
  if (mask === 0) {
    click("operating-details"); choose("operating-interruption","The bench is busy");
    choose("operating-response","Try a free bench");
  }
  click("operating-review"); expect(get("operating-result")).toHaveAttribute("data-status","self_reviewed");
  missing(sample("entry"));
});
test("edit, undo, collapse and change of parent scope cannot revive an old count", () => {
  start(); author(); click("operating-review"); mixed();
  select("count","4000"); select("count","3500"); missing(sample("result")); click(sample("check"));
  click(sample("entry")); missing(sample("panel")); click(sample("entry")); expect(get(sample("stage"))).toHaveValue("");
  select("stage","handed"); select("split","mixed"); select("count","3500"); click(sample("check"));
  click("operating-edit"); missing(sample("entry"));
  expect(get("operating-prepare")).toHaveFocus(); choose("operating-handover","Bring the lamp back"); choose("operating-handover",fixture.en[4]);
  click("operating-review"); missing(sample("panel")); mixed(); click("operating-back");
  choose("trial","Try another workflow"); choose("trial",fixture.en[1]); click("next-operating");
  missing("operating-result"); missing(sample("entry"));
});
test.each(["mask","reset","pagehide","unmount"] as const)("%s erases practice without revival", action => {
  const ui = start(); author(); click("operating-review"); mixed();
  if (action === "mask") {
    ui.rerender(<FounderCanvasView locale="en" hideAmounts onExit={noop} />);
    missing(sample("entry")); missing("next-operating");
    ui.rerender(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />);
    click("next-operating"); missing("operating-result"); missing(sample("entry"));
  } else {
    if (action === "pagehide") fireEvent(window,new Event("pagehide"));
    else if (action === "reset") click("reset");
    else { ui.unmount(); render(<FounderCanvasView locale="en" hideAmounts={false} onExit={noop} />); }
    missing(sample("entry")); expect(get("adult")).not.toBeChecked();
  }
});
test("integer paise: incomplete/invalid splits are never compared; explicit zero is known", () => {
  for (const split of [
    {cash:4000,digital:3000,unpaid:2999}, {cash:4000,digital:3001,unpaid:3000}, {cash:-1,digital:10001,unpaid:0},
    {cash:4000.1,digital:2999.9,unpaid:3000}, {cash:Number.MAX_SAFE_INTEGER,digital:1,unpaid:0},
  ]) expect(checkClose("handed",split,4000)).toEqual({kind:"invalidSplit"});
  for (const count of [-1,35.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1])
    expect(checkClose("handed",amounts.mixed,count)).toEqual({kind:"invalidCount"});
  for (const h of ["pending","cancelled"] as const) expect(checkClose(h,amounts.mixed,0)).toEqual({kind:"noHandover",handover:h});
  expect(checkClose("handed",null,0)).toEqual({kind:"noSplit"});
  expect(checkClose("handed",amounts.mixed,null)).toMatchObject({count:null,difference:null});
  expect(checkClose("handed",amounts.mixed,0)).toMatchObject({count:0,difference:-4000});
  expect(rupees(Number.MAX_SAFE_INTEGER)).toBe("₹90071992547409.91");
});
