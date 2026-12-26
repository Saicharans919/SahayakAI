import "@testing-library/jest-dom/vitest";
import {useState} from "react";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test} from "vitest";
import {FirstLotCashCheck} from "./first-lot-cash-check";
import {ReviewLotDecisionFacts,type CurrentOriginalCash} from "./ReviewLotDecisionFacts";
afterEach(cleanup);
const lease={},ok=()=>true;
function Harness(){
 const [cash,setCash]=useState<CurrentOriginalCash|null>(null);
 return <><FirstLotCashCheck upfront={90000} language="en" isCurrent={ok} onReviewed={setCash}/>
  <ReviewLotDecisionFacts base={{mode:"actual",upfrontPaise:90000}} locale="en" lease={lease} current={ok} cashReview={cash}>
   {r=><span data-testid="basis-proof">{r.setAside?.paise} {String(r.setAside?.forOriginal)} {String(r.setAside?.forSmaller)}</span>}
  </ReviewLotDecisionFacts></>;
}
const q=screen.getByTestId,click=(id:string)=>fireEvent.click(q(id)),set=(id:string,v:string)=>fireEvent.change(q(id),{target:{value:v}});
test("actual first-lot cash check → voluntary origin-bound facts → editing the source retires the recipient",()=>{
 render(<Harness/>);
 set("f03-lot-facts-source","quote_not_paid");set("f03-lot-facts-smaller","no_quote");
 expect(screen.queryByTestId("f03-lot-facts-reuse")).toBeNull();click("f03-lot-cash-open");
 set("f03-lot-cash-due","2032-04-11");set("f03-lot-cash-amount","500.01");set("f03-lot-cash-day","2032-04-11");click("f03-lot-cash-attest");
 click("f03-lot-cash-review");expect(q("f03-lot-facts-reuse")).toHaveTextContent("500.01");expect(q("f03-lot-facts-cash")).toHaveValue("");
 click("f03-lot-facts-reuse");click("f03-lot-facts-review");expect(q("basis-proof")).toHaveTextContent("50001 true false");
 set("f03-lot-cash-amount","510.01");expect(screen.queryByTestId("basis-proof")).toBeNull();expect(q("f03-lot-facts-originalDue")).toHaveValue("");
 expect(q("f03-lot-facts-cash")).toHaveValue("");expect(screen.queryByTestId("f03-lot-facts-reuse")).toBeNull();
});