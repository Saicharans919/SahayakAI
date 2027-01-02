import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BlueprintApp } from "../../BlueprintApp";
import FounderLocalJourney from "./index";
import { opportunityCopy } from "../cofounder_context/opportunity-copy";
import { goodsCopy } from "../cofounder_context/goods-copy";
import { editFamily, emptyFamilyDraft, familyPick, familyAssessment, type Family, type FamilyEdit } from "./cross-family";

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


it.each([
 {family:"service",route:"deliver_task",unknown:"can_deliver",field:"time",no:"no",blocked:"delivery_time"},
 {family:"service",route:"guide_one_step",unknown:"can_guide",field:"assets",no:"no",blocked:"guidance_assets"},
 {family:"goods",route:"make_to_order",unknown:"can_make",field:"handover",no:"no",blocked:"make_handover"},
 {family:"goods",route:"resell_item",unknown:"resale_basis",field:"reach",no:"no_one_reachable",blocked:"resale_buyer_reach"},
] as const)("uses the original gate for $route and checks a known limit before earlier unknowns",({family,route,unknown,field,no,blocked})=>{
 let d=emptyFamilyDraft;
 const edit=(field:FamilyEdit["field"],value:string)=>d=editFamily(d,{type:"familyEdit",family,field,value});
 edit("route",route);
 expect(familyAssessment(d,family)).toBeNull();
 edit("name","Practice bag");
 expect(familyAssessment(d,family)).toEqual({kind:"check",check:{family,route,name:"Practice bag",status:"unknown",fact:unknown}});
 edit(field,no);
 expect(familyAssessment(d,family)).toEqual({kind:"check",check:{family,route,name:"Practice bag",status:"blocked",fact:blocked}});
 expect(familyPick(d,family)).toBeNull();
 edit("name","Another practice idea");
 expect(familyAssessment(d,family)).toEqual({kind:"check",check:{family,route,name:"Another practice idea",status:"unknown",fact:unknown}});
 edit("route",family==="service"?(route==="guide_one_step"?"deliver_task":"guide_one_step"):(route==="resell_item"?"make_to_order":"resell_item"));
 expect(familyAssessment(d,family)).toBeNull();
 edit("name","phone: 1234567890");
 expect(familyAssessment(d,family)).toBeNull();
 expect(familyPick(d,family)).toBeNull();
});

it.each(["en","te","hi"] as const)("makes an actionable comparison discoverable in the focused entry, without choosing a blocked idea (%s)",locale=>{
 const fetcher=vi.fn(),exit=vi.fn();vi.stubGlobal("fetch",fetcher);const save=vi.spyOn(Storage.prototype,"setItem");
 render(<FounderLocalJourney presentation="focused" adultConfirmed initialLocale={locale} onExit={exit}/>);
 click("local-founder-mode-discover");
 expect(get(id("open"))).toBeVisible();
 click("local-founder-skill-cook");
 expect(get(id("open"))).toBeVisible();
 click(id("open"));
 const l=locale==="en"?0:locale==="te"?1:2;
 change("goods-route","make_to_order");change("goods-name","Cloth bag");
 const check=()=>get(id("check-goods"));
 expect(check()).toBeVisible();expect(check()).toHaveAttribute("data-check-fact","can_make");
 expect(check()).toHaveAttribute("data-check-status","unknown");
 expect(check()).toHaveTextContent(goodsCopy.can_make[l]);
 expect(check().querySelectorAll("button, a, input, select")).toHaveLength(0);
 change("goods-assets","no");
 expect(check()).toHaveAttribute("data-check-fact","make_materials");
 expect(check()).toHaveAttribute("data-check-status","blocked");
 expect(check()).toHaveTextContent(goodsCopy.make_materials[l]);
 expect(screen.queryByTestId(id("choose-goods"))).toBeNull();
 fill("service","Bag repair");
 expect(get(id("option-service"))).toBeVisible();
 expect(check()).toBeVisible();expect(check()).toHaveAttribute("data-check-status","blocked");
 const oldChoice=savedClick(get(id("choose-service")));
 change("service-time","no");
 expect(get(id("check-service"))).toHaveAttribute("data-check-fact","delivery_time");
 expect(get(id("check-service"))).toHaveTextContent(opportunityCopy.delivery_time[l]);
 expect(screen.queryByTestId(id("choose-service"))).toBeNull();
 act(oldChoice);expect(screen.queryByTestId(id("chosen"))).toBeNull();
 click(id("goods-details"));change("goods-name","Different bag");
 expect(check()).toHaveAttribute("data-check-status","unknown");
 expect(check()).toHaveAttribute("data-check-fact","can_make");
 expect(check()).not.toHaveTextContent("Cloth bag");
 click("local-founder-amounts-visibility");
 expect(screen.queryByTestId(id("check-goods"))).toBeNull();
 expect(screen.queryByTestId(id("panel"))).toBeNull();
 click("local-founder-amounts-visibility");act(oldChoice);
 expect(screen.queryByTestId(id("chosen"))).toBeNull();
 click(id("open"));
 expect(screen.queryByTestId(id("check-goods"))).toBeNull();
 change("service-route","guide_one_step");change("service-name","Guide a knot");
 expect(get(id("check-service"))).toHaveAttribute("data-check-fact","can_guide");
 click("local-founder-language-"+(locale==="hi"?"en":"hi"));
 const switchConfirm=screen.queryByTestId("local-founder-language-switch-clear");
 if(switchConfirm)fireEvent.click(switchConfirm);
 expect(screen.queryByTestId(id("panel"))).toBeNull();
 expect(screen.queryByTestId(id("check-service"))).toBeNull();
 expect(screen.queryByTestId(id("chosen"))).toBeNull();
 if(screen.queryByTestId("local-founder-adult"))click("local-founder-adult");
 click("local-founder-mode-discover");click(id("open"));
 change("goods-route","resell_item");change("goods-name","Cloth bag");
 change("goods-basis","none");expect(get(id("check-goods"))).toHaveAttribute("data-check-fact","resale_basis");
 click("local-founder-exit");expect(exit).toHaveBeenCalledTimes(1);
 expect(screen.queryByTestId(id("check-goods"))).toBeNull();
 expect(fetcher).not.toHaveBeenCalled();expect(save).not.toHaveBeenCalled();
});
