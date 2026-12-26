import {useLayoutEffect,useMemo,useRef,useState,type ReactNode} from "react";
import type {Loc} from "../../api/earningOpportunityContract";
import {checkOfferLabel} from "../f04_operate/customer-offer-model";
import {ChosenFamily,FamilyComparison,familyText} from "../founder_local_journey/cross-family-view";
import {editFamily,emptyFamilyDraft,familyPick,goodsFacts,serviceFacts,type Family,type FamilyDraft,type GoodsFamilyFacts,type Pick,type ServiceFamilyFacts} from "../founder_local_journey/cross-family";
import {EarningOptions} from "./EarningOptions";
import {GoodsOptions} from "./GoodsOptions";

type View = {kind:"menu"}|{kind:"compare";draft:FamilyDraft}|{kind:"chosen";draft:FamilyDraft;pick:Pick}
 |{kind:"service";seed:ServiceFamilyFacts}|{kind:"goods";seed:GoodsFamilyFacts};
type Frame = {view:View};
type Props = {locale:Loc;token:string;visit:object;current:()=>boolean;children:ReactNode};
const words = {
 fresh:["Start a new comparison. This replaces any unfinished option below.","కొత్త పోలిక మొదలుపెట్టండి. కింద పూర్తి కాని ఎంపిక ఉంటే అది తొలగిపోతుంది.","नई तुलना शुरू करें। नीचे कोई अधूरा विकल्प है, तो उसकी जगह यह खुलेगा।"],
 detail:["Review my answers for this option","ఈ ఎంపికకు నా జవాబులు చూసుకుంటాను","इस विकल्प के लिए अपने जवाब जाँचूँ"],
 next:["You can try this first check without sending anything. For more detail, review only this option’s answers. Its name stays on this screen.","ఏమీ పంపకుండానే ఈ మొదటి పని చేసి చూడవచ్చు. మరింత వివరంగా చూడాలంటే ఈ ఎంపిక జవాబులు చూసుకోండి. మీరు పెట్టిన పేరు ఈ తెరపైనే ఉంటుంది.","बिना कुछ भेजे पहले यह जाँच कर सकते हैं। ज़्यादा जानने के लिए केवल इस विकल्प के जवाब देखें। आपने जो नाम दिया है, वह इसी स्क्रीन पर रहता है।"],
} as const;
export function SignedInFamilyComparison({locale,token,visit,current,children}:Props){
 const scope=useMemo(()=>({}),[locale,token,visit]),closed=useMemo<Frame>(()=>({view:{kind:"menu"}}),[scope]);
 const [record,set]=useState<{scope:object;frame:Frame}|null>(null);
 const frame=record?.scope===scope?record.frame:closed,live=useRef<Frame|null>(null),view=frame.view;
 useLayoutEffect(()=>{live.current=frame;return()=>{if(live.current===frame)live.current=null;};},[frame]);
 useLayoutEffect(()=>{set(old=>old?.scope===scope?old:null);},[scope]);
 const valid=()=>live.current===frame&&current()&&live.current===frame;
 function move(view:View){if(!valid())return;const next={view};live.current=next;set({scope,frame:next});}
 const close=()=>move({kind:"menu"}),detail=()=>{if(view.kind!=="chosen")return;const p=familyPick(view.draft,view.pick.family,locale);
   if(!p||p.name!==view.pick.name||p.route!==view.pick.route||p.test!==view.pick.test)return;
   move(p.family==="service"?{kind:"service",seed:{name:p.name,answers:serviceFacts(view.draft.service)}}:
     {kind:"goods",seed:{name:p.name,fields:goodsFacts(view.draft.goods)}});
 };
 const t=(k:keyof typeof words)=>words[k][locale==="en"?0:locale==="te"?1:2];
 const btn="cf-utility min-h-[48px]";
 if(view.kind==="menu")return <><div className="space-y-1">
   <button type="button" className={btn} data-testid="signed-discovery-compare" onClick={()=>move({kind:"compare",draft:emptyFamilyDraft})}>{familyText("open",locale)}</button>
   <p className="text-sm">{t("fresh")}</p></div>{children}</>;
 if(view.kind==="compare")return <FamilyComparison locale={locale} draft={view.draft} onClose={close}
   onEdit={event=>{const next=event.field==="name"&&checkOfferLabel("item",event.value)==="invalid"?{...event,value:""}:event;const draft=editFamily(view.draft,next);if(draft!==view.draft)move({kind:"compare",draft});}}
   onChoose={(family:Family)=>{const pick=familyPick(view.draft,family,locale);if(pick)move({kind:"chosen",draft:view.draft,pick});}}/>;
 if(view.kind==="chosen")return <section className="space-y-2"><ChosenFamily locale={locale} picked={view.pick} onChange={()=>move({kind:"compare",draft:view.draft})}/>
   <p>{t("next")}</p><button type="button" className={btn} data-testid="signed-discovery-detail" onClick={detail}>{t("detail")}</button></section>;
 const props={locale,token,visit,current:valid,enter:valid,onReject:close};
 return view.kind==="service"?<EarningOptions {...props} seed={view.seed}/>:<GoodsOptions {...props} seed={view.seed}/>;
}
