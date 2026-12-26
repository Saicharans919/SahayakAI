import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import {EarningOptions} from "./EarningOptions";
import {GoodsOptions} from "./GoodsOptions";
import {sendReviewedOpportunity,sendReviewedGoods} from "../../api/discoveryCompare";
import service from "../../api/earningOpportunity.synthetic.fixture.json";
import goods from "../../api/goodsOpportunity.synthetic.fixture.json";
vi.mock("../../api/discoveryCompare",()=>({sendReviewedOpportunity:vi.fn(),sendReviewedGoods:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const props={locale:"en" as const,token:"synthetic",visit:{},current:()=>true,enter:()=>true};
const q=(s:string)=>screen.getByTestId(s),push=(s:string)=>fireEvent.click(q(s));
const field=(s:string,value:string)=>fireEvent.change(q(s),{target:{value}});
const tw=(s:string)=>"resource-window-"+s;
async function choose(kind:"service"|"goods"){
 const sf=service.cases.find(x=>x.name==="both_mixed"&&x.request.language==="en")!,gf=goods.cases.find(x=>x.name==="both_counted"&&x.request.language==="en")!;
 const earning=kind==="service", p=earning?"earning-offer-":"goods-offer-",row=earning?sf:gf;
 if(earning){vi.mocked(sendReviewedOpportunity).mockResolvedValueOnce(sf.response as never);render(<EarningOptions {...props}/>);}
 else{vi.mocked(sendReviewedGoods).mockResolvedValueOnce(gf.response as never);render(<GoodsOptions {...props}/>);}
 push(p+"open");field(p+(earning?"shape":"item_shape"),earning?"service_task":"tangible_item");
 for(const [k,v] of Object.entries(row.request))if(!["version","purpose","confirmed","language","task_shape","item_shape"].includes(k))field(p+k,String(v));
 push(p+"review");push(p+"send");await screen.findByTestId(p+"result");push(p+"choose-"+(earning?"deliver_task":"make_to_order"));return p;
}
test("chosen job: a borrowed helper changes the actual trial gate; a tentative exact slot is not automatic",async()=>{
 const p=await choose("service");expect(q(p+"start")).toBeVisible();push(tw("helper"));expect(screen.queryByTestId(p+"start")).toBeNull();
 field(tw("ownDay"),"2030-03-05");field(tw("borrowDay"),"2030-03-06");push(tw("check"));expect(q(tw("result"))).toHaveAttribute("data-status","different_days");
 field(tw("borrowDay"),"2030-03-05");field(tw("ownStart"),"11:00");field(tw("ownEnd"),"12:15");field(tw("borrowStart"),"11:15");field(tw("borrowEnd"),"12:00");
 field(tw("minutes"),"46");push(tw("check"));expect(q(tw("result"))).toHaveAttribute("data-status","too_short");expect(screen.queryByTestId(p+"start")).toBeNull();
 field(tw("minutes"),"45");push(tw("check"));expect(q(tw("result"))).toHaveAttribute("data-status","fits");expect(screen.queryByTestId(p+"start")).toBeNull();
 push(tw("use"));expect(q(tw("tentative"))).toHaveTextContent("11:15–12:00");push(p+"start");field(p+"observed","task_discussed");push(p+"review-observation");
 expect(q(p+"observed-next")).toBeVisible();push(tw("change"));expect(screen.queryByTestId(p+"observed-next")).toBeNull();
 expect(screen.queryByTestId(p+"start")).toBeNull();expect(vi.mocked(sendReviewedOpportunity)).toHaveBeenCalledTimes(1);
});
test("chosen maker: unsure borrowed tool or help does not contaminate the other goods route",async()=>{
 const p=await choose("goods");push(tw("both"));field(tw("ownDay"),"2030-03-05");field(tw("borrowDay"),"2030-03-05");push(tw("check"));
 expect(q(tw("need"))).toHaveAttribute("data-field","helperDay");expect(screen.queryByTestId(p+"observed")).toBeNull();
 push(tw("alternate"));expect(q(p+"trial")).toHaveAttribute("data-route","resell_item");expect(q(p+"observed")).toHaveValue("");expect(screen.queryByTestId(tw("result"))).toBeNull();
 push(tw("helper"));push(tw("alternate"));expect(q(p+"trial")).toHaveAttribute("data-route","make_to_order");expect(q(tw("helperDay"))).toHaveValue("");expect(screen.queryByTestId(p+"observed")).toBeNull();expect(vi.mocked(sendReviewedGoods)).toHaveBeenCalledTimes(1);
});