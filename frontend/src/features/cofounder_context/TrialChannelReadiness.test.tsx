import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import {TrialChannelReadiness} from "./TrialChannelReadiness";
import {blankChannelDraft,blankChannelReport,reviewChannelReadiness as review,type ChannelDraft,type ChannelReport,type ChannelSource} from "./channelReadiness";
const DAY="2032-02-29",OLD="2032-02-28";
const works=(source:ChannelSource="own_check"):ChannelReport=>({status:"reported_works",source,checkedOn:DAY,scopeConfirmed:true});
const base=(locale:ChannelDraft["locale"]="en"):ChannelDraft=>({
  ...blankChannelDraft(locale,"Cloth cover"),route:"compare",asOf:DAY,workArea:"Kurnool",sellArea:"Vijayawada",destination:"500020",platform:"Fictional Platform",
  direct:works("buyer_confirmed"),seller:works("platform_written"),delivery:works("platform_support"),
  fees:{enabled:true,gross:"300",fee:"40",deliveryCharge:"10",source:"platform_written",checkedOn:DAY,scopeConfirmed:true,afterPaymentOnly:true,distinct:true},
});
const no=(r:ChannelReport):ChannelReport=>({...r,status:"reported_unavailable"});
test("inter-area route is not restricted to work or selling district; onboarding and buyer destination distinct",()=>{
  const d=base(),r=review(d);
  expect([r.direct.state,r.seller.state,r.delivery.state,r.marketplace.state]).toEqual(Array(4).fill("reported_works"));
  expect(r.next).toBe("compare_routes");expect(r.fees).toEqual({grossPaise:30000,feePaise:4000,deliveryChargePaise:1000,afterChargesPaise:25000});
  expect(r.evidence).toBe("founder_report_only");expect(r.action_authorized).toBe(false);
  const n=review({...d,seller:no(d.seller)});expect(n.marketplace.state).toBe("reported_unavailable");expect(n.delivery.state).toBe("reported_works");
  expect(n.next).toBe("review_direct");expect(n.fees).toBeNull();
});
test("direct pickup needs neither platform nor work/destination place; either marketplace check holds independently",()=>{
  const d=base(),direct=review({...d,route:"direct",platform:"",workArea:"",destination:"",seller:blankChannelReport(),delivery:blankChannelReport()});
  expect(direct.direct.state).toBe("reported_works");expect(direct.marketplace.state).toBe("not_selected");expect(direct.fees).toBeNull();
  const m=review({...d,route:"marketplace",seller:{...d.seller,checkedOn:OLD}});
  expect(m.seller.question).toBe("seller_checkedOn");expect(m.delivery.state).toBe("reported_works");expect(m.next).toBe("check_seller");
  const dest=review({...d,route:"marketplace",destination:""});expect(dest.seller.state).toBe("reported_works");expect(dest.delivery.question).toBe("destination");
  expect(dest.next).toBe("check_delivery");
  const absent=review({...d,route:"marketplace",workArea:""});expect(absent.seller.question).toBe("workArea");expect(absent.delivery.state).toBe("reported_works");
  expect(absent.fees).toBeNull();
});
test("report provenance and exact scope/date are required; invalid days and unknown source don't become current",()=>{
  const d=base();
  for(const [report,question] of [[{...d.seller,source:"buyer_confirmed"},"seller_source"],
    [{...d.seller,scopeConfirmed:false},"seller_scopeConfirmed"],[{...d.seller,status:"unknown"},"seller_status"],
    [{...d.seller,checkedOn:"2032-02-30"},"seller_checkedOn"]] as const){
    const r=review({...d,seller:report});expect(r.seller.question).toBe(question);expect(r.direct.state).toBe("reported_works");expect(r.fees).toBeNull();
  }
  expect(review({...d,asOf:"1900-02-29"}).direct.question).toBe("asOf");
  expect(review({...d,destination:"phone:9999999999"}).delivery.question).toBe("destination");
  expect(review({...d,sellArea:"123456"}).seller.state).toBe("reported_works"); // label, never locality inference
});
test("fees only current matching reported market, exact complete separate terms, never a paid or profit assertion",()=>{
  const d=base();
  for(const patch of [{checkedOn:OLD},{source:"unknown" as const},{scopeConfirmed:false},{afterPaymentOnly:false},{distinct:false},{fee:""},{fee:"1.999"}]){
    expect(review({...d,fees:{...d.fees,...patch}}).fees).toBeNull();
  }
  expect(review({...d,fees:{...d.fees,gross:"0",fee:"0.01",deliveryCharge:"0"}}).fees?.afterChargesPaise).toBe(-1);
  expect(review({...d,fees:{...d.fees,fee:"0",deliveryCharge:"0"}}).fees?.afterChargesPaise).toBe(30000);
  expect(review({...d,delivery:no(d.delivery)}).fees).toBeNull();
});
const id=(k:string)=>"trial-channel-"+k,q=(k:string)=>screen.getByTestId(id(k)),set=(k:string,value:string)=>fireEvent.change(q(k),{target:{value}}),click=(k:string)=>fireEvent.click(q(k));
const digit=(value:string,l:ChannelDraft["locale"])=>value.replace(/[0-9]/g,c=>String.fromCharCode(Number(c)+(l==="te"?0xc66:l==="hi"?0x966:48)));
function complete(kind:"direct"|"seller"|"delivery",source:ChannelSource){set(kind+"-status","reported_works");set(kind+"-source",source);
  set(kind+"-checkedOn",DAY);click(kind+"-scopeConfirmed");}
function mount(locale:ChannelDraft["locale"]="en"){
  const fetch=vi.fn(()=>Promise.reject(Error("No actual network")));vi.stubGlobal("fetch",fetch);const storage=vi.spyOn(Storage.prototype,"setItem");
  let active=true;render(<TrialChannelReadiness locale={locale} subject="Cloth cover" scope={{}} current={()=>active}/>);
  click("open");return {fetch,storage,revoke:()=>{active=false;}};
}
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
test.each(["en","te","hi"] as const)("direct then separate marketplace and exact %s charges; affected scope changes retire only dependent checks",locale=>{
  const spy=mount(locale);set("route","direct");expect(screen.queryByTestId(id("platform"))).toBeNull();expect(screen.queryByTestId(id("destination"))).toBeNull();
  expect(q("activity")).toHaveValue("Cloth cover");set("asOf",DAY);set("sellArea","Vijayawada");complete("direct","buyer_confirmed");click("review");
  expect(q("direct-result")).toHaveAttribute("data-state","reported_works");expect(screen.queryByTestId(id("marketplace-result"))).toBeNull();
  set("route","compare");expect(screen.queryByTestId(id("result"))).toBeNull();set("workArea","Kurnool");set("platform","Fictional Platform");set("destination","500020");
  complete("seller","platform_written");click("review");expect(q("seller-result")).toHaveAttribute("data-state","reported_works");
  expect(q("delivery-result")).toHaveAttribute("data-question","delivery_status");expect(q("next")).toHaveAttribute("data-next","review_direct");
  complete("delivery","platform_support");click("fees-enable");for(const [k,value] of [["gross","300"],["fee","40"],["deliveryCharge","10"]])set(k,digit(value,locale));
  set("fees-source","platform_written");set("fees-checkedOn",DAY);click("fees-scopeConfirmed");click("fees-afterPaymentOnly");click("fees-distinct");click("review");
  expect(q("next")).toHaveAttribute("data-next","compare_routes");expect(q("after-charges").textContent).toContain(digit("250.00",locale));
  set("workArea","Warangal");expect(screen.queryByTestId(id("result"))).toBeNull();expect(q("seller-status")).toHaveValue("unknown");
  expect(q("delivery-status")).toHaveValue("reported_works");expect(q("direct-status")).toHaveValue("reported_works");click("review");
  expect(q("seller-result")).toHaveAttribute("data-question","seller_status");expect(q("delivery-result")).toHaveAttribute("data-state","reported_works");
  expect(screen.queryByTestId(id("after-charges"))).toBeNull();complete("seller","platform_written");set("destination","523316");
  expect(q("seller-status")).toHaveValue("reported_works");expect(q("delivery-status")).toHaveValue("unknown");expect(q("direct-status")).toHaveValue("reported_works");
  click("review");expect(q("delivery-result")).toHaveAttribute("data-question","delivery_status");
  expect(spy.fetch).not.toHaveBeenCalled();expect(spy.storage).not.toHaveBeenCalled();
});
test("stale review callbacks after edit, close or revoked chosen trial cannot display a prior channel",()=>{
  const spy=mount();set("route","direct");set("asOf",DAY);set("sellArea","Kurnool");complete("direct","own_check");
  const node=q("review"),k=Object.keys(node).find(x=>x.startsWith("__reactProps$"));const old=k&&Reflect.get(node,k).onClick;
  set("sellArea","Hyderabad");act(()=>old());expect(screen.queryByTestId(id("result"))).toBeNull();
  click("review");expect(q("direct-result")).toHaveAttribute("data-question","direct_status");
  click("close");act(()=>old());expect(screen.queryByTestId(id("panel"))).toBeNull();click("open");spy.revoke();set("route","compare");
  expect(q("route")).toHaveValue("unknown");expect(spy.fetch).not.toHaveBeenCalled();
});
