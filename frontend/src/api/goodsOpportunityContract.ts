import type {components} from "./schema";
export const makerFields=["can_make","make_materials","make_time","make_handover","make_buyer_reach"] as const;
export const resaleFields=["resale_basis","resale_time","resale_handover","resale_buyer_reach"] as const;
export const goodsFields=[...makerFields,...resaleFields] as const;
export type GoodsField=(typeof goodsFields)[number];
export type GoodsPacket=components["schemas"]["DiscoveryGoodsRequest"];
export type GoodsOption=components["schemas"]["DiscoveryGoodsOption"];
export type GoodsRoute=GoodsOption["route"];
type GeneratedGoods=components["schemas"]["DiscoveryGoodsResponse"];
export type GoodsResult=Omit<GeneratedGoods,"options">&{options:[]|[GoodsOption,GoodsOption]};
type Fit<T extends true>=T;export type GoodsContractMatches=Fit<GoodsResult extends GeneratedGoods?true:false>;
export function goodsValues(key:GoodsField):readonly string[]{
  return key==="resale_basis"?["counted_matching_stock","matched_supplier_offer","supplier_lead","none","unknown"]:
    key.endsWith("_buyer_reach")?["requested_help","reachable_not_asked","no_one_reachable","unknown"]:["yes","no","unknown"];
}
export function prepareGoods(input:GoodsPacket):GoodsPacket{
  const ks=["version","purpose","confirmed","language","item_shape",...goodsFields] as const;
  if(!input||Object.keys(input).length!==ks.length||!ks.every(k=>Object.hasOwn(input,k)))throw Error("Invalid reviewed goods fields");
  const p=Object.fromEntries(ks.map(k=>[k,input[k]])) as GoodsPacket;
  if(p.version!=="discovery_goods_v3"||p.purpose!=="compare_goods_offer_hypotheses"||p.confirmed!==true||
    !["en","te","hi"].includes(p.language)||!["tangible_item","outside","unknown"].includes(p.item_shape)||
    !goodsFields.every(k=>goodsValues(k).includes(p[k]))||(p.item_shape!=="tangible_item"&&goodsFields.some(k=>p[k]!=="unknown")))
    throw Error("Invalid reviewed goods fields");
  return Object.freeze(p);
}
export function expectedGoods(p:GoodsPacket):GoodsResult{
  const header={version:p.version,language:p.language,evidence:"founder_report_only",action_authorized:false} as const;
  if(p.item_shape!=="tangible_item")return {...header,options:[],next:p.item_shape==="outside"?"outside_scope":"clarify_shape",question:p.item_shape==="unknown"?"item_shape":null};
  const get=(route:GoodsRoute,fs:readonly GoodsField[]):GoodsOption=>{
    const blocked_by=fs.filter(k=>["no","none","no_one_reachable"].includes(p[k])),unknowns=fs.filter(k=>p[k]==="unknown");
    if(blocked_by.length||unknowns.length)return {route,state:blocked_by.length?"blocked":"unknown",blocked_by,unknowns,next_test:null};
    let state:GoodsOption["state"],next_test:GoodsOption["next_test"];
    if(route==="make_to_order"){const asked=p.make_buyer_reach==="requested_help";state=asked?"scope_item":"ask_interest";next_test=asked?"scope_one_made_item":"ask_if_made_item_wanted";}
    else if(p.resale_basis==="matched_supplier_offer"){state="verify_supplier";next_test="check_supplier_item_terms";}
    else if(p.resale_basis==="supplier_lead"){state="ask_supplier";next_test="ask_supplier_about_item";}
    else {const asked=p.resale_buyer_reach==="requested_help";state=asked?"scope_item":"ask_interest";next_test=asked?"review_one_stock_item":"ask_if_stock_item_wanted";}
    return {route,state,blocked_by,unknowns,next_test};
  };
  const options:[GoodsOption,GoodsOption]=[get("make_to_order",makerFields),get("resell_item",resaleFields)];
  const a=options.filter(o=>o.next_test!==null),u=options.filter(o=>o.state==="unknown").sort((a,b)=>a.unknowns.length-b.unknowns.length);
  return {...header,options,next:a.length===2?"compare_goods":a.length? a[0].route==="make_to_order"?"test_make":"test_resale":u.length?"clarify_constraints":"neither_now",
    question:u[0]?.unknowns[0]??null};
}