import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
import {SupplierPackCash} from "./SupplierPackCash";
import type {SelectedTerms} from "./supplierPackCashMath";
const q:SelectedTerms={kind:"reviewed_supplier_pack_choice",option:"original",item:"Sample sleeve",unit:"piece",wantedUnits:7,quotedUnits:15,packs:3,surplusUnits:8,buyOn:"2032-03-01",validFrom:"2032-02-28",validUntil:"2032-03-02",outlayPaise:37874,dueOnBuyDayPaise:37874,timing:"all_on_purchase",evidence:"founder_report_only",actionAuthorized:false};
const id=(s:string)=>"supplier-pack-cash-"+s,get=(s:string)=>screen.getByTestId(id(s)),click=(s:string)=>fireEvent.click(get(s)),edit=(s:string,v:string)=>fireEvent.change(get(s),{target:{value:v}});
beforeEach(()=>{vi.setSystemTime(new Date("2032-02-29T11:00Z"));});afterEach(()=>{cleanup();vi.useRealTimers();});
test.each(["en","te","hi"] as const)("changing selected option clears %s attestation, money, and old review",locale=>{
 const current=()=>true;
 const view=render(<SupplierPackCash choice={q} current={current} locale={locale}/>);click("open");edit("held-on","2032-02-28");edit("amount","300.01");click("reserve");click("review");
 expect(get("result")).toHaveAttribute("data-reason","short");click("smaller");expect(get("next")).toBeVisible();
 const button=get("review"),p=Object.keys(button).find(x=>x.startsWith("__reactProps$"))!,old=(button as any)[p].onClick;
 const later={...q,option:"second" as const,timing:"split_or_later" as const,dueOnBuyDayPaise:null};view.rerender(<SupplierPackCash choice={later} current={current} locale={locale}/>);
 act(()=>old());expect(screen.queryByTestId(id("result"))).toBeNull();click("open");expect(screen.queryByTestId(id("amount"))).toBeNull();click("review");
 expect(get("result")).toHaveAttribute("data-reason","unknown_due");expect(screen.queryByTestId(id("gap"))).toBeNull();click("terms");expect(get("next")).toBeVisible();
 view.rerender(<SupplierPackCash choice={{...q}} current={current} locale={locale}/>);click("open");expect(get("amount")).toHaveValue("");expect(get("reserve")).not.toBeChecked();
});
test("cash edit drops consent and prior recommendation; retained callback cannot restore it",()=>{
 const view=render(<SupplierPackCash choice={q} current={()=>true} locale="en"/>);click("open");edit("held-on","2032-02-29");edit("amount","500");click("reserve");click("review");expect(get("result")).toHaveAttribute("data-reason","covered");edit("amount","450");expect(get("reserve")).not.toBeChecked();expect(screen.queryByTestId(id("result"))).toBeNull();click("review");expect(get("result")).toHaveAttribute("data-reason","unreserved");view.unmount();
});
