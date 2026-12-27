/**
 * Fictional Render API. Never delegates to the actual transport or authenticates
 * a user. Only the explicit demo methods below can return synthetic values.
 * This module is tree-shaken from ordinary builds.
 */
import type { components } from "../api/schema";
import type { OrderLedgerEventReceipt, OrderLedgerEventRequest, OrderLedgerProjectionResponse, VentureCaseResponse, VentureCaseCreateRequest, VentureQuoteResponse, VentureQuoteCreateRequest, CoFounderTurnRequest, CoFounderFinalTurnPayload, WhatIfRequest, WhatIfPreviewResponse } from "../api/client";
import { ApiError } from "../api/client";
import { checkedCreditPayload } from "../api/creditReadBasis";
import { cashReviewDay } from "../features/cofounder_context/cash-review-day";
import { checkCaseDay } from "../features/founder_local_journey/case-packet";
import { demoTransfers, demoLatestTransfer, demoWords, demoMode, demoDecisionText, parseDemoRequest, reviewDemoNumbers, evaluateDemoReceipt, transferDecisionText, retiredTransferText, type DemoDecision } from "./joinedDecision";
import type { CanvasLocale } from "../features/founder_canvas/model";
type S=components["schemas"];
const uuid=()=>crypto.randomUUID(), now=()=>new Date().toISOString(), day=cashReviewDay;
const money=(p:number)=>(p/100).toFixed(2);
const paise=(v:unknown)=>{const s=String(v);if(!/^\d+(\.\d{1,2})?$/.test(s))throw held();const [r,p=""]=s.split(".");const n=Number(r)*100+Number(p.padEnd(2,"0"));if(!Number.isSafeInteger(n))throw held();return n};
function held(){return new ApiError("This live operation is unavailable in the fictional demo.",503,"EMERGENCY_STOP_ACTIVE","ఈ నమూనాలో నిజమైన సేవ అందుబాటులో లేదు.","इस नमूने में असली सेवा उपलब्ध नहीं है।")}
const decimalSix=(v:unknown)=>{const s=String(v);if(!/^\d+(\.\d{1,6})?$/.test(s))throw held();const [r,f=""]=s.split(".");return BigInt(r)*1000000n+BigInt(f.padEnd(6,"0"))};
const decimalText=(v:bigint)=>{const whole=v/1000000n,part=String(v%1000000n).padStart(6,"0").replace(/0+$/,"");return String(whole)+(part?"."+part:"")};
const clone=<T,>(v:T):T=>structuredClone(v);
const checkedDay=(value:string)=>checkCaseDay(value)!=="invalid"&&value.length>0;
const effectiveQuote=(q:VentureQuoteResponse):VentureQuoteResponse=>({...q,effective_status:q.status==="withdrawn"?"withdrawn":q.status==="expired"||!checkedDay(q.issued_on)||q.issued_on>day()||q.expires_on&&(!checkedDay(q.expires_on)||q.expires_on<day())?"expired":"active"});

export function makeDemoApi<T extends object>():T {
 const cases:VentureCaseResponse[]=[],quotes:VentureQuoteResponse[]=[];
 const transferred=new Map<string,DemoDecision>();
 function syncTransfers(){
  for(const t of [...demoTransfers()].reverse()){
   if(transferred.has(t.id))continue;
   const d=t.plan;transferred.set(t.id,d);
   cases.unshift({id:t.id,venture_id:t.id,label:d.label,business_category:"custom",case_revision:1,status:"active",entry_mode:demoMode(d.intent),work_place:d.work,sell_place:d.sell,channel:d.channel,authored_text:transferDecisionText(t),confirmed_facts:{},withdrawn_dependencies:[],created_at:now(),updated_at:now()});
  }
 }
 let savedInventory:S["InventoryStockResponse"][]=[{id:"demo-stock",ingredient_name:"Demo essentials pack",stock_on_hand:"24",per_meal_qty:"1",unit:"pack",unit_cost_inr:"80.00",record_version:1}];
 let orders:S["OrderResponse"][]=[{id:"11111111-1111-4111-8111-000000000002",customer_label:"Fictional family",items:[{item:"Demo essentials",quantity:10}],business_category:"retail_vending",unit_label:"pack",status:"confirmed",total_amount_inr:"1200.00",advance_paid_inr:"0.00",amount_paid_inr:"0.00",udhaar_due_inr:"0.00",record_version:1}];
 const events:OrderLedgerEventReceipt[]=[];
 let ledger:OrderLedgerProjectionResponse={order_id:"11111111-1111-4111-8111-000000000002",order_total_paise:120000,recognized_sales_paise:0,advance_liability_paise:0,physical_cash_received_paise:0,digital_received_paise:0,outstanding_credit_paise:0,net_returns_paise:0,handover_completed:false,event_count:0,conservation_balanced:true};
 let firewall:S["CapitalFirewallStatusResponse"]={total_savings_inr:"15000.00",household_reserve_inr:"5000.00",business_limit_inr:"10000.00",spent_so_far_inr:"0.00",remaining_limit_inr:"10000.00",reserve_protected:true,exceeds_business_limit:false,over_limit_by_inr:"0.00",pool:"includes_household"};
 const financePreviews=new Map<string,{body:string,result:WhatIfPreviewResponse}>();
 const profileBasis={profile_id:"11111111-1111-4111-8111-000000000001",version:1};
 const financeHistory:S["FinancialScenarioSummary"][]=[];
 const reversalReceipts=new Map<string,S["ActionReverseResponse"]>();
 const commitInputs=new Map<string,string>();
 function estimate(b:WhatIfRequest):WhatIfPreviewResponse {
  // Bounded teaching scenario, not a replacement for the real scenario engine.
  // Refuse unsupported terms rather than imply affordability/approval.
  const qty=b.daily_meals,price=paise(b.selling_price_per_meal_inr),unit=paise(b.ingredient_cost_per_meal_inr),fixed=paise(b.fixed_daily_overhead_inr);
  if(!Number.isSafeInteger(qty)||qty<1||[b.cancelled_orders,b.credit_sales_unpaid_inr,b.customer_advances_inr,b.ingredient_cost_shock_percent,b.owner_draw_inr,b.proposed_monthly_emi_inr,b.supplier_credit_payable_inr,b.wastage_percent,b.recoverable_ingredient_value_inr].some(v=>Number(v)!==0))throw held();
  const maxUnits=Math.floor(Number(b.founder_hours_per_day)/Number(b.hours_per_unit));
  if(!Number.isSafeInteger(maxUnits)||maxUnits<qty)throw held();
  const revenue=qty*price,cost=qty*unit+fixed,profit=revenue-cost,margin=price-unit;
  if(![revenue,cost,profit,margin,profit*26].every(Number.isSafeInteger))throw held();const key=uuid(),shocked=Math.round(unit*1.2);
  const result:WhatIfPreviewResponse={saved:false,review_key:key,actual_profit_inr:money(profit),break_even_achievable:margin>0&&Math.ceil(fixed/margin)<=maxUnits,break_even_meals:margin>0?Math.ceil(fixed/margin):null,break_even_units:margin>0?Math.ceil(fixed/margin):null,business_category:b.business_category??"retail_vending",cancellation_mode:"none",capacity_cap_exceeded:qty>maxUnits,cash_on_hand_inr:money(profit),committed_cancellation_loss_inr:"0.00",credit_receivables_inr:"0.00",customer_advances_liability_inr:"0.00",economic_archetype:b.economic_archetype??"buy_resell",effective_unit_ingredient_cost_inr:money(unit),estimated_monthly_profit_inr:money(profit*26),exceeds_business_limit:cost>paise(firewall.business_limit_inr),explanation_en:"Fictional one-day example: all listed sales are paid, costs are paid, opening cash assumed zero; not actual account cash or advice.",explanation_te:"నమూనా రోజువారీ అంచనా మాత్రమే.",explanation_hi:"केवल दैनिक नमूना अनुमान।",fulfilled_meals:qty,fulfilled_units:qty,gross_margin_percent:price?String(100*margin/price):null,high_debt_risk:false,imputed_founder_labour_cost_inr:"0.00",ingredient_cost_inr:money(qty*unit),llm_math_replaced:false,max_daily_units_by_hours:maxUnits,owner_draw_inr:"0.00",profit_after_founder_labour_inr:money(profit),proposed_monthly_emi_inr:"0.00",revenue_inr:money(revenue),shocked_plus_20_profit_inr:money(revenue-shocked*qty-fixed),shocked_plus_20_unit_cost_inr:money(shocked),supplier_credit_payable_inr:"0.00",total_operating_cost_inr:money(cost),unit_contribution_margin_inr:money(margin),unit_label:b.unit_label??"pack",wastage_cost_inr:"0.00",working_capital_needed_inr:money(cost),zero_hour_guard_triggered:false};
  financePreviews.set(key,{body:JSON.stringify(b),result});return result;
 }
 const previews=new Map<string,S["ActionPreviewRequest"]>();
 const receipts=new Map<string,S["ActionCommitResponse"]>();
 const manualCredit=new Map<string,{id:string,label:string,original:number,settled:number,created:string}>();
 const creditRequests=new Map<string,{fingerprint:string,id:string}>();
 function creditRow(id:string):S["UdhaarEntryItem"]{
  if(id===ledger.order_id&&ledger.handover_completed){
   // A ledger return lowers credit principal; payment/reversal changes collections.
   const initial=events.find(e=>e.event_type==="handover_settlement")?.projection.outstanding_credit_paise??0;
   const original=initial-ledger.net_returns_paise;
   return {txn_id:id,customer_label:"Fictional family (order ledger)",created_at:events.find(e=>e.event_type==="handover_settlement")?.created_at??now(),original_amount_inr:money(original),settled_amount_inr:money(original-ledger.outstanding_credit_paise),outstanding_inr:money(ledger.outstanding_credit_paise),over_settled_discrepancy_inr:"0.00",needs_review:false,whatsapp_reminder_text:""};
  }
  const r=manualCredit.get(id);if(!r)throw held();
  return {txn_id:r.id,customer_label:r.label,created_at:r.created,original_amount_inr:money(r.original),settled_amount_inr:money(r.settled),outstanding_inr:money(r.original-r.settled),over_settled_discrepancy_inr:"0.00",needs_review:false,whatsapp_reminder_text:""};
 }
 function creditSummary():S["UdhaarSummaryResponse"]{
   const entries=[...manualCredit.keys()].map(creditRow);
   if(ledger.handover_completed&&events.some(e=>e.event_type==="handover_settlement"&&e.projection.outstanding_credit_paise>ledger.net_returns_paise))entries.unshift(creditRow(ledger.order_id));
   const total=entries.reduce((sum,e)=>sum+paise(e.outstanding_inr),0);if(!Number.isSafeInteger(total))throw held();
   // These exact rows are derived locally. Do not fabricate owner transport
   // headers or claim live provenance.
   return checkedCreditPayload({entries,open_accounts_count:entries.filter(e=>paise(e.outstanding_inr)>0).length,total_owed_to_me_inr:money(total)});
 }
 function currentOrders(){
  return orders.map(o=>o.id!==ledger.order_id?o:{...o,status:ledger.handover_completed?"fulfilled" as const:o.status,advance_paid_inr:money(ledger.advance_liability_paise),amount_paid_inr:money(ledger.physical_cash_received_paise+ledger.digital_received_paise),udhaar_due_inr:money(ledger.outstanding_credit_paise),record_version:1+ledger.event_count});
 }
 function validCreditLabel(value:string){return typeof value==="string"&&!!value.trim()&&value.length<=160&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(value)}
 function recordCredit(b:S["UdhaarRecordRequest"]){
   if(b.order_id||!validCreditLabel(b.customer_label))throw held();const prior=creditRequests.get(b.operation_id),fingerprint=JSON.stringify(b);if(prior){if(prior.fingerprint!==fingerprint)throw held();return creditRow(prior.id)}
   const amount=paise(b.amount_inr);if(amount<=0||amount>999999999999)throw held();const id=uuid();manualCredit.set(id,{id,label:b.customer_label,original:amount,settled:0,created:now()});creditRequests.set(b.operation_id,{fingerprint,id});return creditRow(id);
 }
 function settleCredit(id:string,b:S["UdhaarSettleRequest"]){
   const fingerprint=id+JSON.stringify(b),prior=creditRequests.get(b.operation_id);if(prior){if(prior.fingerprint!==fingerprint)throw held();return creditRow(id)}
   const n=paise(b.amount_inr);if(n<=0||n>paise(creditRow(id).outstanding_inr))throw held();
   if(id===ledger.order_id){
    throw new ApiError("Use the order ledger and choose cash or digital for this fictional collection.",422,"FICTIONAL_LEDGER_CHANNEL_REQUIRED");
   }else{const r=manualCredit.get(id)!;r.settled+=n}
   creditRequests.set(b.operation_id,{fingerprint,id});return creditRow(id);
 }
 const getCase=(id:string)=>{syncTransfers();const x=cases.find(c=>c.venture_id===id);if(!x)throw held();return x};
 function retireTransferredNote(id:string){
   const t=demoTransfers().find(x=>x.id===id);
   if(t)getCase(id).authored_text=retiredTransferText(t);
 }
 function projection(id:string){if(id!==ledger.order_id)throw held();return clone(ledger)}
 function recordLedger(id:string,b:OrderLedgerEventRequest):OrderLedgerEventReceipt {
  projection(id);
  const previous=events.find(e=>e.operation_id===b.operation_id);
  if(previous){if(previous.payload_digest!==JSON.stringify(b))throw held();return {...clone(previous),deduplicated:true}}
  const n=b.amount_paise;if(!Number.isSafeInteger(n)||n<=0)throw held();
  const p={...ledger};const cash=b.payment_channel==="cash",digit=b.payment_channel==="digital";
  const add=(value:number)=>{if(cash)p.physical_cash_received_paise+=value;else if(digit)p.digital_received_paise+=value;else throw held()};
  const linked=events.find(e=>e.event_id===b.linked_event_id);
  if(b.event_type==="advance"&&!p.handover_completed&&p.advance_liability_paise+n<=p.order_total_paise){p.advance_liability_paise+=n;add(n)}
  else if(b.event_type==="handover_settlement"&&!p.handover_completed){
   const a=b.allocation??{},adv=a.advance_applied_paise,c=a.cash_paise,d=a.digital_paise,k=a.credit_paise;
   if(![adv,c,d,k].every(v=>Number.isSafeInteger(v)&&v>=0)||adv!==p.advance_liability_paise||adv+c+d+k!==n||n!==p.order_total_paise)throw held();
   p.advance_liability_paise=0;p.recognized_sales_paise=n;p.physical_cash_received_paise+=c;p.digital_received_paise+=d;p.outstanding_credit_paise=k;p.handover_completed=true;
  } else if(b.event_type==="credit_return"&&p.handover_completed&&n<=p.outstanding_credit_paise){
   p.recognized_sales_paise-=n;p.outstanding_credit_paise-=n;p.net_returns_paise+=n;
  } else if(b.event_type==="credit_collection"&&p.handover_completed&&n<=p.outstanding_credit_paise){p.outstanding_credit_paise-=n;add(n)}
  else if(b.event_type==="collection_reversal"&&linked&&["credit_collection","collection_replacement"].includes(linked.event_type)&&n===linked.amount_paise&&linked.payment_channel===b.payment_channel&&!events.some(e=>e.event_type==="collection_reversal"&&e.linked_event_id===linked.event_id)){p.outstanding_credit_paise+=n;add(-n)}
  else if(b.event_type==="collection_replacement"&&linked?.event_type==="collection_reversal"&&n<=p.outstanding_credit_paise&&!events.some(e=>e.event_type==="collection_replacement"&&e.linked_event_id===linked.event_id)){p.outstanding_credit_paise-=n;add(n)}
  else throw held();
  p.conservation_balanced=p.physical_cash_received_paise+p.digital_received_paise+p.outstanding_credit_paise===p.recognized_sales_paise+p.advance_liability_paise;
  if(!p.conservation_balanced||Math.min(p.physical_cash_received_paise,p.digital_received_paise,p.outstanding_credit_paise)<0)throw held();
  p.event_count++;ledger=p;
  const receipt:OrderLedgerEventReceipt={event_id:uuid(),order_id:id,operation_id:b.operation_id,event_type:b.event_type,amount_paise:n,payment_channel:b.payment_channel,linked_event_id:b.linked_event_id??null,payload_digest:JSON.stringify(b),deduplicated:false,created_at:now(),projection:clone(p)};
  events.push(receipt);if(typeof window!=="undefined")window.dispatchEvent(new Event("sahayak:fictional-ledger-changed"));return clone(receipt);
 }
 function receiptFor(id:string,b:S["VentureDecisionReceiptRequest"]):S["DecisionReceiptBuildResponse"] {
  const c=getCase(id),q=quotes.filter(x=>x.venture_id===id).map(effectiveQuote);
  const active=q.filter(x=>x.effective_status==="active"&&(!x.expires_on||x.expires_on>=day()));
  const l=b.language_code,w=demoWords(l),d=transferred.get(id);
  const scenarioResult=b.scenario?scenario(b.scenario):null;
  const retired=q.some(x=>!active.includes(x))||c.status!=="active"||!!d&&(q.length>0||c.case_revision!==1);
  const evaluated=evaluateDemoReceipt(d,scenarioResult,l,retired);
  // An entered written quote is an assumption scoped to this case; it is not
  // verified local market evidence and cannot clear a spending decision.
  const quoteLines:S["DecisionCalculationLine"][]=active.map(x=>({label:x.label,amount_paise:x.amount_paise,display_value:"₹"+money(x.amount_paise),engine_source:"blueprint_cash"}));
  const facts:S["DecisionFactItem"][]=Object.entries(c.confirmed_facts??{}).filter(([k,v])=>["founder_skill","buyer_observation"].includes(k)&&typeof v==="string").map(([k,v])=>({key:k,label:k==="founder_skill"?({en:"Stated skill",te:"చెప్పిన నైపుణ్యం",hi:"बताया कौशल"})[l]:({en:"Stated buyer observation",te:"కొనుగోలుదారుపై చెప్పిన విషయం",hi:"ग्राहक के बारे में बताई बात"})[l],value:String(v),source:"founder_stated"}));
  return {saved:false,dependency_pin:{case_revision:c.case_revision,active_quote_ids:active.map(x=>x.quote_code),withdrawn_or_expired_quote_ids:q.filter(x=>!active.includes(x)).map(x=>x.quote_code),evaluated_rule_codes:[],as_of:day()},quote_line_keys:{},
   receipt:{schema_version:"decision_receipt.v1",...evaluated,confirmed_facts:facts,assumptions_labeled_as_examples:[w.basis],calculations:[...(evaluated.calculations??[]),...quoteLines],evidence_citations:[],approval_required:true,language_code:l},scenario_result:scenarioResult};

 }
 function scenario(b:S["ScenarioEstimateRequest"]):S["ScenarioEstimateResponse"] {
  // No market or policy inference. The preview only calculates entered same-unit
  // MOQ and ordered cash dates, never treats future cash as available now.
  const result:S["ScenarioEstimateResponse"]={saved:false,missing_facts:[]};
  if(b.moq_purchase){const m=b.moq_purchase,req=decimalSix(m.required_quantity),coverage=decimalSix(m.coverage_per_pack),price=m.price_per_pack_paise,min=m.moq_packs??1,inc=m.pack_increment??1;
   if(m.required_unit!==m.pack_unit||req<=0n||coverage<=0n||![price,min,inc].every(Number.isSafeInteger)||price<0||min<1||inc<1){result.missing_facts!.push("Same-unit pack quantities required")}
   else{const needed=Number((req+coverage-1n)/coverage),packs=Math.ceil(Math.max(needed,min)/inc)*inc,cost=packs*price,cash=m.available_cash_paise??null;if(!Number.isSafeInteger(needed)||!Number.isSafeInteger(packs)||!Number.isSafeInteger(cost))throw held();
    result.moq_purchase={available_cash_paise:cash,cash_gap_paise:cash===null?null:Math.max(0,cost-cash),excess_packs:packs-needed,moq_binding:min>needed,pack_unit:m.pack_unit,packs_needed_before_moq:needed,packs_to_order:packs,price_per_pack_paise:price,required_quantity_in_pack_unit:decimalText(req),total_cost_paise:cost,total_delivered_quantity:decimalText(BigInt(packs)*coverage),within_budget:cash===null?null:cash>=cost}}
  }
  if(b.dated_cash){const d=b.dated_cash;if(!Number.isSafeInteger(d.opening_cash_paise)||d.opening_cash_paise<0||!(d.events??[]).every(e=>Number.isSafeInteger(e.amount_paise)&&e.amount_paise>=0&&Number.isSafeInteger(e.day_index)&&e.day_index>=0))throw held();let balance=d.opening_cash_paise,lowest=balance,lowDay:number|null=null,firstDay:number|null=null,firstLabel:string|null=null,firstShort=0;
   const steps=[...(d.events??[])].sort((a,b)=>a.day_index-b.day_index||((d.outflows_before_inflows!==false)?Number(a.kind==="inflow")-Number(b.kind==="inflow"):0)||(a.sequence??0)-(b.sequence??0)).map(e=>{balance+=e.kind==="inflow"?e.amount_paise:-e.amount_paise;if(!Number.isSafeInteger(balance))throw held();if(balance<lowest){lowest=balance;lowDay=e.day_index}if(balance<0&&firstDay===null){firstDay=e.day_index;firstLabel=e.label;firstShort=-balance}return {...e,delta_paise:e.kind==="inflow"?e.amount_paise:-e.amount_paise,balance_after_paise:balance,is_shortfall:balance<0}});
   result.dated_cash={ending_balance_paise:balance,first_shortfall_day:firstDay,first_shortfall_event_label:firstLabel,first_shortfall_paise:firstShort,has_shortfall:firstDay!==null,lowest_balance_day:lowDay,lowest_balance_paise:lowest,minimum_extra_cash_needed_paise:Math.max(0,-lowest),opening_cash_paise:d.opening_cash_paise,peak_shortfall_paise:Math.max(0,-lowest),steps};
  }
  if(b.cash_ceiling||b.bill_preview||b.sales_summary)result.missing_facts!.push("Additional scenario unavailable in fictional example");
  return result;
 }
 function turn(b:CoFounderTurnRequest):CoFounderFinalTurnPayload {
  syncTransfers();
  const short=b.language_code?.slice(0,2),l:CanvasLocale=short==="te"||short==="hi"?short:"en",w=demoWords(l);
  const values=parseDemoRequest(b.message);
  const d=values?reviewDemoNumbers(values,l):null;
  const current=demoLatestTransfer();
  const asksCurrent=/^(?:my (?:reviewed )?plan|my case|నా ప్రణాళిక|నా నిర్ణయం|मेरी योजना|मेरा मामला)$/iu.test(b.message.trim());
  const currentCase=current?cases.find(x=>x.venture_id===current.id):undefined;
  const stillCurrent=current&&currentCase?.status==="active"&&currentCase.case_revision===1&&!quotes.some(q=>q.venture_id===current.id);
  const reopen=({en:" Exit and clear demo, then choose Adult → Start a guided business decision.",te:" నమూనాను ముగించి తొలగించండి. తరువాత పెద్దల మార్గదర్శక అభ్యాసం ఎంచుకోండి.",hi:" नमूना बंद करके साफ़ करें। फिर वयस्क मार्गदर्शित निर्णय चुनें।"})[l];
  const reply=d?demoDecisionText(d,l):asksCurrent&&stillCurrent?transferDecisionText(current,l):w.question+" "+w.basis+reopen;
  // Closed parser, explicit assumptions and real reducer calculation. This is
  // not a claim to understand arbitrary free-form input or a provider call.
  return {turn:{turn_id:uuid(),assistant_reply:reply,spoken_reply:"",transcript:"",language_code:b.language_code,provider:"mock",intent:"clarify",workflow_stage:"S1_IDEA_SETUP",completed_stages:[],resolved_area_type:"rural_aspirational",next_suggestions:[]},proposals:[],research_resources:[]};

 }
 const empty=()=>[], no=()=>{throw held()};
 // No default transport or arbitrary API path. Unsupported live services fail.
 const ports:Record<string,(...args:any[])=>unknown>={
  getReviewedProfileBasis:()=>({business_category:"retail_vending",economic_archetype:"buy_resell",unit_label:"pack",profile_basis:profileBasis}),
  getBusinessProfile:()=>({business_category:"retail_vending",daily_hours:"4",economic_archetype:"buy_resell",entry_mode:"already_running",skills:[],equipment:[],offering_name:"Fictional daily essentials",requires_fssai:false,offer_card_type:"catalogue",status:"confirmed",unit_label:"pack",version:1}),
  previewWhatIf:estimate,runWhatIf:(b:WhatIfRequest,_t:string,_s:unknown,k:string)=>{const x=financePreviews.get(k);if(!x||x.body!==JSON.stringify(b))throw held();financePreviews.delete(k);const id=uuid();financeHistory.unshift({id,scenario_name:b.scenario_name,scenario_type:b.scenario_type,business_category:x.result.business_category,economic_archetype:x.result.economic_archetype,entry_mode:"already_running",unit_label:x.result.unit_label,engine_version:"fictional",outputs_json:{...x.result},created_at:now()});return {...x.result,scenario_id:id}},
  listConsents:()=>({consents:[]}),getCapitalFirewall:()=>firewall,listOrders:currentOrders,listInventory:()=>savedInventory,
  getDailyActions:empty,listCompetitors:empty,listPilotExperiments:empty,listFinancialScenarios:()=>financeHistory,listDocuments:empty,listDocumentStatuses:empty,listPolicyRules:empty,listSupportResources:empty,listReferrals:empty,
  getUdhaarSummary:creditSummary,recordUdhaar:recordCredit,settleUdhaar:settleCredit,
  getOrderLedgerProjection:projection,recordOrderLedgerEvent:recordLedger,
  reconcileOrderLedger:(id:string,op:string)=>{projection(id);const hit=events.find(e=>e.operation_id===op);return {operation_id:op,reconciliation_status:hit?"committed":"status_unknown",receipt:hit??null}},
  createOrder:(b:S["OrderCreateRequest"])=>{const id=uuid();const out={...b,id,record_version:1,status:"confirmed",total_amount_inr:String(b.total_amount_inr),advance_paid_inr:String(b.advance_paid_inr??0),amount_paid_inr:"0.00",udhaar_due_inr:"0.00"} as S["OrderResponse"];orders.push(out);return out},
  upsertInventory:(b:S["InventoryUpsertRequest"])=>{const prior=savedInventory.find(x=>x.ingredient_name===b.ingredient_name);const out={...b,id:prior?.id??uuid(),stock_on_hand:String(b.stock_on_hand),per_meal_qty:String(b.per_meal_qty),unit_cost_inr:String(b.unit_cost_inr),record_version:(prior?.record_version??0)+1} as S["InventoryStockResponse"];savedInventory=[out,...savedInventory.filter(x=>x.id!==out.id)];return out},
  listVentureCases:()=>{syncTransfers();return {cases}},getVentureCase:getCase,
  createVentureCase:(b:VentureCaseCreateRequest)=>{const id=uuid();const c:VentureCaseResponse={...b,id,venture_id:id,status:"active",case_revision:1,created_at:now(),updated_at:now(),withdrawn_dependencies:[]};cases.unshift(c);return c},
  listVentureQuotes:(id:string)=>{getCase(id);return {quotes:quotes.filter(q=>q.venture_id===id).map(effectiveQuote)}},
  createVentureQuote:(id:string,b:VentureQuoteCreateRequest)=>{getCase(id);if(!Number.isSafeInteger(b.amount_paise)||b.amount_paise<0)throw held();const q:VentureQuoteResponse={...b,id:uuid(),venture_id:id,status:"active",effective_status:b.expires_on&&b.expires_on<day()?"expired":"active",issued_on:b.issued_on??day(),created_at:now()};quotes.unshift(q);retireTransferredNote(id);return effectiveQuote(q)},
  withdrawVentureQuote:(id:string,qid:string)=>{getCase(id);const q=quotes.find(x=>x.venture_id===id&&x.id===qid);if(!q)throw held();q.status="withdrawn";q.effective_status="withdrawn";retireTransferredNote(id);return q},
  revokeVentureCaseScope:(id:string,b:S["VentureCaseRevokeScopeRequest"])=>{const c=getCase(id);if(b.expected_case_revision!==c.case_revision)throw held();c.case_revision++;c.sell_place=null;c.status="revoked";c.updated_at=now();retireTransferredNote(id);return c},
  buildVentureDecisionReceipt:receiptFor,estimateScenario:scenario,coFounderStream:turn,coFounderTurn:(b:CoFounderTurnRequest)=>turn(b).turn,
  previewCapitalFirewall:(b:S["CapitalFirewallRequest"])=>{const total=paise(b.total_savings_inr),reserve=paise(b.household_reserve_inr);if(reserve>total)throw held();return {total_savings_inr:money(total),household_reserve_inr:money(reserve),business_limit_inr:money(total-reserve),reserve_protected:true,pool:b.pool}},
  previewAction:(b:S["ActionPreviewRequest"])=>{const amount=paise(b.amount_inr);if(amount<=0)throw held();const hash=uuid();previews.set(hash,clone(b));return {...b,amount_inr:money(amount),blocks_recording:false,capital_reserve_warning:false,expires_at:new Date(Date.now()+300000).toISOString(),over_limit_by_inr:"0.00",practice_mode:false,preview_hash:hash,readback_en:"Fictional entry only",readback_te:"నమూనా నమోదు మాత్రమే",readback_hi:"केवल नमूना प्रविष्टि"}},
  commitAction:(b:S["ActionCommitRequest"])=>{const prior=receipts.get(b.operation_id);if(prior){if(commitInputs.get(b.operation_id)!==JSON.stringify(b))throw held();return {...prior,deduplicated:true}};const reviewed=previews.get(b.preview_hash);if(!reviewed||reviewed.action_id!==b.action_id||reviewed.action_type!==b.action_type||paise(reviewed.amount_inr)!==paise(b.amount_inr))throw held();const creditLabel=b.counterparty_label?.trim()||"Fictional credit entry",creditAmount=paise(b.amount_inr);if(b.action_type==="udhaar_sale"&&(!validCreditLabel(creditLabel)||creditAmount>999999999999))throw held();previews.delete(b.preview_hash);const r:S["ActionCommitResponse"]={committed:true,amount_inr:money(paise(b.amount_inr)),operation_id:b.operation_id,transaction_id:uuid(),practice_mode:false,deduplicated:false,capital_reserve_warning:false,over_limit_by_inr:"0.00",blocks_recording:false,receipt_en:"Simulated record. Nothing saved to a real account.",receipt_te:"నమూనా రికార్డు. నిజమైన ఖాతాలో నమోదు కాలేదు.",receipt_hi:"नमूना रिकॉर्ड। असली खाते में दर्ज नहीं हुआ।"};if(b.action_type==="udhaar_sale"&&r.transaction_id){const id=r.transaction_id;manualCredit.set(id,{id,label:creditLabel,original:creditAmount,settled:0,created:now()})}
   commitInputs.set(b.operation_id,JSON.stringify(b));receipts.set(b.operation_id,r);return r},
  reverseAction:(b:S["ActionReverseRequest"])=>{const prior=reversalReceipts.get(b.original_txn_id);if(prior)throw held();const hit=[...receipts.values()].find(x=>x.transaction_id===b.original_txn_id);if(!hit)throw held();const credit=manualCredit.get(b.original_txn_id);if(credit&&credit.settled>0)throw held();if(credit)manualCredit.delete(credit.id);const out:S["ActionReverseResponse"]={amount_inr:hit.amount_inr,receipt_en:"Fictional entry reversed",receipt_te:"నమూనా నమోదు రద్దయింది",receipt_hi:"नमूना प्रविष्टि वापस ली गई",reversal_txn_id:uuid(),reverses_txn_id:b.original_txn_id};reversalReceipts.set(b.original_txn_id,out);return out},
  rejectAction:()=>({rejected:true}),getOperationStatus:(id:string)=>{const x=receipts.get(id);if(!x)throw held();return {operation_id:id,status:"committed",transaction_id:x.transaction_id}},
 };
 return new Proxy(Object.create(null),{get(_target,key){if(typeof key!=="string")return undefined;return async (...args:any[])=>{if(args.some(v=>v instanceof AbortSignal&&v.aborted))throw new DOMException("Aborted","AbortError");const handler=Object.prototype.hasOwnProperty.call(ports,key)?ports[key]:no;return clone(await handler(...args))}}}) as T;
}
