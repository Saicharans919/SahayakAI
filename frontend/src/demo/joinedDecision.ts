import { advanceJourney, emptyJourney, currentDecisionBasis, activeFirstCycleAuthority, canDeclineReview, usesFirstCycle, receiptVersion, type Action, type JourneyState } from "../features/founder_local_journey/model";
import { journeyCopy } from "../features/founder_local_journey/copy";
import type { Choice, Receipt } from "../features/founder_local_journey/model";
import { firstCycleDecisionCopy,cycleEstimateCopy } from "../features/founder_local_journey/first-cycle-copy";
import { cycleSalesCopy } from "../features/founder_local_journey/first-cycle-sales-view";
import { firstCycleComparisonMetrics, type FirstCycleGrade } from "../features/founder_local_journey/first-cycle-estimate";
import { formatPaise, type CanvasLocale } from "../features/founder_canvas/model";
import { exactNumber } from "../i18n/localNumbers";
import type { components } from "../api/schema";
type S = components["schemas"];
export type DemoDecision = Readonly<{
  label:string; intent:"critique"|"discover"|"operate"; unit:string|null; quantity:number|null; capacity:number|null;
  upfront:number|null; available:number|null; cap:number|null; shortfall:number|null; smaller:number|null;
  binding:"time"|"cash"|"both"|"neither"|"unknown"; paper:boolean; condition:string; missing:boolean;
  resourceHold:boolean; cycleGrade:FirstCycleGrade|null; work:string|null; sell:string|null; channel:string|null;
}>;
export type DemoTransfer=Readonly<{id:string;plan:DemoDecision;locale:CanvasLocale;choice:Choice;receiptReason:Receipt["reason"]}>;
const labels = {
 en:{qty:"Quantity",minutes:"Available minutes",per:"Minutes per unit",cost:"Cost per unit",fixed:"Fixed cost",cash:"Available cash",offer:"Fictional packs",unit:"pack",place:"Fictional market",prefix:"Fictional case",capacity:"Time allows",upfront:"Upfront cost",gap:"Cash shortfall",smaller:"Smaller batch",unknown:"Not known",basis:"Based only on the fictional figures you reviewed, not verified local prices or demand.",safe:"Check a possible buyer at no cost first; do not treat this as approval to spend.",paper:"Use a no-spend paper trial until costs and available cash are confirmed.",blocked:"Do not commit to this batch yet.",fits:"The entered batch fits these time and cash assumptions only.",need:"Some essential facts are missing.",question:"Enter six labelled figures (use ? if unknown) or open the guided decision. No live market or policy evidence is admitted.",choose:"Try the guided decision",guided:"Start a guided business decision",operating:"Open fictional operating workspace",handoff:"Carry this reviewed plan into My Business",handoffNote:"Copies only the current hypothetical plan, assumptions and next decision. No practice handover or payment becomes a record.",copied:"This is your copied fictional plan. Review its decision in Venture cases; no order or financial record was created.",time:"Time is short",cashShort:"Cash is short",both:"Both time and cash are short"},
 te:{qty:"పరిమాణం",minutes:"ఉన్న నిమిషాలు",per:"ఒక్క దానికి నిమిషాలు",cost:"ఒక్క దానికి ఖర్చు",fixed:"ఇతర ఖర్చు",cash:"ఉన్న నగదు",offer:"నమూనా ప్యాకెట్లు",unit:"ప్యాకెట్",place:"నమూనా మార్కెట్",prefix:"నమూనా ప్రణాళిక",capacity:"సమయానికి సరిపోయేవి",upfront:"ముందు ఖర్చు",gap:"నగదు లోటు",smaller:"చిన్న పరిమాణం",unknown:"తెలియదు",basis:"ఇవి మీరు చూసిన నమూనా లెక్కలు మాత్రమే. నిజమైన స్థానిక ధరలు, డిమాండ్ నిర్ధారణ కాదు.",safe:"ఖర్చు లేకుండా ఒక కొనుగోలుదారును అడగండి. ఖర్చుకు అనుమతి కాదు.",paper:"ఖర్చు, చేతిలో నగదు నిర్ధారించే వరకు ఖర్చులేని అభ్యాసం చేయండి.",blocked:"ఇప్పుడే ఈ పరిమాణానికి మాట ఇవ్వకండి.",fits:"మీరు ఇచ్చిన సమయం, నగదు అంచనాలకు మాత్రమే ఈ పరిమాణం సరిపోతుంది.",need:"కొన్ని అవసరమైన వివరాలు తెలియవు.",question:"ఆరు వివరాలు రాయండి (తెలియకపోతే ?). లేదా మార్గదర్శక అభ్యాసం తెరవండి. స్థానిక ఆధారాలు నిర్ధారించలేదు.",choose:"మార్గదర్శక అభ్యాసం",guided:"వ్యాపార నిర్ణయం కోసం మార్గదర్శక అభ్యాసం",operating:"నమూనా వ్యాపారం తెరవండి",handoff:"చూసిన ప్రణాళికను నా వ్యాపారానికి తీసుకెళ్లండి",handoffNote:"ఈ నమూనా ప్రణాళిక, అంచనాలు, తదుపరి నిర్ణయం మాత్రమే వెళ్తాయి. అభ్యాసం నిజమైన అమ్మకం లేదా చెల్లింపు కాదు.",copied:"మీ నమూనా ప్రణాళిక తీసుకువచ్చాం. వ్యాపార ప్రణాళికల్లో చూడండి. ఆర్డర్ లేదా నగదు రికార్డు లేదు.",time:"సమయం సరిపోదు",cashShort:"నగదు సరిపోదు",both:"సమయం, నగదు రెండూ సరిపోవు"},
 hi:{qty:"मात्रा",minutes:"उपलब्ध मिनट",per:"प्रति इकाई मिनट",cost:"प्रति इकाई लागत",fixed:"अन्य लागत",cash:"उपलब्ध नकद",offer:"नमूना पैकेट",unit:"पैकेट",place:"नमूना बाजार",prefix:"नमूना योजना",capacity:"समय में संभव संख्या",upfront:"पहले की लागत",gap:"नकद की कमी",smaller:"छोटी मात्रा",unknown:"पता नहीं",basis:"केवल आपके देखे हुए काल्पनिक आंकड़े हैं। स्थानीय कीमत या मांग की पुष्टि नहीं हुई है।",safe:"खर्च से पहले किसी संभावित ग्राहक से पूछें। यह खर्च की मंजूरी नहीं है।",paper:"लागत और उपलब्ध नकद की पुष्टि होने तक बिना खर्च का अभ्यास करें।",blocked:"अभी इतनी मात्रा का वादा न करें।",fits:"यह मात्रा केवल दर्ज समय और नकद के अनुमान में बैठती है।",need:"कुछ जरूरी जानकारी उपलब्ध नहीं है।",question:"छह विवरण लिखें (पता न हो तो ?) या मार्गदर्शित अभ्यास खोलें। स्थानीय प्रमाण की पुष्टि नहीं हुई है।",choose:"मार्गदर्शित निर्णय",guided:"व्यवसाय निर्णय का मार्गदर्शित अभ्यास",operating:"नमूना कारोबार खोलें",handoff:"देखी हुई योजना मेरे कारोबार में ले जाएं",handoffNote:"केवल काल्पनिक योजना, अनुमान और निर्णय जाएंगे। अभ्यास असली बिक्री या भुगतान नहीं बनता।",copied:"आपकी काल्पनिक योजना आ गई है। कारोबार की योजनाओं में देखें। कोई ऑर्डर या पैसा दर्ज नहीं हुआ।",time:"समय कम है",cashShort:"नकद कम है",both:"समय और नकद दोनों कम हैं"}
} as const;
export const demoWords=(locale:string)=>labels[locale==="te"||locale==="hi"?locale:"en"];
const modeMap={critique:"challenge_idea",discover:"discover_skill",operate:"existing_operator"} as const;
export const demoMode=(mode:DemoDecision["intent"])=>modeMap[mode];
function knownPlace(p:{state:string;label?:string}):string|null{return p.state==="founderStated"?p.label??null:null}
function snapshot(state:JourneyState):DemoDecision|null {
  const plan=state.plan,basis=currentDecisionBasis(state);
  if(!plan||state.amountsHidden||state.audience!=="adultPractice"||plan.packet.caseRevision!==state.revision||plan.packet.intent!==state.mode)return null;
  const r=state.receipt;
  // The real reducer issues a refusal receipt without handover/payment. Its
  // decision readback intentionally excludes it. Check that exact current
  // refusal, not a manufactured paid/handover result.
  const reason=plan.binding==="both"?"bothLimited":plan.binding==="time"?"timeLimited":plan.binding==="cash"?"cashLimited":null;
  const declined=state.stage==="receipt"&&!!r&&r.kind==="practiceOnly"&&r.version===receiptVersion&&r.planned===plan&&r.mode===state.mode&&
    r.caseRevision===state.revision&&r.outcomeRevision===state.outcomeRevision&&r.handover===null&&r.payment===null&&
    state.handover===null&&state.payment===null&&r.suggested==="decline"&&r.reason===reason&&
    !usesFirstCycle(state)&&canDeclineReview(plan);
  if(!basis&&!declined)return null;
  const condition=basis?.condition??(plan.binding==="cash"?"upfrontCost":"timeOrQuantity");
  const p=plan.packet, cycle=activeFirstCycleAuthority(state), metrics=cycle?firstCycleComparisonMetrics(cycle):null;
  const complex=state.firstCycle!==null, qty=p.requested.state==="founderStated"?p.requested.count:null;
  const originalCash=plan.cash.state==="assumption"?plan.cash:null;
  const upfront=complex?metrics?.totalPaise??null:originalCash?.paise??null;
  const statedCash=state.cashChoice==="estimate"&&state.numbers.businessCash?exactNumber(state.numbers.businessCash,"rupees"):null;
  // Explicit reported cash remains known when costs are missing; it is not an
  // affordability clearance. Complex cycle inputs require the current authority.
  const cash=complex?metrics?.cashPaise??null:originalCash?.businessCash??(statedCash?.status==="ok"?statedCash.value:null);
  const cap=complex?metrics?.capPaise??null:null;
  const shortfall=upfront!==null&&cash!==null?Math.max(0,upfront-cash):null;
  const binding=complex?(qty!==null&&plan.capacity!==null&&upfront!==null&&cash!==null?(qty>plan.capacity?(shortfall?"both":"time"):shortfall?"cash":"neither"):"unknown"):plan.binding;
  return Object.freeze({label:p.offer,intent:p.intent,unit:p.requested.unit,quantity:qty,capacity:plan.capacity,
    upfront,available:cash,cap,shortfall,smaller:complex?null:plan.reducedQuantity,binding,paper:plan.cash.state==="noSpend",
    condition,resourceHold:plan.resource==="unavailable"||plan.resource==="unsure",cycleGrade:cycle?.grade??null,
    missing:qty===null||plan.capacity===null||upfront===null||cash===null||complex&&!metrics,
    work:knownPlace(p.places.work),sell:knownPlace(p.places.sell),channel:p.sellingChannel?.state==="founderStated"?p.sellingChannel.channel:null});
}
const issued=new WeakSet<DemoTransfer>();const saved:DemoTransfer[]=[];
/** Only a current reviewed practice receipt can issue a transfer; no ledger or payment is copied. */
export function issueDemoTransfer(state:JourneyState,l:CanvasLocale):DemoTransfer|null{
 const r=state.receipt,plan=snapshot(state);
 if(state.stage!=="receipt"||state.audience!=="adultPractice"||!r||!plan||r.kind!=="practiceOnly"||r.planned!==state.plan||r.caseRevision!==state.revision||r.outcomeRevision!==state.outcomeRevision||!r.chosen)return null;
 const t=Object.freeze({id:crypto.randomUUID(),plan,locale:l,choice:r.chosen,receiptReason:r.reason});issued.add(t);return t;
}
export function acceptDemoTransfer(t:DemoTransfer):boolean {
 if(!issued.has(t)||saved.some(x=>x.id===t.id))return false;
 issued.delete(t);saved.unshift(t);return true;
}
export function transferDecisionText(t:DemoTransfer,l:CanvasLocale=t.locale):string {
 const c=journeyCopy[l], lead=({en:"Founder chose (fictional rehearsal): ",te:"నమూనాలో ఎంచుకున్నది: ",hi:"नमूने में चुना: "})[l];
 return demoDecisionText(t.plan,l)+" "+lead+c.decisions[t.choice]+". "+c.reasons[t.receiptReason]+".";
}
export function retiredTransferText(t:DemoTransfer):string {
 const l=t.locale,c=journeyCopy[l];
 const notice=({en:"Historical fictional plan; the scope or quote changed. Review this case again. Earlier cost and fit are not current. Founder had chosen: ",te:"పాత నమూనా ప్రణాళిక. పరిధి లేదా ధర వివరాలు మారాయి. మళ్లీ చూడండి. ముందు చూపిన ఖర్చు ఇప్పుడు వర్తించదు. ముందు ఎంచుకున్నది: ",hi:"पुरानी काल्पनिक योजना; दायरा या भाव बदला है। फिर से समीक्षा करें। पिछली लागत और निर्णय अब लागू नहीं हैं। पहले चुना था: "})[l];
 return notice+c.decisions[t.choice]+".";
}
export function demoTransfers():readonly DemoTransfer[]{return [...saved]}
export function demoLatestTransfer():DemoTransfer|undefined{return saved[0]}
const numeric=["quantity","availableMinutes","minutesPerUnit","unitCost","fixedCost","businessCash"] as const;
export function demoPrompt(l:CanvasLocale,values:readonly string[]):string{
 const w=demoWords(l);return [w.qty,w.minutes,w.per,w.cost,w.fixed,w.cash].map((k,i)=>k+" = "+values[i]).join("; ");
}
export function demoSamples(l:CanvasLocale){
 const w=demoWords(l);return {names:[w.fits,w.both,w.need],prompts:[
   demoPrompt(l,["10","120","10","80","100","1000"]),
   demoPrompt(l,["10","60","10","80","100","500"]),
   demoPrompt(l,["10","?","?","?","?","0"])
 ]};
}
export function parseDemoRequest(message:string):string[]|null{
 // Closed, localized labelled format. Never interpret an unmarked number as
 // budget, cash, money paid or a buyer commitment.
 const ascii=message.normalize("NFKC").replace(/[\u0966-\u096f\u0c66-\u0c6f]/g,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)>=0x0c66?0x0c66:0x0966))).trim();
 for(const l of ["en","te","hi"] as const){
  const w=demoWords(l),keys=[w.qty,w.minutes,w.per,w.cost,w.fixed,w.cash],parts=ascii.split(";").map(x=>x.trim());
  if(parts.length!==6)continue;
  const values:string[]=[];let good=true;
  for(let i=0;i<6;i++){const p=parts[i].split("=");if(p.length!==2||p[0].trim().toLowerCase()!==keys[i].toLowerCase()||! /^(?:\?|\d{1,6}(?:\.\d{1,2})?)$/.test(p[1].trim())){good=false;break};values.push(p[1].trim())}
  if(good)return values;
 }return null;
}
export function reviewDemoNumbers(values:readonly string[],l:CanvasLocale):DemoDecision|null{
 if(values.length!==6)return null;
 let state=emptyJourney();
 function run(a:Omit<Action,"displayRevision">|Record<string,unknown>){
   state=advanceJourney(state,{...a,caseRevision:state.revision,outcomeRevision:state.outcomeRevision,displayRevision:state.displayRevision} as Action);
 }
 run({type:"adult"});run({type:"mode",mode:"critique"});
 const w=demoWords(l);
 for(const [field,value] of Object.entries({offer:w.offer,unit:w.unit,work:w.place,sell:w.place}))run({type:"text",field,value});
 run({type:"cash",value:"estimate"});
 numeric.forEach((field,i)=>{if(values[i]!=="?")run({type:"number",field,value:{text:values[i],locale:"en"}})});
 run({type:"terms",value:"complete"});run({type:"checkOffer"});
 return state.stage==="review"?snapshot(state):null;
}
export function demoDecisionText(d:DemoDecision,l:CanvasLocale):string{
 const w=demoWords(l);
 const statusBase=d.binding==="both"?w.both:d.binding==="cash"?w.cashShort:d.binding==="time"?w.time:d.paper?w.paper:d.missing||d.resourceHold?w.need:w.fits;
 const cycle=d.cycleGrade;
 const status=cycle&&cycle!=="fitsThisCycle"?(cycle==="fullCannotCover"||cycle==="paidUnitsShort"||cycle==="salesUnknown"?cycleSalesCopy[l][cycle]:cycle==="incomplete"?firstCycleDecisionCopy[l].incomplete:cycleEstimateCopy[l].next[cycle]):statusBase;
 const counts=(n:number|null)=>n===null?w.unknown:String(n);
 const cash=(n:number|null)=>n===null?w.unknown:formatPaise(n,l);
 const lines=[status,w.qty+": "+counts(d.quantity),w.capacity+": "+counts(d.capacity),w.upfront+": "+cash(d.upfront),w.cash+": "+cash(d.available)];
 if(d.cap!==null)lines.push(({en:"Spending limit",te:"ఖర్చు పరిమితి",hi:"खर्च सीमा"})[l]+": "+cash(d.cap));
 if(d.shortfall!==null)lines.push(w.gap+": "+cash(d.shortfall));
 if(d.smaller!==null)lines.push(w.smaller+": "+counts(d.smaller));
 return lines.join(". ")+". "+(d.binding==="time"||d.binding==="cash"||d.binding==="both"?w.blocked:d.missing||d.paper?w.paper:w.safe)+" "+w.basis;
}
export function evaluateDemoReceipt(d:DemoDecision|undefined, result:S["ScenarioEstimateResponse"]|null,l:CanvasLocale,retired:boolean):Pick<S["DecisionReceiptV1"],"verdict"|"summary"|"cheapest_safe_next_step"|"missing_facts"|"risks_and_constraints"|"calculations"> {
 const w=demoWords(l),calculations:S["DecisionCalculationLine"][]=[];
 const line=(label:string,n:number|null)=>{if(n!==null)calculations.push({label,amount_paise:n,display_value:formatPaise(n,l),engine_source:"blueprint_cash"})};
 let verdict:S["DecisionReceiptV1"]["verdict"]="needs_more_facts";
 let summary:string=w.need+" "+w.basis,next:string=w.paper;
 if(d&&!retired){summary=demoDecisionText(d,l);verdict=d.binding==="cash"||d.binding==="both"||d.cycleGrade==="overCap"||d.cycleGrade==="overBoth"?"do_not_spend":d.binding==="time"||d.resourceHold?"hold":d.paper||d.missing?"needs_more_facts":d.cycleGrade&&d.cycleGrade!=="fitsThisCycle"?"hold":"caution";next=verdict==="caution"?w.safe:w.paper;line(w.upfront,d.upfront);line(w.cash,d.available);line(w.gap,d.shortfall);if(d.cap!==null)line(({en:"Spending limit",te:"ఖర్చు పరిమితి",hi:"खर्च सीमा"})[l],d.cap)}
 // Latest explicitly reviewed scenario is another constraint, never approval.
 const gap=result?.moq_purchase?.cash_gap_paise??null,dated=result?.dated_cash;
 if(result?.moq_purchase)line(w.upfront,result.moq_purchase.total_cost_paise);
 if(gap!==null)line(w.gap,gap);
 if(dated)line(w.gap,dated.peak_shortfall_paise);
 if((gap??0)>0||dated?.has_shortfall){verdict="do_not_spend";summary=w.cashShort+". "+w.blocked+" "+w.gap+": "+formatPaise(Math.max(gap??0,dated?.peak_shortfall_paise??0),l)+". "+w.basis;next=w.paper}
 else if(!d&&!retired&&(gap===0||dated&&!dated.has_shortfall)&&!(result?.missing_facts?.length)){verdict="caution";summary=w.safe+" "+w.basis;next=w.safe}
 if(result?.missing_facts?.length&&verdict==="caution")verdict="needs_more_facts";
 return {verdict,summary,cheapest_safe_next_step:next,calculations,risks_and_constraints:[w.basis],missing_facts:verdict==="needs_more_facts"?[{key:"current_review",question:w.question,why_it_matters:w.paper}]:[]};
}