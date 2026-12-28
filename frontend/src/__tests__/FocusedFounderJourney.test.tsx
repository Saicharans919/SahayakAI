import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
const id=(s:string)=>"local-founder-"+s;
const el=(s:string)=>screen.getByTestId(id(s));
const click=(s:string)=>fireEvent.click(el(s));
const write=(s:string,value:string)=>fireEvent.change(el(s),{target:{value}});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals()});
function mount(locale:"en"|"te"|"hi"="en"){const task=vi.fn(), records=vi.fn(),fetcher=vi.fn().mockRejectedValue(new Error("Unexpected private network"));vi.stubGlobal("fetch",fetcher);render(<FounderLocalJourney initialLocale={locale} adultConfirmed presentation="focused" onExit={()=>{}} onOpenOwnerTask={task} onOpenRecords={records}/>);return {task,records,fetcher}}
test.each(["en","te","hi"] as const)("a focused existing owner chooses a task instead of a startup questionnaire (%s)",locale=>{
 const {task,fetcher}=mount(locale);expect(screen.queryByTestId(id("opening-line"))).toBeNull();click("mode-operate");expect(screen.getByTestId("private-owner-task-menu")).toBeVisible();expect(screen.queryByTestId(id("offer"))).toBeNull();fireEvent.click(screen.getByTestId("auth-task-stock"));expect(task).toHaveBeenCalledWith("stock");expect(fetcher).not.toHaveBeenCalled();
});
test.each(["en","te","hi"] as const)("a focused discovery begins with skill-based concrete ideas, not demand claims (%s)",locale=>{
 const {fetcher}=mount(locale);click("mode-discover");click("skill-cook");click("skill-idea-0");expect((el("offer") as HTMLTextAreaElement).value.length).toBeGreaterThan(10);click("resource-available");click("step-next");write("unit","meal");click("step-next");expect(el("work")).toBeVisible();expect(el("sell")).not.toBeVisible();click("cash-noSpend");click("review-offer");expect(el("focused-decision")).toBeVisible();expect(el("review-details").closest("details")).not.toHaveAttribute("open");expect(fetcher).not.toHaveBeenCalled();
});
test("quantity reduction preserves reviewed inputs but takes a direct fresh cost review",()=>{
 const {fetcher}=mount();click("mode-critique");write("offer","repair shoes");click("step-next");write("unit","repair");write("quantity","10");write("availableMinutes","60");write("minutesPerUnit","10");click("step-next");write("work","Kurnool");expect(el("sell")).toHaveValue("");click("cash-estimate");click("sell-same-as-work");write("unitCost","80");write("fixedCost","100");write("businessCash","600");click("terms-complete");click("review-offer");expect(el("focused-decision")).toHaveTextContent("₹300.00");click("reduce");expect(el("reduced-review")).toBeVisible();expect(el("unitCost")).toHaveValue("80");expect(el("terms-partial")).toHaveAttribute("aria-pressed","true");expect(screen.queryByTestId(id("offer"))).toBeNull();click("terms-complete");click("review-offer");expect(el("focused-decision")).toHaveTextContent("₹580.00");expect(fetcher).not.toHaveBeenCalled();
});

test("a fitting trial still checks one buyer, with a fresh question after the offer changes",()=>{
 const {fetcher}=mount();click("mode-critique");write("offer","Stitch shirts");click("step-next");write("unit","shirt");write("quantity","3");write("availableMinutes","120");write("minutesPerUnit","20");click("step-next");write("work","Kurnool");click("cash-estimate");click("sell-same-as-work");write("unitCost","50");write("fixedCost","25");write("businessCash","500");click("terms-complete");click("review-offer");
 expect(el("customer-open")).toBeVisible();
 click("seller-check-open");expect(el("seller-check-question")).toHaveTextContent("same job or item");expect(el("seller-check-panel")).not.toHaveTextContent("trading day");click("seller-check-close");
 click("customer-open");click("customer-hypothesis-repeatNeed");write("customer-price","100");click("customer-review-question");click("customer-finding-observedWouldConsider");click("customer-review-finding");
 expect(el("customer-result")).toHaveAttribute("data-evidence","noneAdmitted");
 click("edit");click("jump-0");write("offer","Stitch trousers");click("jump-2");click("review-offer");
 expect(screen.queryByTestId(id("customer-result"))).toBeNull();expect(fetcher).not.toHaveBeenCalled();
});
