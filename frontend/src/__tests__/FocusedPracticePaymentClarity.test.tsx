import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";

const id = (s:string) => "local-founder-" + s;
const get = (s:string) => screen.getByTestId(id(s));
const find = (s:string) => screen.queryByTestId(id(s));
const click = (s:string) => fireEvent.click(get(s));
const write = (s:string, value:string) => fireEvent.change(get(s), {target:{value}});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const locales = [
 { locale:"en", completed:"Goods delivered or work completed (practice)", missed:"Goods not delivered or work not completed (practice)", heading:"Did you receive any payment? If yes, how?", paid:"Paid in cash", unpaid:"Still unpaid" },
 { locale:"te", completed:"సాధనలో సరుకు ఇచ్చారు లేదా పని పూర్తి చేశారు", missed:"సాధనలో సరుకు ఇంకా ఇవ్వలేదు లేదా పని పూర్తి కాలేదు", heading:"డబ్బు వచ్చిందా? వస్తే ఎలా వచ్చింది?", paid:"చేతికి డబ్బు ఇచ్చారు", unpaid:"ఇంకా డబ్బు రాలేదు" },
 { locale:"hi", completed:"अभ्यास में सामान दिया या काम पूरा हुआ", missed:"अभ्यास में सामान नहीं दिया या काम पूरा नहीं हुआ", heading:"पैसे मिले? अगर हाँ, तो कैसे?", paid:"नकद मिला", unpaid:"अभी पैसे नहीं मिले" },
] as const;
const scenarios = locales.flatMap(c => (["cash","unpaid","missed"] as const).map(outcome => ({...c,outcome})));
test.each(scenarios)("$locale: $outcome distinguishes job completion, money and private practice through receipt, Hide and Leave", c => {
 const fetcher=vi.fn(), exit=vi.fn(), owner=vi.fn(), records=vi.fn(), storage=vi.spyOn(Storage.prototype,"setItem");
 vi.stubGlobal("fetch",fetcher);
 render(<FounderLocalJourney initialLocale={c.locale} adultConfirmed presentation="focused" onExit={exit} onOpenOwnerTask={owner} onOpenRecords={records}/>);
 click("mode-operate"); click("private-one-order"); write("offer","Repair a fictional bag"); click("step-next");
 write("unit","bag");write("quantity","2");write("availableMinutes","60");write("minutesPerUnit","20");click("step-next");
 write("work","Fictional work area");click("cash-estimate");click("sell-same-as-work");write("unitCost","50");write("businessCash","200");click("terms-noOther");
 click("review-offer");click("begin-practice");
 expect(screen.queryByText(c.heading,{exact:true})).toBeNull();
 if(c.outcome==="missed") {
   click("handover-notHandedOver");
   expect(screen.queryByText(c.heading,{exact:true})).toBeNull();
   for(const payment of ["cash","digital","partial","unpaid","unknown"]) expect(find("payment-"+payment)).toBeNull();
 } else {
   click("handover-handedOver");
   expect(screen.getByText(c.heading,{exact:true})).toBeVisible();
   click("payment-"+c.outcome);
 }
 click("next-receipt");
 const paymentText=c.outcome==="cash"?c.paid:c.outcome==="unpaid"?c.unpaid:null;
 const completionText=c.outcome==="missed"?c.missed:c.completed;
 const reason=c.outcome==="missed"?"handoverMissed":c.outcome==="unpaid"?"collectionOpen":"paidOnlyInPractice";
 expect(get("receipt")).toHaveAttribute("data-reason",reason);
 expect(get("rehearsal-outcome")).toHaveTextContent(completionText);
 if(paymentText) expect(get("rehearsal-outcome")).toHaveTextContent(paymentText);
 if(c.outcome!=="cash") expect(get("rehearsal-outcome")).not.toHaveTextContent(c.paid);
 if(c.outcome!=="unpaid") expect(get("rehearsal-outcome")).not.toHaveTextContent(c.unpaid);
 const wording=get("rehearsal-outcome").textContent!;
 click("amounts-visibility");
 expect(find("receipt")).toBeNull();expect(get("masked-outcome")).toHaveTextContent(wording);
 expect(get("route").outerHTML).not.toContain("Repair a fictional bag");expect(get("route").outerHTML).not.toContain("₹");
 click("amounts-visibility");
 expect(get("receipt")).toHaveAttribute("data-reason",reason);
 expect(get("rehearsal-outcome")).toHaveTextContent(wording);
 click("amounts-visibility");click("exit");
 expect(exit).toHaveBeenCalledOnce();
 expect(find("receipt")).toBeNull();expect(find("masked-outcome")).toBeNull();
 for(const spy of [fetcher,owner,records,storage]) expect(spy).not.toHaveBeenCalled();
});
