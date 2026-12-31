import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { apiClient, COOKIE_SESSION_SENTINEL, type FounderProfileResponse, type VentureCaseCreateRequest, type VentureCaseResponse } from "../../api/client";
import type { AuthTestPlanEnvelope } from "../founder_local_journey/auth-test-plan-handoff";
import type { SelectedHandoffCase } from "../../app/AuthTestPlanContext";
import OwnerVentureCasesPanel from "./OwnerVentureCasesPanel";
import AuthTestPlanReview from "./AuthTestPlanReview";
import { testPlanNextCheck } from "./TestPlanNextCheck";
import * as plannerLocal from "../cofounder_context/planner-local-api";

const owner="a1000000-0000-4000-8000-000000000001", other="a1000000-0000-4000-8000-000000000002";
const id="a2000000-0000-4000-8000-000000000001", second="a2000000-0000-4000-8000-000000000002";
const envelope:AuthTestPlanEnvelope={id:"fictional-handoff",locale:"en",entryMode:"challenge_idea",fields:{label:"Test Shirts",authoredText:"Test Shirt tailoring",workPlace:"Test Kurnool",sellPlace:"Test Kurnool",channel:"Test Direct sales",founderSkill:"Test Sewing"}};
const createBody:VentureCaseCreateRequest={label:"Test Shirts",authored_text:"Test Shirt tailoring",entry_mode:"challenge_idea",business_category:"custom",work_place:"Test Kurnool",sell_place:"Test Kurnool",channel:"Test Direct sales",confirmed_facts:{founder_skill:"Test Sewing"}};
const record=(body:VentureCaseCreateRequest=createBody):VentureCaseResponse=>({...body,id,venture_id:id,status:"active",case_revision:1,created_at:"2026-12-28T00:00:00Z",updated_at:"2026-12-28T00:00:00Z",withdrawn_dependencies:[]});
const query=()=>screen.queryByTestId("venture-test-plan-next-check");
const show=()=>screen.findByTestId("venture-test-plan-next-check");
function fixture(initial:VentureCaseResponse[]=[record()]){
  vi.stubEnv("VITE_RENDER_AUTH_TEST","true");
  const capability=vi.spyOn(plannerLocal,"localPlannerFixtureOwnerAvailable").mockReturnValue(false);
  const list=vi.spyOn(apiClient,"listVentureCases").mockResolvedValue({cases:initial});
  const quotes=vi.spyOn(apiClient,"listVentureQuotes").mockResolvedValue({quotes:[]});
  const create=vi.spyOn(apiClient,"createVentureCase").mockRejectedValue(Error("unexpected extra write"));
  const read=vi.spyOn(apiClient,"getReviewedVenturePlan").mockRejectedValue(Error("canonical snapshot unavailable"));
  const build=vi.spyOn(apiClient,"buildVentureDecisionReceipt").mockRejectedValue(Error("unexpected extra decision"));
  return {list,quotes,create,read,build,capability};
}
const panel=(props:Partial<Parameters<typeof OwnerVentureCasesPanel>[0]>={})=><OwnerVentureCasesPanel
  token={COOKIE_SESSION_SENTINEL} ownerId={owner} hideAmounts={false} locale="en" initialSelectedId={id} {...props}/>;
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllEnvs();});

it("uses one contextual setup check with no model, demand, permission, or extra write",()=>{
  expect(testPlanNextCheck(record())).toBe("buyer");
  expect(testPlanNextCheck({...record(),work_place:null})).toBe("work");
  expect(testPlanNextCheck({...record(),sell_place:null})).toBe("sell");
  expect(testPlanNextCheck({...record(),channel:null})).toBe("channel");
  expect(testPlanNextCheck({...record(),entry_mode:"existing_operator"})).toBe("repeat");
  for(const bad of [{case_revision:2},{status:"revoked" as const},{withdrawn_dependencies:[{id:"sell:old"}]},{authored_text:"Unreviewed offer"},{confirmed_facts:{buyer_observation:"Test Bought"}},{channel:"arbitrary marketplace"}])
    expect(testPlanNextCheck({...record(),...bad})).toBeNull();
});

it.each(["en","te","hi"] as const)("shows the actual held Test offer in %s before optional math and no extra read/write",async locale=>{
  const f=fixture();render(panel({locale}));const next=await show();expect(next).toHaveTextContent("Test Shirt tailoring");expect(next).toHaveTextContent("Test Kurnool");
  expect(screen.getByTestId("venture-test-plan-next-task")).toHaveTextContent({en:"what they need",te:"ఏది కావాలి",hi:"क्या चाहिए"}[locale]);
  expect(next.compareDocumentPosition(screen.getByTestId("venture-build-receipt-btn"))&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // Existing selected-id load and list-refresh effect each read current quotes.
  // The new check adds neither a read nor a write of its own.
  await waitFor(()=>expect(f.quotes).toHaveBeenCalledTimes(2));expect(f.list).toHaveBeenCalledTimes(1);
  expect(f.quotes.mock.calls.every(([caseId])=>caseId===id)).toBe(true);
  expect(f.create).not.toHaveBeenCalled();expect(f.read).not.toHaveBeenCalled();expect(f.build).not.toHaveBeenCalled();
});

it("starts from explicit current Test review, uses edited saved fields, not prior guest offer; only already-authorized case save",async()=>{
  const f=fixture([]);
  vi.spyOn(apiClient,"getMe").mockResolvedValue({id:owner} as FounderProfileResponse);
  f.create.mockImplementation(async b=>{const saved=record(b);f.list.mockResolvedValue({cases:[saved]});return saved});
  function Entry(){const [selected,setSelected]=useState<SelectedHandoffCase|null>(null);return selected?panel({initialSelectedId:selected.id}):<AuthTestPlanReview envelope={envelope} owner={owner} generation={2} token={COOKIE_SESSION_SENTINEL} isCurrent={()=>true} onRetire={()=>{}} onComplete={setSelected} onLogout={()=>{}} onMismatch={()=>{}}/>}
  render(<Entry/>);
  fireEvent.change(screen.getByTestId("handoff-authoredText"),{target:{value:"Test Door repair"}});
  fireEvent.click(screen.getByTestId("handoff-review")); expect(f.create).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("handoff-confirm"));
  await screen.findByTestId("handoff-saved");expect(f.create).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByTestId("handoff-open-saved"));
  const next=await show();expect(next).toHaveTextContent("Test Door repair");expect(next).not.toHaveTextContent("Test Shirt tailoring");
  expect(f.create).toHaveBeenCalledTimes(1);expect(f.read).not.toHaveBeenCalled();expect(f.build).not.toHaveBeenCalled();
});

it("retires on case switch and cannot revive by reselecting; no substitute next check",async()=>{
  const f=fixture([record(),{...record(),id:second,venture_id:second,label:"Test Another case"}]);
  render(panel());await show();fireEvent.click(screen.getByTestId("venture-case-item-"+second));
  await waitFor(()=>expect(query()).toBeNull());fireEvent.click(screen.getByTestId("venture-case-item-"+id));await waitFor(()=>expect(screen.getByTestId("venture-case-selected")).toHaveTextContent("Test Shirts"));
  expect(query()).toBeNull();expect(f.create).not.toHaveBeenCalled();
});

it("holds missing/stale/ordinary cases and preserves the canonical plan route",async()=>{
  const f=fixture([{...record(),case_revision:2}]);const view=render(panel());await screen.findByTestId("venture-case-selected");expect(query()).toBeNull();view.unmount();
  f.list.mockResolvedValue({cases:[record()]});f.capability.mockReturnValue(true);
  const canonical=render(panel());await screen.findByTestId("venture-reviewed-plan-open");expect(query()).toBeNull();canonical.unmount();
  f.capability.mockReturnValue(false);vi.stubEnv("VITE_RENDER_AUTH_TEST","false");
  const ordinary=render(panel());await screen.findByTestId("venture-reviewed-plan-open");expect(query()).toBeNull();ordinary.unmount();
  vi.stubEnv("VITE_RENDER_AUTH_TEST","true");f.list.mockResolvedValue({cases:[{...record(),id:second,venture_id:second}]});render(panel());await screen.findByTestId("handoff-case-unavailable");expect(query()).toBeNull();expect(f.create).not.toHaveBeenCalled();
});

it("holds Hide, leave, or changed authenticated owner without exposing carried task",async()=>{
  const f=fixture();const view=render(panel());await show();
  view.rerender(panel({ownerId:other}));expect(query()).toBeNull();
  view.rerender(panel());expect(query()).toBeNull();
  view.rerender(panel({hideAmounts:true,initialSelectedId:undefined}));expect(query()).toBeNull();expect(screen.getByTestId("venture-cases-panel-hidden")).toBeVisible();
  view.rerender(panel({hideAmounts:false,initialSelectedId:undefined}));await screen.findByTestId("venture-case-selected");expect(query()).toBeNull();
  view.unmount();expect(query()).toBeNull();expect(f.create).not.toHaveBeenCalled();
});


// Held-out regressions: a failed refresh and uncertain mutations must not
// let the old list row drive another next check.
it("suppresses an old next task when owner-case refresh cannot confirm it; fresh read may restore",async()=>{
  const f=fixture();render(panel());await show();
  f.list.mockRejectedValueOnce(Error("current case list unavailable"));
  fireEvent.click(screen.getByRole("button",{name:"Refresh saved plans"}));
  await screen.findByTestId("venture-cases-error");expect(query()).toBeNull();
  f.list.mockResolvedValueOnce({cases:[record()]});
  fireEvent.click(screen.getByRole("button",{name:"Refresh saved plans"}));
  await show();expect(f.list).toHaveBeenCalledTimes(3);expect(f.create).not.toHaveBeenCalled();
});
it("suppresses old next task after ambiguous selling-scope withdrawal, even after reread",async()=>{
  const f=fixture();const rev=vi.spyOn(apiClient,"revokeVentureCaseScope").mockRejectedValueOnce(Error("response lost"));render(panel());await show();
  const button=screen.getByTestId("venture-revoke-scope-btn");const details=button.closest("details");if(details)details.open=true;
  fireEvent.click(button);await screen.findByTestId("venture-cases-error");expect(rev).toHaveBeenCalledOnce();expect(query()).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Refresh saved plans"}));
  await waitFor(()=>expect(f.list).toHaveBeenCalledTimes(2));
  expect(query()).toBeNull();
});
it("does not select a duplicate exact ID as a fresh task witness",async()=>{
  fixture([record(),{...record(),authored_text:"Test Other work"}]);render(panel());
  await screen.findByTestId("venture-case-selected");expect(query()).toBeNull();
});


it("does not silently substitute another plan when a transferred case is missing on refresh; only deliberate selection can open it",async()=>{
  const otherRecord={...record(),id:second,venture_id:second,label:"Test Another case"};
  const f=fixture([record(),otherRecord]);render(panel());await show();
  f.list.mockResolvedValue({cases:[otherRecord]});
  fireEvent.click(screen.getByRole("button",{name:"Refresh saved plans"}));
  await screen.findByTestId("handoff-case-unavailable");
  expect(screen.queryByTestId("venture-case-selected")).toBeNull();
  expect(query()).toBeNull();
  await waitFor(()=>expect(screen.getByRole("button",{name:"Refresh saved plans"})).toBeEnabled());
  fireEvent.click(screen.getByRole("button",{name:"Refresh saved plans"}));
  await waitFor(()=>expect(f.list).toHaveBeenCalledTimes(3));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Refresh saved plans"})).toBeEnabled());
  expect(screen.queryByTestId("venture-case-selected")).toBeNull();
  for(const action of ["venture-build-receipt-btn","venture-revoke-scope-btn","venture-quote-add-btn"])
    expect(screen.queryByTestId(action)).toBeNull();
  expect(f.quotes.mock.calls.every(([caseId])=>caseId===id)).toBe(true);
  fireEvent.click(await screen.findByTestId("venture-case-item-"+second));
  expect(await screen.findByTestId("venture-case-selected")).toHaveTextContent("Test Another case");
  expect(screen.queryByTestId("handoff-case-unavailable")).toBeNull();
  expect(query()).toBeNull();
  expect(f.create).not.toHaveBeenCalled();
});

it("keeps a missing transferred case unselected on repeated refresh even if it returns",async()=>{
  const otherRecord={...record(),id:second,venture_id:second,label:"Test Another case"};
  const f=fixture([otherRecord]);render(panel());await screen.findByTestId("handoff-case-unavailable");
  f.list.mockResolvedValue({cases:[record(),otherRecord]});
  fireEvent.click(screen.getByRole("button",{name:"Refresh saved plans"}));
  await waitFor(()=>expect(f.list).toHaveBeenCalledTimes(2));
  await waitFor(()=>expect(screen.getByRole("button",{name:"Refresh saved plans"})).toBeEnabled());
  expect(screen.queryByTestId("venture-case-selected")).toBeNull();
  expect(query()).toBeNull();
  fireEvent.click(screen.getByTestId("venture-case-item-"+id));
  expect(await screen.findByTestId("venture-case-selected")).toHaveTextContent("Test Shirts");
  expect(query()).toBeNull();
});

it("offers an independently confirmed paper-only establishment check in the exact current Test plan and retires it on refresh",async()=>{
  const f=fixture([{...record(),work_place:"Test Markapur"}]);
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const storage=vi.spyOn(Storage.prototype,"setItem");
  try{
    render(panel());await show();
    const open=()=>{(screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;};
    open();
    expect(screen.getByTestId("regional-public-area")).toHaveValue("");
    fireEvent.change(screen.getByTestId("regional-public-area"),{target:{value:"mkp"}});
    expect(screen.queryByTestId("regional-public-link")).toBeNull();
    fireEvent.click(screen.getByTestId("regional-public-confirm"));
    expect(screen.getByTestId("regional-public-link")).toHaveAttribute("href","https://markapur.cdma.ap.gov.in/services");
    expect(screen.queryByTestId("regional-mepma-link")).toBeNull();
    fireEvent.click(screen.getByTestId("regional-mepma-choice"));
    expect(screen.getByTestId("regional-mepma-link")).toHaveAttribute("href","https://www.apmepma.gov.in/");
    expect(screen.queryByTestId("regional-food-link")).toBeNull();
    fireEvent.click(screen.getByTestId("regional-food-choice"));
    expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
    fireEvent.click(screen.getByTestId("regional-food-choice"));
    expect(screen.queryByTestId("regional-food-link")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Refresh saved plans"}));
    await show();
    expect(screen.queryByTestId("regional-public-link")).toBeNull();
    expect(screen.queryByTestId("regional-mepma-link")).toBeNull();
    expect(screen.getByTestId("regional-public-area")).toHaveValue("");
    expect(f.create).not.toHaveBeenCalled();
    expect(fetcher).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
});
