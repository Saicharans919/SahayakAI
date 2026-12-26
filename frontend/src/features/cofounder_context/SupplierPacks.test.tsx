import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import {GoodsOptions} from "./GoodsOptions";
import {sendReviewedGoods} from "../../api/discoveryCompare";
import fixture from "../../api/goodsOpportunity.synthetic.fixture.json";
vi.mock("../../api/discoveryCompare",()=>({sendReviewedGoods:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const q=(s:string)=>screen.getByTestId(s),p=(s:string)=>"supplier-packs-"+s,g=(s:string)=>"goods-offer-"+s;
const click=(s:string)=>fireEvent.click(q(s)),change=(s:string,v:string)=>fireEvent.change(q(s),{target:{value:v}});
async function enter(loc:"en"|"te"|"hi",name:string){
 const fx=fixture.cases.find(x=>x.name===name&&x.request.language===loc)!;
 vi.mocked(sendReviewedGoods).mockResolvedValueOnce(fx.response as never);
 const rendered=render(<GoodsOptions locale={loc} visit={{}} token="synthetic" current={()=>true} enter={()=>true}/>);
 click(g("open"));change(g("item"),"Cover");change(g("item_shape"),"tangible_item");
 for(const [key,val] of Object.entries(fx.request))if(!["version","purpose","language","confirmed","item_shape"].includes(key))change(g(key),String(val));
 click(g("review"));click(g("send"));await screen.findByTestId(g("result"));click(g("choose-resell_item"));return rendered;
}
test.each(["en","te","hi"] as const)("signed goods %s actual supplier terms → complete pack cost → no spend question, no second transport",async(loc)=>{
 await enter(loc,"supplier_matched");expect(screen.queryByTestId(p("open"))).toBeNull();change(g("observed"),"supplier_terms");
 expect(screen.queryByTestId(p("open"))).toBeNull();click(g("review-outcome"));click(p("open"));
 expect(q(p("item"))).toHaveValue("Cover");expect(q(p("item"))).toHaveAttribute("readonly");expect(q(p("wanted"))).toHaveValue("");
 for(const [k,v] of Object.entries({saleUnit:"piece",packUnit:"piece",wanted:"7",perPack:"5",minimum:"minimum_packs",minPacks:"3",validFrom:"2032-02-27",validUntil:"2032-02-29",buyOn:"2032-02-29",packPrice:"12.10"}))change(p(k),v);
 click(p("match"));change(p("delivery"),"extra");change(p("delivery-amount"),"6.21");change(p("tax"),"unknown");change(p("other"),"no_extra");click(p("review"));
 expect(q(p("need"))).toHaveAttribute("data-field","tax");expect(q(p("subtotal"))).toHaveTextContent("36.30");expect(screen.queryByTestId(p("outlay"))).toBeNull();
 change(p("tax"),"no_extra");click(p("complete"));click(p("whatIf"));change(p("salePrice"),"5.00");click(p("review"));
 expect(q(p("result"))).toHaveAttribute("data-status","ready");expect(q(p("packs"))).toHaveTextContent("3");expect(q(p("surplus"))).toHaveTextContent("8");
 expect(q(p("outlay"))).toHaveTextContent("42.51");expect(q(p("unpaid"))).toHaveTextContent("35.00");expect(q(p("difference"))).toHaveTextContent("7.51");
 expect(screen.queryByTestId(p("dueOnDay"))).toBeNull();expect(q(p("timingUnknown"))).toBeVisible();
 change(p("payTiming"),"all_on_purchase");click(p("review"));expect(q(p("dueOnDay"))).toHaveTextContent("42.51");
 click(p("smaller"));expect(q(p("question"))).toHaveTextContent("Cover");expect(q(p("question"))).toHaveTextContent("2032-02-29");
 change(p("buyOn"),"2032-03-01");expect(screen.queryByTestId(p("question"))).toBeNull();expect(q(p("complete"))).not.toBeChecked();
 click(p("review"));expect(q(p("result"))).toHaveAttribute("data-status","outside_dates");expect(screen.queryByTestId(p("subtotal"))).toBeNull();
 change(g("observed"),"supplier_unknown");expect(screen.queryByTestId(p("panel"))).toBeNull();click(g("review-outcome"));expect(screen.queryByTestId(p("open"))).toBeNull();
 expect(sendReviewedGoods).toHaveBeenCalledTimes(1);
});
test("counted stock is not a newly received supplier quote",async()=>{
 await enter("en","both_counted");change(g("observed"),"buyer_spec");click(g("review-outcome"));expect(screen.queryByTestId(p("open"))).toBeNull();
});