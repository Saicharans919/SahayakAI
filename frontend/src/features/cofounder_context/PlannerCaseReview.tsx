import {useLayoutEffect,useRef,useState} from "react";
import type {PlannerLocale} from "./planner-ui-contract";
import type {OwnerLiveCaseProjection} from "./planner-owner-live-api";
import {buildOwnerCashEdit} from "./owner-planner-cash-review";
import {PlannerDatedCashReview,AttachedCashSummary} from "./PlannerDatedCashReview";
import type {PlannerCashRequest} from "./planner-dated-cash";
import type {PlannerCaseRef} from "./planner-ui-contract";
import {proposalConfirmable,type PlannerCaseView,type PlannerEdit,type PlannerFactField,type PlannerSave,type PlannerSaveProof} from "./planner-local-api";

const words={
 en:{plan:"Your business plan",details:"Check the setup plan",step:"Choose a step",stale:"Some steps need a fresh check. Do not rely on the old decision.",blocked:"Needs checking",pending:"Not checked",ready_to_review:"Ready to review",reviewed:"Reviewed, not launch approval",unknown:"Still to find out",facts:"Check or correct what you told us",choose:"Choose one detail",change:"Correct this detail",withdraw:"Mark as unknown",confirmEdit:"Review this change",apply:"Apply checked change",cancel:"Cancel",save:"Review and save a test draft",label:"Plan name (type Test, a space, then the name)",review:"Check the current facts and plan. Unchecked costs, permission and demand are still unknown.",confirmSave:"I reviewed this draft. Save it only; no purchase, payment or order.",saveButton:"Save the reviewed test draft",saved:"The test draft is saved. No money or order was committed.",priorSaved:"An earlier reviewed test draft exists. Current changes are not assumed to be saved.",open:"Open this plan in My Business",notActive:"This plan is not active. No changes can be made.",noFact:"No editable text detail has been confirmed yet.",scope:"Only dependent steps become stale; other reported facts remain.",viewOnly:"Not a verified recommendation.",unknownValue:"Not known"},
 te:{plan:"మీ వ్యాపార ప్లాన్",details:"వ్యాపారం ఏర్పాట్లు చూడండి",step:"ఒక పని ఎంచుకోండి",stale:"కొన్ని పనులను మళ్లీ చూడాలి. పాత నిర్ణయం మీద ఆధారపడవద్దు.",blocked:"ఇంకా చూడాలి",pending:"ఇంకా చూడలేదు",ready_to_review:"చూసి నిర్ణయించండి",reviewed:"చూశాం, మొదలుపెట్టే అనుమతి కాదు",unknown:"ఇంకా తెలుసుకోవాలి",facts:"మీరు చెప్పిన వివరాలు సరిచూడండి",choose:"ఒక వివరాన్ని ఎంచుకోండి",change:"ఈ వివరాన్ని మార్చండి",withdraw:"తెలియదని నమోదు చేయండి",confirmEdit:"ఈ మార్పు చూడండి",apply:"మార్పును నమోదు చేయండి",cancel:"వద్దు",save:"టెస్ట్ ప్లాన్ చూసి సేవ్ చేయండి",label:"ప్లాన్ పేరు (Test తర్వాత ఖాళీ ఇచ్చి పేరు రాయండి)",review:"మీ వివరాలు, ప్లాన్ చూసుకోండి. ఖర్చు, అనుమతి, కొనేవారు ఇంకా తెలియవచ్చు.",confirmSave:"ఈ ప్లాన్ చూశాను. కేవలం సేవ్ చేయండి; డబ్బు, కొనుగోలు లేదా ఆర్డర్ కాదు.",saveButton:"చూసిన టెస్ట్ ప్లాన్ సేవ్ చేయండి",saved:"టెస్ట్ ప్లాన్ సేవ్ అయింది. డబ్బు ఇవ్వలేదు, ఆర్డర్ పెట్టలేదు.",priorSaved:"ముందు చూసిన టెస్ట్ ప్లాన్ ఉంది. ఇప్పటి మార్పులు సేవ్ అయ్యాయని అనుకోవద్దు.",open:"నా వ్యాపారంలో సేవ్ చేసిన ప్లాన్ చూడండి",notActive:"ఈ ప్లాన్ ఇప్పుడు కొనసాగడం లేదు. మార్పు చేయలేం.",noFact:"మార్చడానికి ఇంకా వివరాలు నిర్ధారించలేదు.",scope:"ఈ వివరంపై ఆధారపడిన పనులే మళ్లీ చూడాలి; మిగతావి అలాగే ఉంటాయి.",viewOnly:"ఇది నిర్ధారించిన సలహా కాదు.",unknownValue:"తెలియదు"},
 hi:{plan:"आपका कारोबार प्लान",details:"कारोबार की तैयारी देखें",step:"एक काम चुनें",stale:"कुछ काम फिर जाँचने हैं। पुराने फैसले पर भरोसा न करें।",blocked:"जाँच बाकी",pending:"अभी नहीं जाँचा",ready_to_review:"देखकर जाँचें",reviewed:"जाँचा है, शुरू करने की मंज़ूरी नहीं",unknown:"अभी पता करना है",facts:"आपने जो बताया, उसे जाँचें या ठीक करें",choose:"एक जानकारी चुनें",change:"यह जानकारी ठीक करें",withdraw:"अभी पता नहीं लिखें",confirmEdit:"इस बदलाव को जाँचें",apply:"जाँचा बदलाव दर्ज करें",cancel:"रद्द करें",save:"टेस्ट प्लान जाँचकर सेव करें",label:"प्लान का नाम (Test के बाद एक खाली जगह छोड़कर नाम लिखें)",review:"मौजूदा जानकारी और प्लान जाँचें। खर्च, अनुमति और ग्राहक अभी अज्ञात हो सकते हैं।",confirmSave:"मैंने प्लान जाँचा। सिर्फ सेव करें; खरीद, भुगतान या ऑर्डर नहीं।",saveButton:"जाँचा टेस्ट प्लान सेव करें",saved:"टेस्ट प्लान सेव हुआ। कोई पैसा या ऑर्डर नहीं दिया गया।",priorSaved:"पहले जाँचा टेस्ट प्लान सेव है। मौजूदा बदलाव सेव हुए नहीं मानें।",open:"मेरा कारोबार में सेव किया प्लान खोलें",notActive:"यह प्लान अभी खुला नहीं है। बदलाव नहीं कर सकते।",noFact:"बदलने के लिए अभी कोई जानकारी पक्की नहीं है।",scope:"सिर्फ इस जानकारी से जुड़े काम फिर जाँचें; बाकी बातें रहेंगी।",viewOnly:"यह पक्की कारोबारी सलाह नहीं है।",unknownValue:"पता नहीं"}
} as const;
const liveSaveWords={
 en:{save:"Review and save your business plan",label:"Give your business a name",confirmSave:"I reviewed this plan. Save it only; do not buy, pay, or create an order.",saveButton:"Save this reviewed plan",saved:"Your business plan is saved. No money or order was committed.",priorSaved:"An earlier business plan is saved. Changes here still need your review."},
 te:{save:"మీ వ్యాపార ప్లాన్ చూసి సేవ్ చేయండి",label:"మీ వ్యాపారానికి పేరు పెట్టండి",confirmSave:"ఈ ప్లాన్ చూసుకున్నాను. ప్లాన్ మాత్రమే సేవ్ చేయండి; కొనడం, చెల్లించడం, ఆర్డర్ నమోదు చేయడం వద్దు.",saveButton:"చూసుకున్న ప్లాన్ సేవ్ చేయండి",saved:"మీ వ్యాపార ప్లాన్ సేవ్ అయింది. డబ్బు లేదా ఆర్డర్ నమోదు కాలేదు.",priorSaved:"ఇంతకు ముందు ప్లాన్ సేవ్ అయింది. ఇప్పటి మార్పులు మీరు చూసుకోవాలి."},
 hi:{save:"कारोबार का प्लान जाँचकर सेव करें",label:"अपने कारोबार का नाम दें",confirmSave:"मैंने प्लान जाँचा है। सिर्फ प्लान सेव करें; खरीद, भुगतान या ऑर्डर नहीं।",saveButton:"जाँचा हुआ प्लान सेव करें",saved:"आपका कारोबार प्लान सेव है। कोई भुगतान या ऑर्डर नहीं हुआ।",priorSaved:"पहले का प्लान सेव है। नई बातों को आप अभी जाँचेंगे।"}
} as const;
const captions:Record<PlannerFactField,readonly [string,string,string]>={
 authored_utterance:["Your exact words","మీరు చెప్పిన మాటలు","आपके अपने शब्द"],skills:["Skills","వచ్చిన పని","हुनर"],education:["Education","చదువు","पढ़ाई"],experience:["Experience","అనుభవం","अनुभव"],work_place:["Work place","పని చేసే చోటు","काम की जगह"],sell_place:["Selling place","అమ్మే చోటు","बेचने की जगह"],channel:["Selling method","అమ్మే పద్ధతి","बेचने का तरीका"],resources_equipment:["Equipment","పనికి ఉన్న సామాను","उपकरण"],help_available:["Help available","సాయం చేసేవారు","मदद करने वाले"],available_time:["Time available","పనికి ఉన్న సమయం","काम का समय"],available_capital:["Business money","వ్యాపారానికి ఉన్న డబ్బు","कारोबार का पैसा"],cash_pool:["Whose money is this?","ఈ డబ్బు వ్యాపారానికా, ఇంటి ఖర్చులతో కలిసిందా?","यह पैसा कारोबार का है या घर के खर्च का भी?"],household_reserve:["Household money","ఇంటి ఖర్చుల డబ్బు","घर खर्च का पैसा"],potential_customers:["Possible customers","కొనేవారు","संभावित ग्राहक"],buyer_observations:["Buyer feedback","కొనేవారు చెప్పినవి","ग्राहक की बात"],business_idea:["Business idea","వ్యాపార ఆలోచన","कारोबार का विचार"],premises:["Shop or work space","దుకాణం లేదా పని చేసే స్థలం","दुकान या काम की जगह"],sourcing_notes:["Supplies","సరుకు తెచ్చే వివరాలు","सामान की जानकारी"],pricing_notes:["Price notes","ధర వివరాలు","भाव की जानकारी"],financing_requested:["Finance needs","డబ్బు అవసరం","पैसे की ज़रूरत"],dated_cash_event:["Dated cash","తేదీ వారీ డబ్బు","तारीख़ के पैसे"],constraint:["Constraint","ఇబ్బంది","अड़चन"],other:["Other detail","ఇతర వివరాలు","दूसरी जानकारी"]
};
const proposalWords={
 en:{title:"Check the suggested details",note:"Is this what you meant? Confirm only if it’s right. After a change, check your plan again.",choose:"Which detail?",current:"What it understood",set:"Use this detail",withdraw:"Remove this detail",mark_unknown:"Leave this unknown",yes:"Yes, this is right",no:"No, do not use it",later:"This needs a separate review. Leave it unconfirmed or tell us not to use it.",money:"Exact amount proposed",opening:"Opening cash proposed",day:"Day",inflow:"Money coming in",outflow:"Money going out",reserve_hold:"Money set aside",category:"Suggested business type",entry:"Suggested starting point",use:"Confirm only this choice",pending:"Unconfirmed suggestions are not saved as facts.",reported:"Your confirmed details",verbatim:"Your words (not checked as facts)"},
 te:{title:"సూచించిన వివరాలు సరిచూడండి",note:"మీరు చెప్పింది ఇదేనా? సరైనదైతేనే ఒప్పుకోండి. మార్పు చేస్తే ప్లాన్ మళ్లీ చూడాలి.",choose:"ఏ వివరాన్ని చూడాలి?",current:"అర్థం చేసుకున్న వివరాలు",set:"ఈ వివరాన్ని వాడాలి",withdraw:"ఈ వివరాన్ని తీసేయాలి",mark_unknown:"ఇంకా తెలియదు",yes:"అవును, సరైనదే",no:"లేదు, దీన్ని వాడవద్దు",later:"దీనికి వేరుగా లెక్క చూడాలి. ఇప్పుడే ఒప్పుకోవద్దు లేదా ఈ సూచన వద్దని చెప్పండి.",money:"సూచించిన మొత్తం",opening:"సూచించిన మొదటి నగదు",day:"రోజు",inflow:"వచ్చే డబ్బు",outflow:"వెళ్లే డబ్బు",reserve_hold:"పక్కన పెట్టే డబ్బు",category:"సూచించిన వ్యాపార రకం",entry:"సూచించిన ప్రారంభం",use:"ఈ వివరాన్ని మాత్రమే ఒప్పుకుంటాను",pending:"మీరు ఒప్పుకోని సూచనలు నిజాలుగా సేవ్ కావు.",reported:"మీరు ఒప్పుకున్న వివరాలు",verbatim:"మీరు చెప్పిన మాటలు (లెక్కగా నిర్ధారించలేదు)"},
 hi:{title:"सुझाई गई जानकारी जाँचें",note:"क्या आपने यही कहा था? सही हो तभी हाँ कहें। बदलाव के बाद प्लान फिर जाँचें।",choose:"कौन-सी जानकारी?",current:"समझी गई जानकारी",set:"यह जानकारी इस्तेमाल करें",withdraw:"यह जानकारी हटाएँ",mark_unknown:"अभी पता नहीं",yes:"हाँ, यही सही है",no:"नहीं, इसे इस्तेमाल न करें",later:"इसे अलग से जाँचना होगा। अभी मंज़ूर न करें या सुझाव हटाएँ।",money:"सुझाई गई सही रकम",opening:"सुझाई गई शुरुआती नकदी",day:"दिन",inflow:"आने वाला पैसा",outflow:"जाने वाला पैसा",reserve_hold:"अलग रखा पैसा",category:"सुझाया गया कारोबार का प्रकार",entry:"सुझाई गई शुरुआत",use:"सिर्फ इस विकल्प को मंज़ूरी दें",pending:"बिना मंज़ूरी के सुझाव तथ्य के रूप में सेव नहीं होंगे।",reported:"आपकी मंज़ूर की हुई जानकारी",verbatim:"आपके शब्द (अभी तथ्य के रूप में जाँचे नहीं गए)"}
} as const;
const categoryLabels={food:["Food","ఆహారం","खाना"],tailoring:["Stitching","కుట్టు పని","सिलाई"],retail_vending:["Retail shop","చిల్లర దుకాణం","खुदरा दुकान"],care_repair:["Care or repair","సహాయం లేదా మరమ్మతు","देखभाल या मरम्मत"],tuition:["Teaching","బోధన","पढ़ाना"],crafts:["Crafts","చేతిపని","हस्तकला"],custom:["Other","ఇతర పని","अन्य"]} as const;
const entryLabels={discover_skill:["Find a business","వ్యాపారం ఎంచుకోవాలి","कारोबार ढूँढना"],challenge_idea:["Check my idea","నా ఆలోచన పరీక్షించాలి","मेरा विचार जाँचें"],existing_operator:["Already operating","ఇప్పటికే వ్యాపారం చేస్తున్నాను","पहले से कारोबार है"]} as const;
const rupees=(paise:number)=>"₹"+Math.floor(paise/100)+"."+String(paise%100).padStart(2,"0");
const numeric=new Set<PlannerFactField>(["available_capital","cash_pool","household_reserve","dated_cash_event"]);
const control="w-full min-h-[48px] rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-start font-semibold";
const editable=(f:PlannerFactField)=>!numeric.has(f)&&f!=="financing_requested"&&f!=="authored_utterance";
const mapCopy={
 en:{title:"Your setup map",reviewed:"reviewed",note:"Review is not approval to launch.",groups:["Customers","Place & supplies","Money & rules","Start & sell"],other:"Look through the steps",facts:"Check details",save:"Review and save a test draft",meta:"Other suggested details"},
 te:{title:"ఈ వ్యాపారం మొదలుపెట్టే దారి",reviewed:"చూసినవి",note:"చూసినంత మాత్రాన మొదలుపెట్టడానికి అనుమతి కాదు.",groups:["ఎవరు కొంటారు?","చోటు, సామాను","డబ్బు, అనుమతులు","మొదలు, అమ్మకం"],other:"పనులను ఒక్కొక్కటిగా చూడండి",facts:"మీ వివరాలు చూడండి",save:"టెస్ట్ ప్లాన్ చూసి సేవ్ చేయండి",meta:"మిగతా సూచనలు"},
 hi:{title:"कारोबार शुरू करने का रास्ता",reviewed:"जाँचे गए",note:"जाँच का मतलब कारोबार शुरू करने की मंज़ूरी नहीं।",groups:["कौन खरीदेगा?","जगह, सामान","पैसा, अनुमति","शुरू करें, बेचें"],other:"एक-एक कदम देखें",facts:"जानकारी जाँचें",save:"टेस्ट प्लान जाँचकर सेव करें",meta:"बाकी सुझाव"}
} as const;
export type PlannerEntryContext="neutral"|"new"|"existing";
/** The server starts every case with discover_skill. Only the other current
 * entry values can establish a specific presentation context; never use a
 * suggested category, model narrative or a previous case to infer it. */
export function plannerEntryContext(view:PlannerCaseView|null):PlannerEntryContext{
 if(!view||view.status!=="active")return "neutral";
 return view.entryMode==="existing_operator"?"existing":view.entryMode==="challenge_idea"?"new":"neutral";
}
const contextualMap={
 en:{neutral:{title:"Your business plan",first:"Customers",last:"Selling & next steps",note:"Review is not permission to spend or act."},existing:{title:"Review your business",first:"Customers",last:"Selling & improvements",note:"Review is not permission to spend or change your business."}},
 te:{neutral:{title:"మీ వ్యాపార ప్రణాళిక",first:"కొనేవారు",last:"అమ్మకాలు, తర్వాతి పని",note:"లెక్క చూసినంత మాత్రాన ఖర్చు చేయొచ్చని కాదు."},existing:{title:"మీ వ్యాపార లెక్కలు చూసుకోండి",first:"కొనేవారు",last:"అమ్మకాలు, మార్పులు",note:"లెక్క చూసినంత మాత్రాన వ్యాపారం మార్చడానికి, ఖర్చు చేయడానికి అనుమతి కాదు."}},
 hi:{neutral:{title:"आपके कारोबार की योजना",first:"ग्राहक",last:"बिक्री, अगला काम",note:"समीक्षा खर्च या काम करने की अनुमति नहीं है।"},existing:{title:"अपने कारोबार की समीक्षा",first:"ग्राहक",last:"बिक्री, सुधार",note:"समीक्षा कारोबार बदलने या खर्च करने की अनुमति नहीं है।"}}
} as const;
const phaseGroups=[["target_customers","market_validation"],["premises","equipment","sourcing"],["startup_and_working_capital","pricing","financing","rules_to_verify"],["selling_strategy","staged_launch","next_practical_action"]] as const;
export function PlannerRoadmapMap({roadmap,locale,context="neutral"}:{roadmap:NonNullable<PlannerCaseView["roadmap"]>;locale:PlannerLocale;context?:PlannerEntryContext}){
 const base=mapCopy[locale],frame=context==="new"?null:contextualMap[locale][context],w={...base,title:frame?.title??base.title,note:frame?.note??base.note,groups:frame?[frame.first,base.groups[1],base.groups[2],frame.last]:base.groups},reviewed=roadmap.phases.filter(p=>p.status==="reviewed").length;
 return <section className="planner-roadmap-map" data-testid="planner-roadmap-map" aria-label={w.title}>
  <header><h3>{roadmap.title}</h3><span data-testid="planner-roadmap-count">{reviewed}/{roadmap.phases.length} {w.reviewed}</span></header>
  <div className="planner-map-groups">{phaseGroups.map((keys,i)=>{const rows=roadmap.phases.filter(p=>(keys as readonly string[]).includes(p.key));return rows.length>0&&<div key={i} role="group" className="planner-map-group" aria-label={w.groups[i]+": "+rows.map(p=>p.title+" — "+(p.status==="stale"?words[locale].stale:words[locale][p.status])).join("; ")}><span className="planner-map-segments" aria-hidden="true">{rows.map(p=><i key={p.key} data-status={p.status}/>)}</span><span>{w.groups[i]} <span className="planner-group-count">{rows.filter(p=>p.status==="reviewed").length}/{rows.length}</span></span></div>})}</div>
  <p>{w.note}</p>
 </section>
}
const provisionalCopy={
 en:{note:"These are AI-suggested setup steps. None have been independently reviewed. The plan is not permission to spend, borrow or start.",details:"See all 12 suggested steps",unknown:"Still to find out",blocked:"Needs checking"},
 te:{note:"ఇవి AI సూచించిన వ్యాపారపు అడుగులు. ఇప్పటివరకు ఏ అడుగునూ మీరు నిర్ధారించలేదు. ఇది ఖర్చు పెట్టడానికి, అప్పు తీసుకోవడానికి లేదా వ్యాపారం మొదలుపెట్టడానికి అనుమతి కాదు.",details:"సూచించిన 12 అడుగులను చూడండి",unknown:"ఇంకా తెలుసుకోవాల్సినవి",blocked:"ముందు తెలుసుకోవాలి"},
 hi:{note:"ये AI के सुझाए कदम हैं। अभी आपने इनमें से किसी कदम की पुष्टि नहीं की है। यह खर्च, कर्ज़ या कारोबार शुरू करने की अनुमति नहीं है।",details:"सुझाए गए सभी 12 कदम देखें",unknown:"अभी पता करना है",blocked:"पहले जाँचें"}
} as const;
/** Private read-only view: map with zero founder-reviewed phases and optional
 * actual suggested guidance. No save/edit/finance controls or belief in model basis. */
export function PlannerProvisionalRoadmap({roadmap,locale}:{roadmap:NonNullable<PlannerCaseView["roadmap"]>;locale:PlannerLocale}){
 const w=provisionalCopy[locale];
 return <div data-testid="private-session-roadmap"><PlannerRoadmapMap roadmap={roadmap} locale={locale}/><p className="text-sm" data-testid="private-session-roadmap-unreviewed">{w.note}</p>
  <details className="planner-tool planner-steps"><summary className="min-h-[48px] cursor-pointer" data-testid="private-session-roadmap-details">{w.details}</summary>
   <ol className="space-y-3 py-2">{roadmap.phases.map(p=><li key={p.key} className="space-y-1" data-testid="private-session-roadmap-step"><h4 className="font-semibold">{p.title}</h4>{(p.status==="blocked"||p.status==="stale")&&<p className="text-sm font-semibold">{w.blocked}</p>}<p>{p.guidance}</p>{p.unknowns.length>0&&<div className="text-sm"><strong>{w.unknown}:</strong><ul className="list-disc ps-5">{p.unknowns.map(x=><li key={x}>{x}</li>)}</ul></div>}</li>)}</ol>
  </details>
 </div>;
}

const cashWords={
 en:{title:"Check money for your business",question:"Is this money only for your business, or does it include home expenses?",choose:"Choose one",uncertain:"I don’t know yet",unknownAmount:"No business amount will be assumed.",business:"Only for the business",shared:"It includes home expenses",totalBusiness:"Money set aside for business (₹)",totalShared:"Total money you have (₹)",reserve:"Money to keep for home expenses (₹)",preview:"Based on your amounts, money left for business (not confirmed yet)",result:"Business money limit before other commitments",note:"This is a limit to plan with, not a recommendation to spend or borrow.",remain:"Other payments you owe still need to be checked.",invalid:"Enter valid amounts. Money kept for home cannot be more than the total.",confirm:"I checked these details. Replace earlier money guesses or details; use them to plan, not to spend.",apply:"Confirm my money details",reviewInstead:"Check these amounts together in ‘Check money for your business’ above."},
 te:{title:"వ్యాపారానికి ఎంత డబ్బు ఉందో చూసుకోండి",question:"ఈ డబ్బు వ్యాపారానికేనా? లేక ఇంటి ఖర్చులకు కూడా ఇందులో నుంచే తీసుకుంటారా?",choose:"ఒకటి ఎంచుకోండి",uncertain:"ఇంకా తెలియదు",unknownAmount:"వ్యాపారానికి ఎంత డబ్బుందో ఊహించం.",business:"వ్యాపారానికి మాత్రమే",shared:"ఇంటి ఖర్చులకు కూడా ఇందులో నుంచే",totalBusiness:"వ్యాపారం కోసం పెట్టిన డబ్బు (₹)",totalShared:"మీ దగ్గర ఉన్న మొత్తం డబ్బు (₹)",reserve:"ఇంటి ఖర్చులకు ఉంచాల్సిన డబ్బు (₹)",preview:"మీరు చెప్పిన లెక్కల ప్రకారం వ్యాపారానికి మిగిలేది (ఇంకా నిర్ధారించలేదు)",result:"ఇతర చెల్లింపులు తీసేయక ముందు వ్యాపారానికి డబ్బు పరిమితి",note:"ఇది ప్లాన్ వేసుకోవడానికి మాత్రమే. ఖర్చు చేయమని లేదా అప్పు తీసుకోమని కాదు.",remain:"ఇంకా చెల్లించాల్సిన డబ్బు ఉంటే అది కూడా చూసుకోవాలి.",invalid:"సరైన మొత్తాలు ఇవ్వండి. ఇంటికి ఉంచే డబ్బు మొత్తం డబ్బు కంటే ఎక్కువ ఉండకూడదు.",confirm:"ఈ వివరాలు చూసుకున్నాను. ముందు చెప్పిన డబ్బు వివరాలు మార్చండి; ప్లాన్ కోసం మాత్రమే వాడండి, ఖర్చు పెట్టవద్దు.",apply:"నా డబ్బు వివరాలు నిర్ధారించండి",reviewInstead:"పైన ‘వ్యాపారానికి ఎంత డబ్బు ఉందో చూసుకోండి’లో ఈ మొత్తాలు కలిపి చూడండి."},
 hi:{title:"कारोबार के लिए अपना पैसा जाँचें",question:"क्या यह पैसा सिर्फ कारोबार के लिए है, या इसमें घर का खर्च भी शामिल है?",choose:"एक चुनें",uncertain:"अभी पता नहीं",unknownAmount:"कारोबार की रकम का अनुमान नहीं लगाया जाएगा।",business:"सिर्फ कारोबार के लिए",shared:"इसमें घर का खर्च भी है",totalBusiness:"कारोबार के लिए अलग रखा पैसा (₹)",totalShared:"आपके पास कुल पैसा (₹)",reserve:"घर के खर्च के लिए बचाकर रखा पैसा (₹)",preview:"आपकी बताई रकम से कारोबार के लिए बचता है (अभी पुष्टि नहीं हुई)",result:"बाकी देनदारियाँ घटाने से पहले कारोबार की पैसे की सीमा",note:"यह प्लान बनाने की सीमा है, खर्च करने या कर्ज़ लेने की सलाह नहीं।",remain:"जो दूसरे भुगतान बाकी हैं, उन्हें भी जाँचना होगा।",invalid:"सही रकम लिखें। घर के लिए रखी रकम कुल रकम से अधिक नहीं हो सकती।",confirm:"मैंने जानकारी जाँची है। पहले की रकम या अनुमान बदलें; प्लान में इस्तेमाल करें, खर्च के लिए नहीं।",apply:"मेरे पैसे की जानकारी पक्की करें",reviewInstead:"ऊपर ‘कारोबार के लिए अपना पैसा जाँचें’ में इन रकमों को साथ जाँचें।"}
} as const;
function OwnerCashReview({view,locale,busy,isCurrent,onEdit,detailsName}:{view:OwnerLiveCaseProjection;locale:PlannerLocale;busy:boolean;isCurrent:()=>boolean;onEdit:(expected:PlannerCaseView,body:PlannerEdit)=>void;detailsName:string}){
 const w=cashWords[locale],details=useRef<HTMLDetailsElement>(null),authority=useRef<object|null>(null),sent=useRef(false),renderToken={};
 const [pool,setPool]=useState<""|"business_only"|"includes_household"|"unknown">(""),[total,setTotal]=useState(""),[reserve,setReserve]=useState(""),[confirmed,setConfirmed]=useState(false);
 useLayoutEffect(()=>{authority.current=renderToken;return()=>{if(authority.current===renderToken)authority.current=null}});
 const retire=()=>{authority.current=null;setConfirmed(false)};
 const body=pool?buildOwnerCashEdit(view.ref,view.turn.locale,{pool,totalRupees:total,reserveRupees:reserve},locale,view.proposals):null;
 const totalPaise=body?.updates?.find(f=>f.field==="available_capital")?.paise_value,reservePaise=body?.updates?.find(f=>f.field==="household_reserve")?.paise_value;
 const preview=typeof totalPaise==="number"?(pool==="business_only"?totalPaise:typeof reservePaise==="number"?totalPaise-reservePaise:null):null;
 const canApply=!!body&&confirmed&&!busy&&!sent.current&&isCurrent();
 return <section aria-label={w.title}>
  {typeof view.ownerCashBasis?.upperBoundPaise==="number"&&<div className="planner-fact-readback" role="status" data-testid="planner-owner-cash-result"><p>{w.result}: <strong>{rupees(view.ownerCashBasis.upperBoundPaise)}</strong></p>{view.ownerCashBasis.commitmentsUnresolved&&<p>{w.remain}</p>}<p>{w.note}</p></div>}
  <details ref={details} name={detailsName} className="planner-tool" onToggle={e=>{if(!e.currentTarget.open)retire();else if(!sent.current)authority.current=renderToken}}>
   <summary className="min-h-[48px] cursor-pointer font-semibold" data-testid="planner-owner-cash-details">{w.title}</summary>
   <div className="space-y-3 py-2">
    <label className="block">{w.question}<select className={control+" text-ink"} data-testid="planner-owner-cash-pool" value={pool} disabled={busy||sent.current} onChange={e=>{retire();const v=e.target.value;setPool(v==="business_only"||v==="includes_household"||v==="unknown"?v:"");setTotal("");setReserve("")}}><option value="">{w.choose}</option><option value="business_only">{w.business}</option><option value="includes_household">{w.shared}</option><option value="unknown">{w.uncertain}</option></select></label>
    {pool&&pool!=="unknown"&&<label className="block">{pool==="business_only"?w.totalBusiness:w.totalShared}<input className={control+" text-ink"} type="text" inputMode="decimal" autoComplete="off" maxLength={24} data-testid="planner-owner-cash-total" value={total} disabled={busy||sent.current} onChange={e=>{retire();setTotal(e.target.value)}}/></label>}
    {pool==="includes_household"&&<label className="block">{w.reserve}<input className={control+" text-ink"} type="text" inputMode="decimal" autoComplete="off" maxLength={24} data-testid="planner-owner-cash-reserve" value={reserve} disabled={busy||sent.current} onChange={e=>{retire();setReserve(e.target.value)}}/></label>}
    {pool==="unknown"&&<p role="status">{w.unknownAmount}</p>}
    {preview!==null&&<p className="planner-fact-readback" data-testid="planner-owner-cash-preview">{w.preview}: <strong>{rupees(preview)}</strong></p>}
    {pool&&total.trim()&&(pool==="business_only"||reserve.trim())&&!body&&<p role="alert">{w.invalid}</p>}
    {body&&<><p>{w.note}</p><label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="planner-owner-cash-confirm" checked={confirmed} disabled={busy||sent.current} onChange={e=>{if(!details.current?.open||busy||sent.current||!isCurrent()||authority.current!==renderToken){e.currentTarget.checked=false;retire();return}authority.current=null;setConfirmed(e.target.checked)}}/>{w.confirm}</label></>}
    {pool&&<button className={control+" planner-primary"} type="button" data-testid="planner-owner-cash-apply" disabled={!canApply} onClick={()=>{if(canApply&&body&&details.current?.open&&isCurrent()&&authority.current===renderToken){sent.current=true;retire();onEdit(view,body)}}}>{w.apply}</button>}
   </div>
  </details>
 </section>;
}
export default function PlannerCaseReview({view,locale,busy,sanitize,onEdit,onSave,saved,onOpenSaved,cashPreview,isCurrent,ownerView,ownerCashReview=false,ownerCashAtomicOnly=false}:{view:PlannerCaseView;ownerView?:OwnerLiveCaseProjection;ownerCashReview?:boolean;ownerCashAtomicOnly?:boolean;locale:PlannerLocale;busy:boolean;sanitize:(s:string)=>string;onEdit:(expected:PlannerCaseView,body:PlannerEdit)=>void;onSave:(expected:PlannerCaseView,body:PlannerSave)=>void;saved:PlannerSaveProof|null;onOpenSaved?:(id:string)=>void;cashPreview?:(ref:PlannerCaseRef,body:PlannerCashRequest,signal:AbortSignal)=>Promise<unknown>;isCurrent?:()=>boolean}){
 const w=ownerView?{...words[locale],...liveSaveWords[locale]}:words[locale],pw=proposalWords[locale],mw=mapCopy[locale],li=locale==="en"?0:locale==="te"?1:2,ref=view.ref;
 const [phase,setPhase]=useState<string>("next_practical_action");
 const [editField,setEditField]=useState<PlannerFactField|"">(""),[editText,setEditText]=useState(""),[editUnknown,setEditUnknown]=useState(false),[checkedEdit,setCheckedEdit]=useState(false);
 const [proposalId,setProposalId]=useState(""),proposalAuthority=useRef({}),proposalRender=proposalAuthority.current;
 const [label,setLabel]=useState(""),[confirmed,setConfirmed]=useState(false),[,setSaveEpoch]=useState(0);
 const saveDetails=useRef<HTMLDetailsElement>(null),saveSent=useRef(false),saveOp=useRef<string|null>(null);
 const openSave=()=>!!saveDetails.current?.isConnected&&saveDetails.current.open&&isCurrent?.()!==false;
 function retireSave(){saveAuthority.current={};setConfirmed(false);setSaveEpoch(n=>n+1)}
 const editAuthority=useRef({}),saveAuthority=useRef({}),editRender=editAuthority.current,saveRender=saveAuthority.current;
 const confirmedFacts=view.facts.filter(f=>f.provenance==="founder_confirmed_edit");
 const proposals=view.proposals.filter(p=>p.status==="unconfirmed_model_suggestion"),proposal=proposals.find(p=>p.id===proposalId)??proposals[0];
 const facts=confirmedFacts.filter(f=>editable(f.field)&&view.facts.filter(x=>x.field===f.field).length===1);
 const selected=facts.find(f=>f.field===editField),row=view.roadmap?.phases.find(p=>p.key===phase);
 const canEdit=view.status==="active"&&!busy&&selected&&checkedEdit&&(editUnknown||!!editText.trim()&&editText.trim().length<=240&&sanitize(editText.trim())===editText.trim())&&(editUnknown?!selected.unknown:editText.trim()!==selected.value);
 const real=ownerView===view,ownerRevision=real?ownerView?.savedVentureRevision??null:null;
 const canLink=real&&!!view.savedVentureId&&Number.isSafeInteger(ownerRevision)&&Number(ownerRevision)>0;
 const saveEligible=!saved&&(!view.savedVentureId||canLink);
 const validLabel=real?!!label.trim()&&Array.from(label.trim()).length<=80&&!/[\p{Cc}\p{Cf}]/u.test(label.trim()):/^Test [^\r\n]{1,75}$/u.test(label.trim());
 const canSave=view.status==="active"&&!busy&&!saveSent.current&&isCurrent?.()!==false&&view.roadmap&&!view.roadmap.stale&&view.turn.interaction.kind==="task"&&view.turn.interaction.task.status==="ready_to_review"&&saveEligible&&confirmed&&validLabel&&sanitize(label.trim())===label.trim();
 const persisted=saved?.ventureId??view.savedVentureId;
 const savedMessage=useRef<HTMLParagraphElement>(null);
 useLayoutEffect(()=>{
   if(saved) savedMessage.current?.focus();
 },[saved]);
 const detailsName="planner-tools-"+ref.snapshot_id;
 function showOpened(event:React.SyntheticEvent<HTMLDetailsElement>){const el=event.currentTarget;if(el.open&&typeof el.scrollIntoView==="function"&&el.getBoundingClientRect().top>window.innerHeight*.48)el.scrollIntoView({block:"start",behavior:"instant"});}

 function proposalEdit(body:Pick<PlannerEdit,"confirm_draft_ids"|"reject_draft_ids"|"confirm_business_category"|"confirm_entry_mode">){
  if(busy||view.status!=="active"||proposalAuthority.current!==proposalRender)return;
  proposalAuthority.current={};onEdit(view,{expected_revision:ref.revision,expected_snapshot_id:ref.snapshot_id,expected_as_of:ref.as_of,locale:real?view.turn.locale:locale,withdraw_chosen_plan:false,clear_dated_cash:false,...body});
 }
 const suggestedCategory=view.suggestedCategory&&view.suggestedCategory!==view.category?view.suggestedCategory:null,suggestedEntry=view.suggestedEntryMode&&view.suggestedEntryMode!==view.entryMode?view.suggestedEntryMode:null;
 const pendingCount=proposals.length+Number(!!suggestedCategory)+Number(!!suggestedEntry);

 return <section className="planner-case-review"  data-testid="planner-case-review">
  {persisted&&<div className="planner-saved" data-testid="planner-save-result"><p ref={savedMessage} tabIndex={-1} role="status">{saved?w.saved:w.priorSaved}</p>{onOpenSaved&&<button type="button" className={control+" planner-primary"} data-testid="planner-open-saved" disabled={busy} onClick={()=>onOpenSaved(persisted)}>{w.open}</button>}</div>}
  {view.status!=="active"&&<p role="status">{w.notActive}</p>}
  {ownerCashReview&&ownerView===view&&view.status==="active"&&isCurrent&&<OwnerCashReview view={ownerView} locale={locale} busy={busy} isCurrent={isCurrent} onEdit={onEdit} detailsName={detailsName}/>}
  {view.roadmap&&<>{view.roadmap.stale&&<p role="status" data-testid="planner-roadmap-stale">{w.stale}</p>}
   <details name={detailsName} className="planner-tool planner-steps" onToggle={showOpened}><summary className="min-h-[48px] cursor-pointer" data-testid="planner-roadmap-details">{mw.other}</summary>
    <label className="block">{w.step}<select className={control} data-testid="planner-phase-select" value={phase} onChange={e=>setPhase(e.target.value)}>{view.roadmap.phases.map(p=><option key={p.key} value={p.key}>{p.title}</option>)}</select></label>
    {row&&<article data-testid="planner-current-phase" aria-live="polite" className="space-y-1 py-2">
      <h3>{row.title}</h3>
      <p data-testid="planner-phase-status">{row.status==="stale"?w.stale:w[row.status]}</p>
      {row.status!=="stale"&&!row.unknowns.includes(row.guidance)&&<p>{row.guidance}</p>}
      {row.unknowns.length>0&&<p><strong>{w.unknown}:</strong> {row.unknowns.join(" · ")}</p>}
      <p>{w.viewOnly}</p>
    </article>}
   </details></>}
  {view.attachedCash&&<AttachedCashSummary attached={view.attachedCash} caseRef={ref} locale={locale}/>}
  {view.status==="active"&&(proposals.length>0||suggestedCategory||suggestedEntry)&&<details name={detailsName} className="planner-tool planner-proposal-tool" onToggle={showOpened} data-testid="planner-proposal-review"><summary className="min-h-[48px] cursor-pointer" data-testid="planner-proposal-details">{pw.title} <span className="planner-pending-count">{pendingCount}</span></summary>
   <p>{pw.note}</p>
   {proposal&&<div className="space-y-2 py-2" data-testid="planner-proposal-current">
    {proposals.length>1&&<label className="block">{pw.choose}<select className={control} data-testid="planner-proposal-select" disabled={busy} value={proposal.id} onChange={e=>{proposalAuthority.current={};setProposalId(e.target.value)}}>{proposals.map(p=><option key={p.id} value={p.id}>{captions[p.field][li]}</option>)}</select></label>}
    <div className="planner-fact-readback"><span>{captions[proposal.field][li]} · {pw[proposal.action]}</span><p>{proposal.value}</p></div>
    {proposal.paise!==null&&<p>{pw.money}: <strong className="whitespace-nowrap">{rupees(proposal.paise)}</strong></p>}
    {proposal.openingPaise!==null&&<p>{pw.opening}: {rupees(proposal.openingPaise)}</p>}
    {proposal.cashEvents.length>0&&<ul>{proposal.cashEvents.map((e,i)=><li key={i}>{pw.day} {e.day} · {pw[e.kind]} · {e.label} · {rupees(e.paise)} (#{e.sequence})</li>)}</ul>}
    {ownerCashAtomicOnly&&["available_capital","household_reserve","cash_pool"].includes(proposal.field)?<p>{cashWords[locale].reviewInstead}</p>:proposalConfirmable(proposal)?<button type="button" className={control+" planner-primary"} disabled={busy} data-testid="planner-proposal-confirm" onClick={()=>proposalEdit({confirm_draft_ids:[proposal.id]})}>{pw.yes}</button>:<p>{pw.later}</p>}
    <button type="button" className={control} disabled={busy} data-testid="planner-proposal-reject" onClick={()=>proposalEdit({reject_draft_ids:[proposal.id]})}>{pw.no}</button>
   </div>}
   {(suggestedCategory||suggestedEntry)&&<details className="planner-meta-detail"><summary>{mw.meta}</summary>{suggestedCategory&&<div className="space-y-2 py-2"><p>{pw.category}: {categoryLabels[suggestedCategory][li]}</p><button type="button" className={control} data-testid="planner-category-confirm" disabled={busy} onClick={()=>proposalEdit({confirm_business_category:suggestedCategory})}>{pw.use}</button></div>}
   {suggestedEntry&&<div className="space-y-2 py-2"><p>{pw.entry}: {entryLabels[suggestedEntry][li]}</p><button type="button" className={control} data-testid="planner-entry-confirm" disabled={busy} onClick={()=>proposalEdit({confirm_entry_mode:suggestedEntry})}>{pw.use}</button></div>}</details>}
  </details>}
  {view.status==="active"&&view.turn.interaction.kind==="task"&&cashPreview&&isCurrent&&<PlannerDatedCashReview caseRef={ref} locale={locale} detailsName={detailsName} sanitize={sanitize} isCurrent={isCurrent} preview={cashPreview} attached={view.attachedCash} attach={schedule=>{if(view.status==="active"&&!busy&&isCurrent())onEdit(view,{expected_revision:ref.revision,expected_snapshot_id:ref.snapshot_id,expected_as_of:ref.as_of,locale:real?view.turn.locale:locale,withdraw_chosen_plan:false,clear_dated_cash:false,dated_cash_schedule:schedule,expected_dated_cash_schedule_revision:view.attachedCash?.schedule.schedule_revision??0})}}/>}
  {view.status==="active"&&facts.length>0&&<details name={detailsName} className="planner-tool" onToggle={showOpened}><summary className="min-h-[48px] cursor-pointer" data-testid="planner-edit-details">{w.facts}</summary>
   {!facts.length?<p>{w.noFact}</p>:<div className="space-y-2 py-2"><label className="block">{w.choose}<select data-testid="planner-edit-field" className={control} disabled={busy} value={editField} onChange={e=>{const f=facts.find(x=>x.field===e.target.value);editAuthority.current={};setEditField(f?.field??"");setEditText(f?.value??"");setEditUnknown(false);setCheckedEdit(false)}}><option value="">{w.choose}</option>{facts.map(f=><option key={f.id} value={f.field}>{captions[f.field][li]}</option>)}</select></label>
    {selected&&<><p>{captions[selected.field][li]}: {selected.unknown?w.unknownValue:selected.value}</p>
     <label className="block">{w.change}<input className={control} data-testid="planner-edit-value" value={editText} maxLength={240} disabled={busy||editUnknown} onChange={e=>{editAuthority.current={};setEditText(e.target.value);setCheckedEdit(false)}}/></label>
     <label className="flex items-center gap-2 min-h-[48px]"><input type="checkbox" checked={editUnknown} onChange={e=>{editAuthority.current={};setEditUnknown(e.target.checked);setCheckedEdit(false)}} disabled={busy}/>{w.withdraw}</label>
     <p>{w.scope}</p><label className="flex items-center gap-2 min-h-[48px]"><input type="checkbox" data-testid="planner-edit-confirm" checked={checkedEdit} disabled={busy} onChange={e=>{editAuthority.current={};setCheckedEdit(e.target.checked)}}/>{w.confirmEdit}</label>
     <button type="button" className={control} data-testid="planner-edit-apply" disabled={!canEdit} onClick={()=>{if(canEdit&&selected&&editAuthority.current===editRender){editAuthority.current={};onEdit(view,{expected_revision:ref.revision,expected_snapshot_id:ref.snapshot_id,expected_as_of:ref.as_of,locale:real?view.turn.locale:locale,withdraw_chosen_plan:false,clear_dated_cash:false,updates:[{field:selected.field,action:editUnknown?"mark_unknown":"set",value:editUnknown?null:editText.trim()}]})}}}>{w.apply}</button></>}
   </div>}
  </details>}
  {saveEligible&&view.status==="active"&&view.roadmap&&!view.roadmap.stale&&view.turn.interaction.kind==="task"&&view.turn.interaction.task.status==="ready_to_review"&&<details ref={saveDetails} name={detailsName} className="planner-tool planner-save-tool" onToggle={event=>{retireSave();showOpened(event)}}><summary className="min-h-[48px] cursor-pointer" data-testid="planner-save-details" onClick={retireSave}>{real?w.save:mw.save}</summary>
    <div className="space-y-2 py-2"><p>{w.review}</p><p className="font-semibold">{view.roadmap.title}</p>{view.attachedCash&&<p data-testid="planner-save-cash-scope">{{en:"Cash dates stay in this session. Saving the draft creates no cash or payment record.",te:"ఈ డబ్బు తేదీలు ఇప్పటి ప్లాన్‌లో మాత్రమే ఉంటాయి. ఈ సేవ్‌తో డబ్బు లేదా చెల్లింపు లెక్క నమోదు కాదు.",hi:"ये पैसे की तारीख़ें सिर्फ मौजूदा प्लान में हैं। इस सेव से पैसे या भुगतान का रिकॉर्ड नहीं बनेगा।"}[locale]}</p>}{confirmedFacts.length>0&&<p className="font-semibold">{pw.reported}</p>}<ul>{confirmedFacts.map(f=><li key={f.id}>{captions[f.field][li]}: {f.unknown?w.unknownValue:f.value}{f.paise!==null&&<> · {rupees(f.paise)}</>}</li>)}</ul>{proposals.length>0&&<p data-testid="planner-save-unconfirmed">{pw.pending}</p>}
     <label className="block">{w.label}<input data-testid="planner-save-label" className={control} autoComplete="off" value={label} maxLength={80} disabled={busy} onChange={e=>{saveAuthority.current={};setLabel(e.target.value);setConfirmed(false)}}/></label>
     <label className="flex items-center gap-2 min-h-[48px]"><input data-testid="planner-save-confirm" type="checkbox" checked={confirmed} disabled={busy} onChange={e=>{if(!openSave()||busy||saveSent.current||saveAuthority.current!==saveRender){e.currentTarget.checked=false;retireSave();return}saveAuthority.current={};setConfirmed(e.target.checked)}}/>{w.confirmSave}</label>
     <button type="button" className={control+" planner-primary"} data-testid="planner-save-confirmed" disabled={!canSave} onClick={()=>{if(canSave&&openSave()&&!saveSent.current&&saveAuthority.current===saveRender){saveSent.current=true;saveAuthority.current={};setConfirmed(false);saveOp.current??=crypto.randomUUID();onSave(view,{expected_revision:ref.revision,expected_snapshot_id:ref.snapshot_id,expected_as_of:ref.as_of,founder_confirmed:true,operation_id:saveOp.current,plan_label:label.trim(),...(canLink?{link_existing_venture_id:view.savedVentureId,expected_venture_case_revision:ownerRevision}: {})})}}}>{w.saveButton}</button>
    </div>
   </details>}
 </section>;
}
