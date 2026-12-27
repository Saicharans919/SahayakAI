import {useCallback,useLayoutEffect,useMemo,useRef,useState} from "react";
import type {CoFounderTurnEntry} from "../screens/CoFounderWorkspace";

export type ReceiptDestination=Readonly<{tab:"plan"|"profit"|"ledger";status:"approved"|"unknown"}>;
export type ReceiptRequest=Readonly<{entry:CoFounderTurnEntry;cardKey:string;destination:ReceiptDestination}>;
type Input={view:string;route:object;owner:object|null;currentPlanScope?:object|null;turns:CoFounderTurnEntry[];navigate:()=>void;registerPrivacy:(fn:()=>void)=>()=>void};
/** Memory-only destination; no draft, money, identity or operation ID enters the URL or destination. */
export function useSignedReceiptNavigation({view,route,owner,currentPlanScope=null,turns,navigate,registerPrivacy}:Input){
  const ticket=useRef<{owner:object;turns:CoFounderTurnEntry[];destination:ReceiptDestination|null;listFor?:object}|null>(null);
  const [epoch,refreshVisit]=useState(0),pageAway=useRef(false);
  const visit=useMemo(()=>({live:false,dispatched:false}),[view,route,owner,turns,currentPlanScope,epoch]);
  const retire=useCallback(()=>{ticket.current=null;},[]);
  useLayoutEffect(()=>{
    visit.live=!!owner&&view==="home"&&!pageAway.current&&document.visibilityState!=="hidden";
    if(!owner||view!=="business"||ticket.current?.owner!==owner||ticket.current.turns!==turns||ticket.current.listFor&&ticket.current.listFor!==currentPlanScope)retire();
    const invalidate=()=>{visit.live=false;retire();refreshVisit(n=>n+1);};
    const onHide=()=>{pageAway.current=true;invalidate();};
    const onShow=()=>{pageAway.current=false;invalidate();};
    const unregister=registerPrivacy(invalidate);
    window.addEventListener("popstate",invalidate);window.addEventListener("pagehide",onHide);window.addEventListener("pageshow",onShow);
    document.addEventListener("visibilitychange",invalidate);
    return ()=>{visit.live=false;unregister();window.removeEventListener("popstate",invalidate);window.removeEventListener("pagehide",onHide);window.removeEventListener("pageshow",onShow);document.removeEventListener("visibilitychange",invalidate);};
  },[visit,owner,view,turns,currentPlanScope,retire,registerPrivacy]);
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
  // A returning founder can open their existing record list; this is not a transaction receipt.
  function openCurrentRecords(){
    if(!owner||!currentPlanScope||view!=="home"||turns.length||!visit.live||visit.dispatched)return;
    visit.dispatched=true;ticket.current={owner,turns,destination:null,listFor:currentPlanScope};navigate();
  }
  function arrivesInLedger(){
    const t=ticket.current;return !!owner&&!!currentPlanScope&&view==="business"&&t?.owner===owner&&t.turns===turns&&t.listFor===currentPlanScope;
  }
  // Peek in the real My Business mount (including lazy retries); consume only after that mount commits.
  function peek():ReceiptDestination|null{
    const t=ticket.current;return !!owner&&view==="business"&&t?.owner===owner&&t.turns===turns?t.destination:null;
  }
  return {open,peek,openCurrentRecords,arrivesInLedger,consume:retire};
}
