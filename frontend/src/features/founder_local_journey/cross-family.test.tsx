import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BlueprintApp } from "../../BlueprintApp";
import { editFamily, emptyFamilyDraft, familyPick, type Family, type FamilyEdit } from "./cross-family";

afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const get=(k:string)=>screen.getByTestId(k), click=(k:string)=>fireEvent.click(get(k));
const id=(k:string)=>"local-founder-families-"+k;
const change=(k:string,v:string)=>fireEvent.change(get(id(k)),{target:{value:v}});
function savedClick(node:HTMLElement){
 const p=Object.keys(node).find(k=>k.startsWith("__reactProps$"));if(!p)throw new Error("missing mounted callback");
 return Reflect.get(node,p).onClick as ()=>void;
}
async function open(locale:"en"|"te"|"hi"){
 render(<BlueprintApp/>);click("start-select-"+locale);click("audience-adult");await screen.findByTestId("local-founder-route",{}, {timeout:8000});click("local-founder-mode-discover");click(id("open"));
}
function fill(f:Family, name:string) {
 change(f+"-route",f==="service"?"deliver_task":"make_to_order");change(f+"-name",name);change(f+"-ready","yes");
 change(f+"-assets","yes");change(f+"-time","yes");if(f==="goods")change("goods-handover","yes");
 change(f+"-reach",f==="service"?"requested_help":"reachable_not_asked");
}
it.each(["en","te","hi"] as const)("takes an exact choice from the real adult entry through critique and a no-spend check in %s",async locale=>{
 const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);const save=vi.spyOn(Storage.prototype,"setItem");
 await open(locale);expect(screen.queryByTestId(id("option-service"))).toBeNull();expect(screen.queryByTestId(id("option-goods"))).toBeNull();
 fill("service","Bag repair");expect(get(id("option-service"))).toBeVisible();expect(screen.queryByTestId(id("option-goods"))).toBeNull();
 fill("goods","Bag repair");expect(get(id("option-service"))).toBeVisible();expect(get(id("option-goods"))).toBeVisible();
 expect(get(id("service-route"))).toBeVisible();expect(get(id("service-name"))).not.toBeVisible();
 expect(get(id("goods-name"))).toBeVisible();click(id("service-details"));
 expect(get(id("service-name"))).toBeVisible();expect(get(id("service-name"))).toHaveValue("Bag repair");
 expect(get(id("goods-name"))).not.toBeVisible();click(id("goods-details"));
 expect(get(id("goods-name"))).toBeVisible();expect(get(id("goods-name"))).toHaveValue("Bag repair");
 const stale=savedClick(get(id("choose-service")));click(id("choose-goods"));
 expect(get(id("chosen"))).toHaveTextContent("Bag repair");click("local-founder-customer-open");expect(get("local-founder-customer-panel")).toHaveTextContent("Bag repair");
 expect(get(id("chosen"))).not.toBeVisible();
 click("local-founder-review-details");expect(get(id("chosen"))).toBeVisible();
 click(id("change"));expect(screen.queryByTestId("local-founder-customer-panel")).toBeNull();expect(get(id("goods-name"))).toHaveValue("Bag repair");
 act(()=>stale());expect(screen.queryByTestId(id("chosen"))).toBeNull();
 click(id("choose-service"));expect(get(id("chosen"))).toHaveTextContent("Bag repair");expect(screen.queryByTestId("local-founder-customer-panel")).toBeNull();
 expect(get("local-founder-customer-open")).toBeVisible();expect(save).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
});
it.each(["supplier_lead","matched_supplier_offer"])("takes a %s to its supplier check, not buyer pricing",async basis=>{
 await open("en");change("goods-route","resell_item");change("goods-name","Cloth bag");change("goods-basis",basis);
 change("goods-time","yes");change("goods-handover","yes");change("goods-reach","reachable_not_asked");
 click(id("choose-goods"));expect(get(id("supplier-first"))).toBeVisible();expect(screen.queryByTestId("local-founder-customer-open")).toBeNull();
 click(id("change"));change("goods-basis","counted_matching_stock");click(id("choose-goods"));
 expect(screen.queryByTestId(id("supplier-first"))).toBeNull();expect(get("local-founder-customer-open")).toBeVisible();
});
it("keeps supplier leads as a supplier check; evidence from a retired route cannot make another feasible",()=>{
 let d=emptyFamilyDraft;
 const edit=(field:FamilyEdit["field"],value:string)=>d=editFamily(d,{type:"familyEdit",family:"goods",field,value});
 edit("route","resell_item");edit("name","Cloth bag");edit("time","yes");edit("handover","yes");edit("basis","supplier_lead");
 expect(familyPick(d,"goods")).toBeNull();edit("reach","reachable_not_asked");expect(familyPick(d,"goods")?.test).toBe("ask_supplier_about_item");
 edit("basis","counted_matching_stock");expect(familyPick(d,"goods")?.test).toBe("ask_if_stock_item_wanted");
 edit("name","Another bag");expect(familyPick(d,"goods")).toBeNull();expect(d.goods.basis).toBe("unknown");
 edit("name","Cloth bag");expect(familyPick(d,"goods")).toBeNull();
 edit("route","make_to_order");expect(familyPick(d,"goods")).toBeNull();edit("route","resell_item");expect(familyPick(d,"goods")).toBeNull();
});
