import {lazy,Suspense,useLayoutEffect,useRef,useState} from "react";
import type {EarningLiteralSource} from "./earningLiteral";
type Props={locale:"en"|"te"|"hi";token:string;visit:object;current:()=>boolean;source?:EarningLiteralSource};
const Service=import.meta.env.VITE_ENABLE_REVIEWED_DISCOVERY_OFFERS==="true"?lazy(()=>import("./EarningOptions").then(m=>({default:m.EarningOptions}))):null;
const Goods=import.meta.env.VITE_ENABLE_REVIEWED_DISCOVERY_GOODS==="true"?lazy(()=>import("./GoodsOptions").then(m=>({default:m.GoodsOptions}))):null;
const Compare=Service&&Goods?lazy(()=>import("./SignedInFamilyComparison").then(m=>({default:m.SignedInFamilyComparison}))):null;
export function DiscoveryEarningLanes(p:Props){
  const [v,set]=useState<{service:number;goods:number}>({service:0,goods:0}),live=useRef<typeof v|null>(v);
  useLayoutEffect(()=>{live.current=v;return()=>{live.current=null;};},[v]);
  function active(k:keyof typeof v){return !!live.current&&live.current[k]===v[k]&&p.current()&&!!live.current&&live.current[k]===v[k];}
  function enter(k:keyof typeof v){if(!active(k)||!live.current)return false;
    const other=k==="goods"?"service":"goods";const next={...live.current,[other]:live.current[other]+1};live.current=next;set(next);return true;}
  const legacy=<>{Service&&<Service key={"s"+v.service} {...p} current={()=>active("service")} enter={()=>enter("service")}/>}
    {Goods&&<Goods key={"g"+v.goods} {...p} current={()=>active("goods")} enter={()=>enter("goods")}/>}</>;
  return <Suspense fallback={null}>{Compare?<Compare {...p}>{legacy}</Compare>:legacy}</Suspense>;
}