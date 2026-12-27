import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {BlueprintApp} from "../BlueprintApp";
const by=(s:string)=>screen.getByTestId(s), get=(s:string)=>by("local-founder-"+s), absent=(s:string)=>screen.queryByTestId("local-founder-"+s);
const tap=(s:string)=>fireEvent.click(get(s)),fill=(s:string,v:string)=>fireEvent.change(get(s),{target:{value:v}});
const stale=(node:HTMLElement)=>{const k=Object.keys(node).find(x=>x.startsWith("__reactProps$"));if(!k)throw Error("missing");const invoke=Reflect.get(node,k).onClick;return ()=>invoke({preventDefault:()=>{}});};
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it.each(["en","te","hi"])("guides the actual %s offer, keeping facts across steps and reviewing only deliberately",async l=>{
 const network=vi.fn();vi.stubGlobal("fetch",network);const storage=vi.spyOn(Storage.prototype,"setItem");
 render(<BlueprintApp/>);fireEvent.click(by("start-select-"+l));fireEvent.click(by("audience-adult"));await screen.findByTestId("local-founder-route",{}, {timeout:8000});tap("mode-critique");
 expect(get("offer")).toBeVisible();expect(absent("quantity")).toBeNull();expect(absent("review-offer")).toBeNull();
 fill("offer","Mend a bag");const old=stale(get("step-next"));tap("step-next");expect(get("quantity")).toBeVisible();expect(absent("offer")).toBeNull();
 fill("unit","bag");fill("quantity","2");tap("step-next");expect(get("review-offer")).toBeVisible();expect(absent("quantity")).toBeNull();
 act(()=>old());expect(get("review-offer")).toBeVisible();tap("step-back");expect(get("quantity")).toHaveValue("2");tap("step-back");expect(get("offer")).toHaveValue("Mend a bag");
 tap("jump-2");tap("cash-noSpend");tap("review-offer");expect(get("accepted")).toHaveAttribute("data-intent","critique");expect(get("authored-offer")).toHaveTextContent("Mend a bag");
 tap("amounts-visibility");expect(screen.queryByText("Mend a bag")).toBeNull();expect(network).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();
});
it("can revisit other steps after an error, while a fresh final review still returns to the invalid quantity",async()=>{
 render(<BlueprintApp/>);fireEvent.click(by("start-select-en"));fireEvent.click(by("audience-adult"));await screen.findByTestId("local-founder-route",{}, {timeout:8000});tap("mode-critique");fill("offer","Mend a bag");
 tap("step-next");fill("quantity","abc");expect(get("quantity")).toHaveFocus();tap("step-back");expect(get("offer")).toHaveValue("Mend a bag");
 tap("jump-2");tap("review-offer");expect(get("quantity")).toHaveFocus();expect(get("neutral-issue")).toBeVisible();expect(absent("accepted")).toBeNull();
 tap("jump-0");expect(get("offer")).toBeVisible();tap("jump-1");fill("quantity","2");expect(get("quantity")).toHaveValue("2");expect(absent("neutral-issue")).toBeNull();
});
it("takes a blank final review back to the offer and focuses it",async()=>{
 render(<BlueprintApp/>);fireEvent.click(by("start-select-en"));fireEvent.click(by("audience-adult"));await screen.findByTestId("local-founder-route",{}, {timeout:8000});tap("mode-operate");tap("jump-2");tap("review-offer");
 expect(get("offer")).toHaveFocus();expect(absent("review-offer")).toBeNull();expect(get("neutral-issue")).toBeVisible();});
