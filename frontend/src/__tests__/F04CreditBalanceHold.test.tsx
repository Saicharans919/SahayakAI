import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {ApiError} from "../api/client";
import {PrivateReceiptCheck} from "../features/f04_operate/private-receipt-check";
const f=vi.hoisted(()=>({read:vi.fn(),settle:vi.fn(),record:vi.fn()}));
vi.mock("../api/client",async load=>{const m=await load<typeof import("../api/client")>();return {...m,apiClient:{...m.apiClient,getUdhaarSummary:f.read,settleUdhaar:f.settle,recordUdhaar:f.record}};});
const row=(id:string,orig:string,booked:string,due:string)=>({txn_id:id,customer_label:"Sample "+id,original_amount_inr:orig,
 settled_amount_inr:booked,outstanding_inr:due,created_at:"2030-03-01T18:00:00+00:00",whatsapp_reminder_text:"UNREVIEWED_COPY"});
const hold=()=>new ApiError("DO NOT SHOW SERVER MESSAGE",409,"UDHAAR_BALANCE_REVIEW_REQUIRED");
const show=(language:"en"|"te"|"hi"="en")=>render(<PrivateReceiptCheck token="synthetic-owner" language={language} allowWrite/>);
const get=(k:string)=>screen.getByTestId(k),q=(k:string)=>screen.queryByTestId(k);
beforeEach(()=>{vi.resetAllMocks();});afterEach(cleanup);
it.each(["en","te","hi"] as const)("does not display a false zero or allow collection on an overpaid %s row; a matched neighbor stays independent",async language=>{
 f.read.mockResolvedValue({entries:[row("bad","500.00","530.00","0.00"),row("good","500.00","120.00","380.00")]});
 show(language);await screen.findByTestId("owner-receipt-inconsistent");const select=get("f04-due-select") as HTMLSelectElement;
 expect([...select.options].map(o=>o.value)).toEqual(["","good"]);const list=get("f04-due-records").querySelectorAll("li");expect(list).toHaveLength(2);
 expect(list[0].querySelector("strong")).toBeNull();expect(q("udhaar-copy-reminder-bad")).toBeNull();expect(get("f04-due-records")).not.toHaveTextContent("UNREVIEWED_COPY");expect(f.settle).not.toHaveBeenCalled();
});
it("a held row alone is not an empty or settled account, but a genuinely matched zero is",async()=>{
 f.read.mockResolvedValueOnce({entries:[row("x","500","530","0")]}).mockResolvedValueOnce({entries:[row("x","500","500","0")]});show();
 await screen.findByTestId("owner-receipt-inconsistent");expect(q("f04-due-select")).toBeNull();expect(q("f04-due-read-status")).toBeNull();
 fireEvent.click(get("f04-due-refresh"));await waitFor(()=>expect(get("f04-due-read-status")).toHaveTextContent("No records with an amount due"));expect(q("owner-receipt-inconsistent")).toBeNull();
});
it.each([[409,"UDHAAR_BALANCE_REVIEW_REQUIRED",true],[409,"UDHAAR_OPERATION_CONFLICT",false],[502,"UDHAAR_BALANCE_REVIEW_REQUIRED",false]] as const)("handles only the exact conflict contract: %s/%s",async (code,id,held)=>{
 f.read.mockRejectedValue(new ApiError("PRIVATE DIAGNOSTIC",code,id));show();await waitFor(()=>expect(get("f04-due-read-status")).toHaveTextContent(held?"until they match":"unavailable"));
 expect(document.body).not.toHaveTextContent("PRIVATE DIAGNOSTIC");expect(q("udhaar-record-panel")).toBeNull();expect(f.settle).not.toHaveBeenCalled();
});
it("a record conflict uses the same review hold, without fabricating an empty account, retrying, or treating it as saved",async()=>{
 f.read.mockResolvedValue({entries:[]});f.record.mockRejectedValueOnce(hold());show();
 fireEvent.change(await screen.findByTestId("udhaar-customer-input"),{target:{value:"Example buyer"}});
 fireEvent.change(get("udhaar-amount-input"),{target:{value:"20"}});fireEvent.click(get("udhaar-record-submit-btn"));
 await waitFor(()=>expect(get("f04-due-read-status")).toHaveTextContent("until they match"));
 expect(q("udhaar-record-panel")).toBeNull();expect(q("udhaar-action-status")).toBeNull();expect(f.read).toHaveBeenCalledTimes(1);expect(f.record).toHaveBeenCalledTimes(1);expect(f.settle).not.toHaveBeenCalled();
});
const field=(k:string,value:string)=>fireEvent.change(get(k),{target:{value}});
const retainedSave=()=>{const node=get("udhaar-record-submit-btn"),key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;return Reflect.get(node,key).onClick as ()=>void;};
async function createDraft(){await screen.findByTestId("udhaar-record-panel");field("udhaar-customer-input","Sample One");field("udhaar-amount-input","20");}
it("uses one synchronous submit lease, even before React paints the disabled button",async()=>{
 f.read.mockResolvedValue({entries:[]});let finish!:(v:unknown)=>void;f.record.mockImplementation(()=>new Promise(r=>finish=r));show();await createDraft();
 const submit=retainedSave();act(()=>{submit();submit();});expect(f.record).toHaveBeenCalledTimes(1);await act(async()=>finish({}));
});
it("a successful save and refresh allow the next fresh record",async()=>{
 f.read.mockResolvedValue({entries:[]});f.record.mockResolvedValue({});show();await createDraft();fireEvent.click(get("udhaar-record-submit-btn"));
 await waitFor(()=>expect(f.read).toHaveBeenCalledTimes(2));await waitFor(()=>expect(get("udhaar-customer-input")).toBeEnabled());
 expect(get("udhaar-customer-input")).toHaveValue("");field("udhaar-customer-input","Sample Two");field("udhaar-amount-input","7");fireEvent.click(get("udhaar-record-submit-btn"));await waitFor(()=>expect(f.record).toHaveBeenCalledTimes(2));
});
it.each([true,false])("returning to an owner during or after an unconfirmed write never enables blind retry (before rejection %s)",async beforeRejection=>{
 f.read.mockResolvedValue({entries:[]});let lose!:(e:Error)=>void;f.record.mockImplementation(()=>new Promise((_resolve,reject)=>lose=reject));const {rerender}=show();await createDraft();fireEvent.click(get("udhaar-record-submit-btn"));
 const switchTo=(token:string)=>rerender(<PrivateReceiptCheck token={token} language="en" allowWrite/>);switchTo("other-owner");await screen.findByTestId("udhaar-record-panel");expect(get("udhaar-customer-input")).toBeEnabled();expect(q("f04-due-unconfirmed")).toBeNull();
 if(beforeRejection)switchTo("synthetic-owner");await act(async()=>lose(new Error("reply lost")));if(!beforeRejection)switchTo("synthetic-owner");
 await screen.findByTestId("f04-due-unconfirmed");expect(q("udhaar-record-panel")).toBeNull();expect(f.record).toHaveBeenCalledTimes(1);
});
it("an old Save cannot apply an edited or restored draft, revoked permission, or the previous owner's words",async()=>{
 f.read.mockResolvedValue({entries:[]});const {rerender}=show();await createDraft();const old=retainedSave();
 field("udhaar-amount-input","30");act(()=>old());field("udhaar-amount-input","20");act(()=>old());const latest=retainedSave();
 rerender(<PrivateReceiptCheck token="synthetic-owner" language="en" allowWrite={false}/>);act(()=>latest());
 rerender(<PrivateReceiptCheck token="second-synthetic" language="en" allowWrite/>);await screen.findByTestId("udhaar-record-panel");
 expect(get("udhaar-customer-input")).toHaveValue("");expect(get("udhaar-amount-input")).toHaveValue("");expect(f.record).not.toHaveBeenCalled();
});
it("does not mint a blind retry after a lost response; a refresh lets this owner only read until an outcome is known",async()=>{
 f.read.mockResolvedValue({entries:[]});f.record.mockRejectedValue(new TypeError("response lost"));const {rerender}=show();await createDraft();
 const prior=retainedSave();act(()=>prior());await screen.findByTestId("f04-due-unconfirmed");
 fireEvent.click(get("f04-due-refresh"));await waitFor(()=>expect(get("f04-due-read-status")).toHaveTextContent("No records with an amount due"));
 act(()=>prior());expect(q("udhaar-record-panel")).toBeNull();expect(f.record).toHaveBeenCalledTimes(1);
 rerender(<PrivateReceiptCheck token="synthetic-owner" language="en" allowWrite={false}/>);rerender(<PrivateReceiptCheck token="synthetic-owner" language="en" allowWrite/>);
 await screen.findByTestId("f04-due-unconfirmed");expect(q("udhaar-record-panel")).toBeNull();
});
it("server review hold retires shown credit and stale collection; explicit refresh needs a fresh selection",async()=>{
 f.read.mockResolvedValue({entries:[row("good","20","5","15")]});f.settle.mockRejectedValueOnce(hold());show();
 const select=await screen.findByTestId("f04-due-select");fireEvent.change(select,{target:{value:"good"}});fireEvent.change(get("udhaar-settle-amount-input"),{target:{value:"5"}});
 const btn=get("udhaar-settle-submit-btn");const prop=Object.keys(btn).find(k=>k.startsWith("__reactProps$"))!;const stale=Reflect.get(btn,prop).onClick;
 fireEvent.click(btn);await waitFor(()=>expect(get("f04-due-read-status")).toHaveTextContent("until they match"));
 expect(q("udhaar-settle-submit-btn")).toBeNull();expect(q("f04-due-records")).toBeNull();act(()=>stale());expect(f.settle).toHaveBeenCalledTimes(1);expect(f.read).toHaveBeenCalledTimes(1);
 fireEvent.click(get("f04-due-refresh"));await waitFor(()=>expect(get("f04-due-select")).toHaveValue(""));expect(q("udhaar-settle-submit-btn")).toBeNull();expect(f.record).not.toHaveBeenCalled();
});

it.each([{needs_review:true},{over_settled_discrepancy_inr:"30.00"}])("explicit dispute cannot look settled or be collected: %j",async flagged=>{
 f.read.mockResolvedValue({entries:[{...row("x","500","500","0"),...flagged}]});show();
 await screen.findByTestId("owner-receipt-inconsistent");expect(q("f04-due-select")).toBeNull();expect(q("f04-due-read-status")).toBeNull();
 expect(q("udhaar-record-panel")).toBeNull();expect(q("udhaar-copy-reminder-x")).toBeNull();expect(f.record).not.toHaveBeenCalled();expect(f.settle).not.toHaveBeenCalled();
});
