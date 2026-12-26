import {afterEach, expect, test, vi} from "vitest";
import {act, cleanup, fireEvent, render, screen} from "@testing-library/react";
import {CritiqueTrialHandoff} from "../cofounder_context/CritiqueTrialHandoff";
import {lotReadback} from "./currentReadback";
import {acceptReply, type Packet} from "../f03_money/lotDecisionWire";
import fixture from "../../__tests__/fixtures/registered-lot-decision-v2.json";
import type {ReviewedCritiqueResult} from "../../api/client";

const buyer="ask_buyer_current_alternative" as const;
const result:ReviewedCritiqueResult={version:2,intent:"critique",evidence:"noneAdmitted",action_authorized:false,status:"conversation_only",
 question:"what_does_buyer_do_instead",held_prerequisite:"observation_feasibility_unknown",option:{route:buyer,support:"conversation_reported_feasible",learns:"what_buyer_says_they_do_now",limitation:"answer_is_not_observed_behavior"}};
const get=(key:string)=>screen.getByTestId("idea-check-"+key);
const click=(key:string)=>fireEvent.click(get(key));
afterEach(cleanup);
test("only a choice issued by this validated reply carries a readback",()=>{
 const r=acceptReply(fixture.covered.response,fixture.covered.request as Packet);
 expect(lotReadback(r,{...r.recommendation})).toBeNull();
 expect(lotReadback(r,r.recommendation)).toMatchObject({kind:"lot",scope:"smaller",next:"review_smaller_quote",unknown:"smaller_capacity",actionAuthorized:false});
});
test.each(["en","te","hi"] as const)("%s: unresolved is local and revises no actual finding",lang=>{
 const current=vi.fn(()=>true);
 render(<CritiqueTrialHandoff result={result} current={current} locale={lang} lease={{}}/>);
 click("choose-"+buyer);fireEvent.change(get("finding"),{target:{value:"buyer_reports_alternative_works"}});click("review-finding");
 const read=()=>get("readback");expect(read().dataset.status).toBe("ready");expect(read().dataset.next).toBe("compare_switching_costs");
 click("adopt-next");expect(read().dataset.status).toBe("adopted");
 click("unresolved-next");expect(read().dataset.status).toBe("unresolved");expect(read().dataset.unknown).toBe("switching_benefit");
 expect((get("finding") as HTMLSelectElement).value).toBe("buyer_reports_alternative_works");
 click("revise-next");expect(screen.queryByTestId("idea-check-readback")).toBeNull();
 expect((get("finding") as HTMLSelectElement).value).toBe("");
});
test("fresh result cannot inherit, pause cannot be adopted, and an inactive lease rejects writes",()=>{
 const lease={},nextLease={};let active=true;
 const ui=render(<CritiqueTrialHandoff result={result} current={()=>active} locale="en" lease={lease}/>);
 click("choose-"+buyer);fireEvent.change(get("finding"),{target:{value:"inconclusive"}});click("review-finding");
 active=false;click("adopt-next");expect(get("readback").dataset.status).toBe("ready");
 active=true;click("adopt-next");expect(get("readback").dataset.status).toBe("adopted");
 act(()=>ui.rerender(<CritiqueTrialHandoff result={result} current={()=>active} locale="en" lease={nextLease}/>));
 expect(screen.queryByTestId("idea-check-readback")).toBeNull();
 click("choose-"+buyer);fireEvent.change(get("finding"),{target:{value:"not_tried"}});click("review-finding");
 expect(screen.queryByTestId("idea-check-adopt-next")).toBeNull();click("pause");expect(get("paused")).toBeTruthy();
});