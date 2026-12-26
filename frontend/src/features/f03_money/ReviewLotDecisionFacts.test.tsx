import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import {ReviewLotDecisionFacts} from "./ReviewLotDecisionFacts";
afterEach(cleanup);
const id=(s:string)=>"f03-lot-facts-"+s;
const q=(s:string)=>screen.getByTestId(id(s)),click=(s:string)=>fireEvent.click(q(s)),change=(s:string,v:string)=>fireEvent.change(q(s),{target:{value:v}});
const current=()=>true,base={mode:"actual" as const,upfrontPaise:100001};
test("a local review is not a send; changing answers retires permission to send earlier facts",()=>{
 const sent=vi.fn();let prior:(()=>void)|undefined;
 render(<ReviewLotDecisionFacts base={base} locale="en" lease={{}} current={current}>{(facts,valid)=>{
 const send=()=>{if(valid())sent(facts);};if(!prior)prior=send;return <button onClick={send}>test-only separate consent</button>}}</ReviewLotDecisionFacts>);
 click("review");expect(q("need")).toHaveAttribute("data-field","source");expect(sent).not.toHaveBeenCalled();
 change("source","quote_not_paid");change("originalDue","2031-11-01");change("smaller","no_quote");change("cash","unconfirmed");click("review");
 expect(q("reviewed")).toBeVisible();expect(sent).not.toHaveBeenCalled();change("source","already_paid");
 expect(screen.queryByTestId(id("reviewed"))).toBeNull();act(()=>prior?.());expect(sent).not.toHaveBeenCalled();
 expect(screen.queryByTestId(id("originalDue"))).toBeNull();expect(q("smaller")).toHaveValue("");
});
test("estimate source stays estimate; wrong-day held money is intentionally kept out",()=>{
 let selected:unknown;const view=render(<ReviewLotDecisionFacts base={{mode:"hypothetical",upfrontPaise:1000}} locale="te" lease={{}} current={current}>
  {(facts)=>{selected=facts;return <span>local reviewed</span>;}}</ReviewLotDecisionFacts>);
 expect(screen.queryByTestId(id("source"))).toBeNull();expect(q("estimate")).toBeVisible();
 change("smaller","no_quote");change("cash","set_aside");change("cashFor","original");change("heldAmount","౧౦");change("heldOn","2031-11-01");click("reserved");click("review");
 expect(selected).toMatchObject({original:{source:"estimate_only",due:null},setAside:null,cashBasis:"different_or_unknown_day"});view.unmount();
});
test("reused original cash is explicitly chosen; it never clears even a same-day alternative, and withdrawal retires the result",()=>{
 const scope={},ready=()=>true,w={upfront:100001,reserved:7234,day:"2031-11-01",isCurrent:ready};
 let selected:unknown,old:(()=>boolean)|undefined;
 const form=(cashReview:typeof w|null)=><ReviewLotDecisionFacts base={base} locale="en" lease={scope} current={ready} cashReview={cashReview}>
  {(facts,valid)=>{selected=facts;old=valid;return <span>local stage</span>;}}</ReviewLotDecisionFacts>;
 const view=render(form(w));expect(screen.queryByTestId(id("reuse"))).toBeNull();change("source","quote_not_paid");
 change("smaller","new_quote");change("originalUnits","10");change("smallUnits","2");change("smallAmount","200");change("smallDue","2031-11-01");click("sameScope");click("freshQuote");
 expect(q("cash")).toHaveValue("");click("reuse");expect(q("originalDue")).toHaveValue(w.day);click("review");
 expect(selected).toMatchObject({kind:"reviewed",setAside:{paise:7234,on:w.day,forOriginal:true,forSmaller:false}});const prior=old!;
 view.rerender(form(null));expect(screen.queryByTestId(id("reviewed"))).toBeNull();expect(prior()).toBe(false);expect(q("cash")).toHaveValue("");
});