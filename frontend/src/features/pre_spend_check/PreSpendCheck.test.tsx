import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PreSpendCheck, type PreSpendCheckProps } from "./PreSpendCheck";
import { preSpendCopy, reportCopy } from "./copy";
import { preSpendQuestion, reviewCheckReport } from "./model";
import { buildFounderCase } from "../founder_local_journey/case-packet";

function current(): PreSpendCheckProps {
  const packet = buildFounderCase({ caseRevision: 3, intent: "critique", offer: "Mend fabric bags",
    places: { work: { state: "founderStated", label: "Needle Lane" },
      sell: { state: "founderStated", label: "Market Town" }, source: { state: "unknown" },
      deliver: { state: "founderStated", label: "Parcel Town" } },
    quantity: null, unit: "", asOf: "2027-01-11", cashChoice: "noSpend", costTerms: "partial" });
  if (!packet.ok) throw new Error("Invalid fictional case");
  const p = packet.packet;
  return { locale: "en", activity: p.offer, work: p.places.work, asOf: p.asOf,
    reviewIdentity: Object.freeze({}), caseRevision: p.caseRevision, currentRevision: p.caseRevision, displayRevision: 0 };
}
afterEach(cleanup);

describe("optional, founder-scoped paper question", () => {
  it.each(["en", "te", "hi"] as const)("uses the founder's scoped words only after explicit choice in %s", locale => {
    const p = current(), c = preSpendCopy[locale];
    render(<PreSpendCheck {...p} locale={locale} />);
    expect(screen.queryByText(/Mend fabric bags/u)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: c.topic }));
    expect(screen.getByText(c.dated(p.activity, "Needle Lane", "2027-01-11"))).toBeInTheDocument();
    expect(screen.getByText(c.notVerified, { exact: false })).toBeInTheDocument();
    expect(screen.queryByText(/Market Town|Parcel Town/u)).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: c.close }));
    expect(screen.queryByText(/Mend fabric bags/u)).toBeNull();
  });
  it("reveals the missing work area without asking about permission at another location", () => {
    render(<PreSpendCheck {...current()} work={{ state: "unknown" }} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText(preSpendCopy.en.areaQuestion("Mend fabric bags"))).toBeInTheDocument();
    expect(screen.getByText(preSpendCopy.en.workMissing)).toBeInTheDocument();
    expect(screen.queryByText(/Needle Lane|Market Town|Parcel Town/u)).toBeNull();
  });
  it("does not treat not-applicable as known, missing, or universal permission", () => {
    render(<PreSpendCheck {...current()} work={{ state: "notApplicable" }} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText(preSpendCopy.en.noAreaQuestion("Mend fabric bags"))).toBeInTheDocument();
    expect(screen.queryByText(preSpendCopy.en.workMissing)).toBeNull();
  });
  it("asks conditionally with no current-rule or current-day inference if date is unknown", () => {
    render(<PreSpendCheck {...current()} asOf={{ state: "unknown" }} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText(preSpendCopy.en.undated("Mend fabric bags", "Needle Lane"))).toBeInTheDocument();
  });
  it("suppresses stale and malformed projections", () => {
    const p = current();
    expect(preSpendQuestion({ ...p, currentRevision: 99 })).toBeNull();
    expect(preSpendQuestion({ ...p, caseRevision: -1, currentRevision: -1 })).toBeNull();
    expect(preSpendQuestion({ ...p, displayRevision: Number.NaN })).toBeNull();
    expect(preSpendQuestion({ ...p, work: { state: "founderStated", label: "https://invalid.test" } })).toBeNull();
    expect(preSpendQuestion({ ...p, asOf: { state: "founderStated", localDay: "2027-02-30" } })).toBeNull();
    expect(preSpendQuestion({ ...p, asOf: { state: "founderStated", localDay: "" } })).toBeNull();
  });
  it("never reopens an earlier choice after another plan with the same rev or after a display change", () => {
    const p = current(), q = { ...p, reviewIdentity: Object.freeze({}) };
    const v = render(<PreSpendCheck {...p} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "true");
    v.rerender(<PreSpendCheck {...q} />);
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "false");
    v.rerender(<PreSpendCheck {...p} />);
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button"));
    v.rerender(<PreSpendCheck {...p} displayRevision={1} />);
    expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button"));
    v.rerender(<PreSpendCheck {...p} currentRevision={4} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
it("renders no control for non-finite revisions rather than looping during render", () => {
  const p = current();
  const v = render(<PreSpendCheck {...p} displayRevision={Number.NaN} />);
  expect(screen.queryByRole("button")).toBeNull();
  v.rerender(<PreSpendCheck {...p} caseRevision={Number.NaN} />);
  expect(screen.queryByRole("button")).toBeNull();
  v.rerender(<PreSpendCheck {...p} />);
  expect(screen.getByRole("button")).toHaveAttribute("aria-expanded", "false");
});
const setField = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
it.each(["en", "te", "hi"] as const)("separates a founder's report from the trial date and the next action in %s", locale => {
  const p = current(), c = reportCopy[locale], base = preSpendCopy[locale];
  const view = render(<PreSpendCheck {...p} locale={locale} />);
  fireEvent.click(screen.getByRole("button", { name: base.topic }));
  fireEvent.click(screen.getByLabelText(c.open));
  const review = () => fireEvent.click(screen.getByRole("button", { name: c.review }));
  expect(screen.getByLabelText(c.day)).toHaveValue(""); // scenario is 2027-01-11
  setField(c.source, "unsure"); setField(c.outcome, "preparing"); review();
  expect(screen.getByText(c.gap.needSource)).toBeVisible();
  setField(c.source, "official-notice-is-not-a-valid-key"); review();
  expect(screen.getByText(c.gap.needSource)).toBeVisible();
  setField(c.source, "office"); review(); expect(screen.getByText(c.gap.needDay)).toBeVisible();
  setField(c.day, "2026-12-07"); setField(c.outcome, "unresolved"); review();
  expect(screen.getByText(c.summary(c.labels.office,"2026-12-07",c.labels.unresolved))).toBeVisible();
  expect(screen.getByText(c.next.unresolved)).toBeVisible();
  setField(c.outcome, "preparing"); expect(screen.queryByRole("status")).toBeNull(); review();
  expect(screen.getByText(c.next.preparing)).toBeVisible(); expect(screen.queryByText(c.next.unresolved)).toBeNull();
  fireEvent.click(screen.getByLabelText(c.open)); expect(screen.queryByRole("status")).toBeNull();
  fireEvent.click(screen.getByLabelText(c.open)); expect(screen.getByLabelText(c.day)).toHaveValue("");
  view.rerender(<PreSpendCheck {...p} locale={locale} displayRevision={3} />);
  expect(screen.queryByLabelText(c.open)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: base.topic })); expect(screen.getByLabelText(c.open)).not.toBeChecked();
});
it("distinguishes an invalid civil date, a missing outcome and an expressly self-reported nonofficial source", () => {
  const b = { source: "other", checkedOn: "2027-02-29", outcome: "preparing" } as const;
  expect(reviewCheckReport(b)).toEqual({kind:"invalidDay"});
  expect(reviewCheckReport({...b, checkedOn:"2028-02-29", outcome:""})).toEqual({kind:"needOutcome"});
  expect(reviewCheckReport({...b, checkedOn:"2028-02-29"})).toEqual({kind:"selfReport",source:"other",checkedOn:"2028-02-29",outcome:"preparing"});
});
it("keeps the actual private App no-spend decision and receipt independent of a founder's reported requirement", async () => {
  const baseUrl=window.location.href;
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","true"); vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","true");
  const fetcher=vi.fn().mockRejectedValue(new Error("Synthetic; unexpected network use"));
  vi.stubGlobal("fetch",fetcher); const writes=vi.spyOn(Storage.prototype,"setItem");
  const get=(id:string)=>screen.getByTestId("local-founder-"+id), click=(id:string)=>fireEvent.click(get(id));
  const change=(id:string,value:string)=>fireEvent.change(get(id),{target:{value}});
  try {
    window.history.replaceState(null,"","/#/founder-canvas/private"); const {App}=await import("../../App");
    render(<App initialLanguage="en" />); await screen.findByTestId("private-founder-start");
    fireEvent.click(screen.getByTestId("private-founder-language-en")); fireEvent.click(screen.getByTestId("private-founder-start"));
    await screen.findByTestId("local-founder-adult"); click("adult");click("mode-operate");
    change("offer","Test home food stall");change("work","Markapur");change("sell","Market Town");change("asOf","2027-01-11");
    change("unit","bag");change("quantity","2");change("availableMinutes","60");change("minutesPerUnit","20");
    click("cash-noSpend"); click("review-offer"); const prior=[get("accepted").getAttribute("data-case-revision"),get("scenario-cash").textContent];
    const c=reportCopy.en; fireEvent.click(screen.getByRole("button",{name:preSpendCopy.en.topic}));
    (screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;
    expect(screen.getByTestId("regional-public-area")).toHaveValue("");
    fireEvent.change(screen.getByTestId("regional-public-area"),{target:{value:"mkp"}});
    fireEvent.click(screen.getByTestId("regional-public-confirm"));
    expect(screen.getByTestId("regional-public-link")).toHaveAttribute("href","https://markapur.cdma.ap.gov.in/services");
    expect(screen.queryByTestId("regional-mepma-link")).toBeNull();
    fireEvent.click(screen.getByTestId("regional-mepma-choice"));
    expect(screen.getByTestId("regional-mepma-link")).toHaveAttribute("href","https://www.apmepma.gov.in/");
    expect(screen.queryByTestId("regional-food-link")).toBeNull(); // Food words are not consent.
    fireEvent.click(screen.getByTestId("regional-food-choice"));
    expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
    fireEvent.click(screen.getByLabelText(c.open));
    setField(c.source,"notice");setField(c.outcome,"preparing");setField(c.day,"2026-12-07");
    fireEvent.click(screen.getByRole("button",{name:c.review}));expect(screen.getByText(c.next.preparing)).toBeVisible();
    expect([get("accepted").getAttribute("data-case-revision"),get("scenario-cash").textContent]).toEqual(prior);
    click("amounts-visibility"); expect(screen.queryByText(c.next.preparing)).toBeNull();expect(screen.queryByTestId("regional-food-link")).toBeNull();expect(screen.queryByTestId("regional-public-link")).toBeNull();expect(screen.queryByTestId("regional-mepma-link")).toBeNull();
    click("amounts-visibility");click("begin-practice");click("handover-unknown");click("next-receipt");
    expect(get("receipt")).toBeVisible();expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
  } finally { cleanup(); window.history.replaceState(null,"",baseUrl);vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs(); }
});
it.each(["en","te","hi"] as const)("offers dated official Markapur municipal source only after an independently confirmed work area in %s", locale=>{
  const p={...current(), activity:"Test food stall", work:{state:"founderStated",label:"Markapur"} as const,locale};
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const writes=vi.spyOn(Storage.prototype,"setItem");
  try{
    const v=render(<PreSpendCheck {...p}/>);
    fireEvent.click(screen.getByRole("button",{name:preSpendCopy[locale].topic}));
    expect(screen.queryByTestId("regional-public-link")).toBeNull();
    (screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;
    const area=screen.getByTestId("regional-public-area");
    expect(area).toHaveValue("");
    fireEvent.change(area,{target:{value:"mkp"}});
    expect(screen.queryByTestId("regional-public-link")).toBeNull();
    fireEvent.click(screen.getByTestId("regional-public-confirm"));
    expect(screen.getByTestId("regional-public-link")).toHaveAttribute("href","https://markapur.cdma.ap.gov.in/services");
    expect(screen.getByTestId("regional-establishment-source")).toHaveTextContent("2026-12-31");
    v.rerender(<PreSpendCheck {...p} work={{state:"founderStated",label:"Another area"}} reviewIdentity={{}}/>);
    expect(screen.queryByTestId("regional-public-link")).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
  }finally{vi.restoreAllMocks();vi.unstubAllGlobals();}
});

it("offers national food referral with genuinely unknown work location without inferring municipal scope",()=>{
  render(<PreSpendCheck {...current()} activity="Test food stall" work={{state:"unknown"}}/>);
  fireEvent.click(screen.getByRole("button",{name:preSpendCopy.en.topic}));
  (screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;
  expect(screen.getByTestId("regional-public-area")).toHaveValue("");
  expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.click(screen.getByTestId("regional-food-choice"));
  expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
  expect(screen.queryByTestId("regional-public-link")).toBeNull();
});

it.each(["Kurnool district", "Adoni", "518001", "Kurnool Municipal Corporation"])("does not derive the Kurnool city referral from founder-entered work text: %s", label => {
  const p={...current(),activity:"Mend bags",work:{state:"founderStated",label} as const};
  render(<PreSpendCheck {...p}/>);
  fireEvent.click(screen.getByRole("button",{name:preSpendCopy.en.topic}));
  (screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;
  const area=screen.getByTestId("regional-public-area");
  expect(area).toHaveValue("");expect(screen.queryByTestId("regional-kurnool-choice")).toBeNull();
  expect(screen.queryByTestId("regional-kurnool-link")).toBeNull();
  fireEvent.change(area,{target:{value:"knl-city"}});fireEvent.click(screen.getByTestId("regional-public-confirm"));
  expect(screen.queryByTestId("regional-kurnool-link")).toBeNull();
  fireEvent.click(screen.getByTestId("regional-kurnool-choice"));
  expect(screen.getByTestId("regional-kurnool-link")).toHaveAttribute("href","https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/");
  fireEvent.click(screen.getByRole("button",{name:preSpendCopy.en.close}));
  expect(screen.queryByTestId("regional-kurnool-link")).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:preSpendCopy.en.topic}));
  expect(screen.getByTestId("regional-public-area")).toHaveValue("");
});

const industriesDirectory = "https://ipass.telangana.gov.in/Industries/keyContacts1.aspx";
const pilotChecks = [
  ["hyd", "Hyderabad metro, delivery 500081", industriesDirectory],
  ["wgl", "Kazipet address; sell in Warangal", industriesDirectory],
  ["hnm", "Warangal Urban; Hanumakonda market", industriesDirectory],
  ["vja", "Vijayawada Rural in NTR district; sell in the city", "https://vijayawada.cdma.ap.gov.in/ulbprofile/vijayawada/services/"],
] as const;
for (const [scope, freeText, url] of pilotChecks) {
  it.each(["en","te","hi"] as const)(`checks ${scope} via the reviewed plan, never infers it from text, in %s`, locale => {
    const read=vi.fn(); vi.stubGlobal("fetch",read);
    const write=vi.spyOn(Storage.prototype,"setItem");
    try {
      render(<PreSpendCheck {...current()} locale={locale} work={{state:"founderStated",label:freeText}}/>);
      const open=()=>fireEvent.click(screen.getByRole("button",{name:preSpendCopy[locale].topic}));
      open(); (screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;
      const select=screen.getByTestId("regional-public-area");
      const choose=(id:string)=>fireEvent.change(select,{target:{value:id}});
      const confirm=()=>fireEvent.click(screen.getByTestId("regional-public-confirm"));
      const inquiry=(suffix:string)=>screen.queryByTestId(`regional-${scope}-inquiry-${suffix}`);
      expect(select).toHaveValue("");expect(inquiry("choice")).toBeNull();
      choose("unsure");expect(screen.queryByTestId("regional-public-confirm")).toBeNull();
      choose(scope);expect(inquiry("choice")).toBeNull();confirm();
      expect(inquiry("choice")).not.toBeChecked();expect(inquiry("link")).toBeNull();
      expect(screen.queryByTestId("regional-public-link")).toBeNull();
      expect(screen.queryByTestId("regional-mepma-choice")).toBeNull();
      expect(screen.queryByTestId("regional-kurnool-choice")).toBeNull();
      fireEvent.click(inquiry("choice")!);
      const a=inquiry("link")!;
      expect(a).toHaveAttribute("href",url);expect(a).toHaveAttribute("target","_blank");
      expect(a).toHaveAttribute("rel","noopener noreferrer");expect(a).toHaveAttribute("referrerpolicy","no-referrer");
      expect(inquiry("source")).toHaveTextContent("2027-01-01");
      expect(screen.queryByTestId("regional-food-link")).toBeNull();
      fireEvent.click(screen.getByTestId("regional-food-choice"));expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
      fireEvent.click(inquiry("choice")!);expect(inquiry("link")).toBeNull();expect(screen.queryByTestId("regional-food-link")).not.toBeNull();
      fireEvent.click(inquiry("choice")!);
      const other = scope === "hyd" ? "wgl" : "hyd"; choose(other);confirm();
      expect(inquiry("choice")).toBeNull();expect(inquiry("link")).toBeNull();
      expect(screen.getByTestId(`regional-${other}-inquiry-choice`)).not.toBeChecked();
      expect(screen.queryByTestId("regional-food-link")).toBeNull();
      choose(scope);confirm();expect(inquiry("choice")).not.toBeChecked();
      fireEvent.click(screen.getByRole("button",{name:preSpendCopy[locale].close}));
      open();expect(screen.getByTestId("regional-public-area")).toHaveValue("");
      expect(read).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
    } finally {vi.restoreAllMocks();vi.unstubAllGlobals();}
  });
}
