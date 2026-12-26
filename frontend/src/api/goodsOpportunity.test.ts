import {describe,expect,it} from "vitest";
import fixtures from "./goodsOpportunity.synthetic.fixture.json";
import {expectedGoods,prepareGoods,type GoodsPacket} from "./goodsOpportunityContract";
describe("frozen registered signed goods bytes, no raw fields",()=>{
 for(const f of fixtures.cases)it(f.name+" "+f.request.language,()=>{
  const v=f.request as GoodsPacket;expect(expectedGoods(v)).toEqual(f.response);
  if(v.item_shape==="tangible_item")expect(prepareGoods(v)).toEqual(v);else expect(()=>prepareGoods(v)).toThrow(); // No export of irrelevant facts in out-of-scope fixture packets.
 });
 it("does not serialize private labels, quantities or stale supplier promises as request facts",()=>{
  const base=fixtures.cases[0].request;
  for(const extra of [{item:"private"},{price:100},{action_authorized:true},{resale_basis:"ordered"},{can_make:"probably"},{item_shape:"outside"}])
   expect(()=>prepareGoods({...base,...extra} as GoodsPacket)).toThrow();
 });
});