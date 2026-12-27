import {useCallback,useLayoutEffect,useMemo,useRef} from "react";
import type {CoFounderTurnEntry} from "../screens/CoFounderWorkspace";

export type ReceiptDestination=Readonly<{tab:"plan"|"profit"|"ledger";status:"approved"|"unknown"}>;
export type ReceiptRequest=Readonly<{entry:CoFounderTurnEntry;cardKey:string;destination:ReceiptDestination}>;
type Input={view:string;route:object;owner:object|null;turns:CoFounderTurnEntry[];navigate:()=>void;registerPrivacy:(fn:()=>void)=>()=>void};
/** Memory-only destination; no draft, money, identity or operation ID enters the URL or destination. */
export function useSignedReceiptNavigation({view,route,owner,turns,navigate,registerPrivacy}:Input){
  const ticket=useRef<{owner:object;turns:CoFounderTurnEntry[];destination:ReceiptDestination}|null>(null);
  const visit=useMemo(()=>({live:false,dispatched:false}),[view,route,owner,turns]);
  const retire=useCallback(()=>{ticket.current=null;},[]);
  useLayoutEffect(()=>{
    visit.live=!!owner&&view==="home";
    if(!owner||view!=="business"||ticket.current?.owner!==owner||ticket.current.turns!==turns)retire();
    const invalidate=()=>{visit.live=false;retire();};
    const onVisibility=()=>{if(document.visibilityState==="hidden")invalidate();};
    const unregister=registerPrivacy(invalidate);
    window.addEventListener("popstate",invalidate);window.addEventListener("pagehide",invalidate);
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{visit.live=false;unregister();window.removeEventListener("popstate",invalidate);window.removeEventListener("pagehide",invalidate);document.removeEventListener("visibilitychange",onVisibility);};
  },[visit,owner,view,turns,retire,registerPrivacy]);
  function open({entry,cardKey,destination}:ReceiptRequest){
    if(!owner||view!=="home"||!visit.live||visit.dispatched||!turns.includes(entry)||entry.example)return;
    const state=cardKey===entry.turn.turn_id?entry:entry.subCards?.[cardKey];
    if(!state||state.status!==destination.status||(state.status!=="approved"&&state.status!=="unknown"))return;
    const proposals=[entry.turn.proposal,...(entry.extraProposals??[])];
    const matches=proposals.flatMap((p,i)=>{
      if(!p)return [];
      if(p.intent==="record_money")return (p.money_drafts??[]).filter(d=>!!d.action_id&&cardKey.length<=120&&cardKey==="cofounder-"+entry.turn.turn_id+"-"+d.action_id).map(()=>"ledger");
      if(cardKey!==(i===0?entry.turn.turn_id:p.proposal_id))return [];
      return p.intent==="plan_profit"?["profit"]:p.intent==="explore_business"?["plan"]:[];
    });
    if(matches.length!==1||matches[0]!==destination.tab)return;
    visit.dispatched=true;ticket.current={owner,turns,destination};navigate();
  }
  // Peek in the real My Business mount (including lazy retries); consume only after that mount commits.
  function peek():ReceiptDestination|null{
    const t=ticket.current;return !!owner&&view==="business"&&t?.owner===owner&&t.turns===turns?t.destination:null;
  }
  return {open,peek,consume:retire};
}
