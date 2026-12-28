// Full App browser replay of the canonical planner contract. ALL HTTP responses
// below are invented in-memory fixtures; no backend, provider, DB or real account.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright"),{expect}=require("@playwright/test");
const cwd=process.cwd();assert(fs.existsSync(path.join(cwd,"src/App.tsx")));
const allSizes=process.argv.includes("--all-sizes");
const entryProbe=process.argv.includes("--entry-context");
const output=allSizes?path.join(cwd,"node_modules",".planner-proof",entryProbe?"context-sizes":"journey-sizes"):entryProbe?path.join(cwd,"node_modules",".planner-proof","planner-entry-context"):path.join(cwd,"test-results","planner-mobile-replay"),dist=path.join(output,"dist");
fs.mkdirSync(output,{recursive:true});
const owner="a1000000-0000-4000-8000-000000000001",venture="a1000000-0000-4000-8000-000000000021",csrf="offline-display-replay",day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),date=day+"T00:00:00Z";
const keys=["target_customers","market_validation","premises","equipment","sourcing","startup_and_working_capital","pricing","financing","rules_to_verify","selling_strategy","staged_launch","next_practical_action"];
const copy={
 en:{start:"I want to open a small shop in my village.",answer:"I have a spare room at home. My budget is not decided.",room:"Spare room at home",q:"What space do you have for the shop?",first:"Let's see what can work without assuming any buyers.",compare:"Two ways to establish your shop.",opts:["Home-stocked essentials shop","Pre-order pickup shop"],reasons:["Keep a small stock in the room; stock ties up money.","Collect orders first, then source the goods; requires reliable pickup."],unknown:"Demand, prices, budget and permission are still unknown.",task:"Ask nearby buyers what goods they need",why:"Check needs before buying stock.",taskReply:"Start with a check, not a purchase.",editReply:"Your detail is recorded. Recheck the plan before spending.",recheck:"Check the plan again",hold:"Room suitability and permission still need a check.",saveLabel:"Test village shop",phase:["Who will buy","Check demand","Space","Equipment","Supplies","Starting money","Prices","Finance","Rules to verify","How to sell","Small launch","Next practical action"]},
 te:{start:"మా ఊరిలో చిన్న కిరాణా దుకాణం పెట్టాలనుకుంటున్నాను.",answer:"ఇంట్లో ఖాళీ గది ఉంది. ఎంత డబ్బు పెట్టాలో ఇంకా అనుకోలేదు.",room:"ఇంట్లో ఖాళీ గది",q:"దుకాణం పెట్టడానికి మీ దగ్గర ఏ చోటు ఉంది?",first:"కొనేవారు ఉన్నారని ఊహించకుండా మనకు ఏది సరిపోతుందో చూద్దాం.",compare:"దుకాణం పెట్టడానికి రెండు మార్గాలు ఉన్నాయి.",opts:["ఇంట్లో సరుకు ఉంచి అమ్మడం","ముందు ఆర్డర్ తీసుకుని సరుకు ఇవ్వడం"],reasons:["కొంత సరుకు గదిలో ఉంచవచ్చు. డబ్బు సరుకులో చిక్కుకోవచ్చు.","ముందే ఆర్డర్లు తీసుకుని సరుకు తెప్పించవచ్చు. సమయానికి ఇవ్వాలి."],unknown:"కొనేవారు, ధరలు, డబ్బు, అనుమతులు ఇంకా తెలియవు.",task:"చుట్టుపక్కల వాళ్లకు ఏ సరుకు కావాలో అడగండి",why:"సరుకు కొనేముందు వాళ్ల అవసరాలు తెలుసుకోండి.",taskReply:"ముందు తెలుసుకుందాం. ఇప్పుడే సరుకు కొనవద్దు.",editReply:"మీరు ఒప్పుకున్న వివరాన్ని నమోదు చేశాం. డబ్బు పెట్టేముందు ప్లాన్ మళ్లీ చూడాలి.",recheck:"ప్లాన్ మళ్లీ చూడండి",hold:"గది సరిపోతుందా, అనుమతి కావాలా ఇంకా చూడాలి.",saveLabel:"Test మా ఊరి దుకాణం",phase:["ఎవరు కొంటారు","గిరాకీ చూడండి","చోటు","సామాను","సరుకు తెచ్చుకోవడం","మొదటి డబ్బు","ధరలు","రుణం అవసరమా","నియమాలు","ఎలా అమ్మాలి","చిన్నగా మొదలు","ముందు చేయాల్సిన పని"]},
 hi:{start:"मैं अपने गाँव में छोटी किराने की दुकान खोलना चाहता हूँ।",answer:"घर में एक खाली कमरा है। बजट अभी तय नहीं है।",room:"घर में खाली कमरा",q:"दुकान के लिए आपके पास कौन-सी जगह है?",first:"खरीदार होने का अंदाज़ा लगाए बिना देखते हैं कि क्या ठीक रहेगा।",compare:"दुकान शुरू करने के दो तरीके।",opts:["घर से ज़रूरी सामान की दुकान","पहले ऑर्डर, फिर सामान दें"],reasons:["कमरे में थोड़ा स्टॉक रखें। पैसा सामान में फँस सकता है।","पहले ऑर्डर लें, फिर सामान मँगाएँ। समय पर देना होगा।"],unknown:"माँग, भाव, बजट और अनुमति अभी पता नहीं हैं।",task:"पास के खरीदारों से पूछें कि क्या सामान चाहिए",why:"स्टॉक खरीदने से पहले ज़रूरत जानें।",taskReply:"पहले जाँचें, अभी सामान न खरीदें।",editReply:"आपकी मंज़ूर की हुई जानकारी दर्ज हुई। खर्च से पहले प्लान फिर जाँचें।",recheck:"प्लान फिर जाँचें",hold:"कमरा सही है या अनुमति चाहिए, अभी जाँचना है।",saveLabel:"Test गाँव की दुकान",phase:["कौन खरीदेगा","माँग जाँचें","जगह","सामान","सप्लाई","शुरुआती पैसा","भाव","पैसे का इंतज़ाम","नियम जाँचें","कैसे बेचें","छोटी शुरुआत","अगला काम"]}
};
// Context-focused replay uses the same server DTOs and explicit metadata edit.
// No model output or founder wording alone can promote suggested_entry_mode.
const operatingCopy={
 en:{start:"I already sell groceries from home and want to run the shop better.",answer:"I sell to nearby households from a spare room. Costs and demand are not checked.",q:"How do you currently serve customers?",first:"Let's review your current shop.",unknown:"Demand, current margin and supply terms are not verified.",compare:"Compare ways to run the shop.",opts:["Keep a small regular stock","Take orders before buying stock"],reasons:["Can serve walk-in buyers; cash remains tied up.","May reduce stock held; check pickup reliability."],task:"Check what current customers need",why:"Check costs and demand before changing stock.",taskReply:"Check before changing the way you sell.",phase:["Current customers","Check demand","Space","Equipment","Supplies","Working money","Prices","Finance","Rules to verify","How to sell","Trial changes","Next practical action"]},
 te:{start:"నేను ఇంటి దగ్గర కిరాణా దుకాణం నడుపుతున్నాను. దాన్ని ఇంకా బాగా నడపాలి.",answer:"ఇంటి గదిలో సరుకు పెట్టి చుట్టుపక్కల ఇళ్లకు అమ్ముతాను. ఖర్చులు, డిమాండ్ ఇంకా చూడలేదు.",q:"ఇప్పుడు కొనేవారికి ఎలా సరుకు అమ్ముతున్నారు?",first:"ఇప్పటి దుకాణం గురించి తెలుసుకుందాం.",unknown:"ఎంత అమ్ముడవుతుంది, ఎంత మిగులుతుంది, సరుకు ధరలు ఇంకా చూడలేదు.",compare:"దుకాణం నడిపే మార్గాలు పోల్చండి.",opts:["కొద్దిగా సరుకు ఎప్పుడూ ఉంచుకోండి","ఆర్డర్ తీసుకున్నాక సరుకు కొనండి"],reasons:["నేరుగా కొనేవారికి ఇవ్వవచ్చు; సరుకులో డబ్బు ఉంటుంది.","సరుకు తక్కువగా ఉంచవచ్చు; తీసుకునే సమయం చూసుకోండి."],task:"ఇప్పుడు కొనేవారికి ఏం కావాలో అడగండి",why:"సరుకు మార్చేముందు ఖర్చులు, డిమాండ్ చూసుకోండి.",taskReply:"అమ్మే పద్ధతి మార్చేముందు చూసుకోండి.",phase:["ఇప్పుడు కొనేవారు","డిమాండ్ తెలుసుకోండి","చోటు","పరికరాలు","సరుకు","వ్యాపార డబ్బు","ధరలు","డబ్బు సమకూర్చడం","నియమాలు","అమ్మే పద్ధతి","చిన్న మార్పులు","తర్వాతి పని"]},
 hi:{start:"मैं घर से किराने का छोटा कारोबार चलाता हूँ। इसे बेहतर चलाना चाहता हूँ।",answer:"घर के एक कमरे से पास के परिवारों को सामान बेचता हूँ। खर्च और माँग अभी नहीं जाँची।",q:"अभी ग्राहकों को सामान कैसे बेचते हैं?",first:"आइए मौजूदा दुकान को समझें।",unknown:"माँग, बचत और सप्लायर की शर्तें अभी जाँची नहीं हैं।",compare:"दुकान चलाने के तरीकों की तुलना करें।",opts:["थोड़ा सामान हमेशा रखें","ऑर्डर लेकर सामान खरीदें"],reasons:["आने वाले ग्राहकों को सामान दे सकते हैं; पैसा स्टॉक में रहेगा।","कम स्टॉक रख सकते हैं; सामान लेने का समय जाँचें।"],task:"मौजूदा ग्राहकों की ज़रूरत पूछें",why:"स्टॉक बदलने से पहले खर्च और माँग जाँचें।",taskReply:"बेचने का तरीका बदलने से पहले जाँचें।",phase:["मौजूदा ग्राहक","माँग जाँचें","जगह","उपकरण","सामान","कारोबार का पैसा","दाम","पैसे का प्रबंध","ज़रूरी नियम","बेचने का तरीका","छोटे बदलाव","अगला काम"]}
};
const expectedContext={
 en:{neutral:"Your business, step by step",new:"Start your business",existing:"Improve your business",newMap:"Your setup map",existingMap:"Review your business",neutralMap:"Your business plan",newAction:"Review this step",existingAction:"Review this check"},
 te:{neutral:"మీ వ్యాపారం",new:"కొత్త వ్యాపార ప్లాన్",existing:"వ్యాపారం మెరుగుపరుద్దాం",newMap:"ఈ వ్యాపారం మొదలుపెట్టే దారి",existingMap:"మీ వ్యాపార లెక్కలు చూసుకోండి",neutralMap:"మీ వ్యాపార ప్రణాళిక",newAction:"ఈ పనిని చూడండి",existingAction:"ఈ పనిని పరిశీలించండి"},
 hi:{neutral:"आपका कारोबार, एक-एक कदम",new:"कारोबार शुरू करने की योजना",existing:"अपना कारोबार बेहतर चलाएँ",newMap:"कारोबार शुरू करने का रास्ता",existingMap:"अपने कारोबार की समीक्षा",neutralMap:"आपके कारोबार की योजना",newAction:"इस कदम को जाँचें",existingAction:"इस जाँच को देखें"}
};
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".woff":"font/woff",".woff2":"font/woff2",".json":"application/json",".png":"image/png",".webmanifest":"application/manifest+json"};
let origin;const staticFailures=[];
const server=http.createServer((req,res)=>{try{const u=new URL(req.url,origin),file=path.resolve(dist,"."+decodeURIComponent(u.pathname==="/"?"/index.html":u.pathname));if(req.method!=="GET"||!file.startsWith(dist+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){staticFailures.push(req.method+" "+u.pathname);res.writeHead(403).end();return}res.writeHead(200,{"content-type":types[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});fs.createReadStream(file).pipe(res)}catch{res.writeHead(403).end()}});
function createReplay(locale,entryContext){
 const w=entryContext==="existing"?{...copy[locale],...operatingCopy[locale]}:copy[locale],afterEdit={en:"Only after checking permission",te:"అనుమతి ఉందో చూసిన తర్వాత మాత్రమే",hi:"अनुमति जाँचने के बाद ही"}[locale],caseId="offline-case-"+locale,ref=i=>({case_id:caseId,snapshot_id:"snap-"+i,revision:i,as_of:day});
 const ids=["home-stock","preorder"],telemetry=[],statements=[],drafts=[];let detail=null,revision=0,saved=null,turnCalls=0,editCalls=0,saveCalls=0,cashCalls=0,logged=false,attachedSchedule=null,cashSummary=null,entryMode=entryContext?"discover_skill":"challenge_idea",suggestedEntry=entryContext==="existing"?"existing_operator":entryContext==="new"?"challenge_idea":null;
 const base=(i,stage,reply,interaction,unknowns=[w.unknown])=>({version:"founder-planner-ui-v1",turn_id:"turn-"+i,case_ref:ref(i),locale,stage,reply,evidence:i===2?[{id:"founder-note",status:"founder_reported",label:w.answer,source_ref:null,checked_on:null}]:[],unknowns,interaction});
 const task=(i,blocked=false)=>base(i,"establish",blocked?w.editReply:w.taskReply,{kind:"task",task:{id:blocked?"recheck-"+i:"task-"+i,title:blocked?w.recheck:w.task,reason:blocked?w.hold:w.why,status:blocked?"blocked":"ready_to_review",evidence_refs:[],unknowns:[blocked?w.hold:w.unknown]}});
 const roadmap=(i,stale=false)=>({chosen_hypothesis_id:ids[0],chosen_model_title:w.opts[0],generated_at_revision:i,stale,phases:keys.map((k,j)=>({phase_key:k,title:w.phase[j],guidance:j===11?w.why:w.unknown,status:stale&&[2,3,5,8,11].includes(j)?"stale":j===11?"ready_to_review":"blocked",unknowns:[w.unknown]}))});
 const install=(t,road=null,model=true)=>{if(model)telemetry.push({turn_id:t.turn_id,execution_mode:"mock_injected",finish_reason:"STOP",validation_passed:true,attempts:1,input_tokens:0,output_tokens:0,latency_ms:1});detail={case_ref:t.case_ref,locale,stage:t.stage,status:"active",confirmed_dated_cash_schedule:attachedSchedule,checked_calculations:cashSummary?[cashSummary]:[],business_category:"custom",entry_mode:entryMode,suggested_category:"retail_vending",suggested_entry_mode:suggestedEntry,founder_statements:structuredClone(statements),proposed_fact_extractions:structuredClone(drafts),model_hypotheses:road?[{id:ids[0],title:w.opts[0],status:"selected"}]:[],establishment_roadmap:road,latest_turn:t,persisted_venture_id:saved?.venture_id??null,telemetry:structuredClone(telemetry)};return t;};
 const fact=(field,value,prov,id,rev)=>({fact_id:id,field,value,status:"current",provenance:prov,is_unknown:false,reported_at_revision:rev,paise_value:null});
 const propose=(id,field,value,rev,action="set")=>({draft_id:id,field,value,action,is_unknown:action==="mark_unknown",paise_value:null,dated_cash_opening_paise:null,dated_cash_events:[],status:"unconfirmed_model_suggestion",proposed_at_revision:rev,source_turn_id:"turn-"+rev});
 const checkScope=(body)=>{assert.equal(body.version,"founder-planner-ui-v1");assert.equal(body.locale,locale);assert.deepEqual(body.case_ref,revision?ref(revision):null)};
 const header={"content-type":"application/json","cache-control":"private, no-store"};
 const reply=(body,status=200)=>({status,headers:header,body:JSON.stringify(body)});
 return {get state(){return {turnCalls,editCalls,saveCalls,cashCalls,saved}},handle(method,url,body,headers){
  const p=url.pathname;
  if(p==="/v1/config/bootstrap"&&method==="GET")return reply({app_env:"test",active_models:{},arena_catalog:{},domain_packs:[],domains_enabled:{},qa_enabled:false,slices:{},supported_languages:[]});
  if(p==="/v1/auth/login"&&method==="POST"){assert.equal(body.phone,"0000000001");assert.equal(body.password,"offline-synthetic-only");logged=true;return reply({access_token:"offline-not-credential",csrf_token:csrf,founder_id:owner,display_name:"Test A",permission_epoch:1,practice_mode_enabled:false,preferred_language:locale,token_type:"bearer"})}
  if(p==="/v1/auth/session"&&method==="GET")return logged?reply({authenticated:true,auth_mode:"cookie",csrf_token:csrf,founder_id:owner,permission_epoch:1}):reply({error:{code:"SESSION_REQUIRED"}},401);
  assert(logged,"private read before explicit login");
  if(p==="/v1/auth/me"&&method==="GET")return reply({id:owner,display_name:"Test A",has_pin:false,inactivity_timeout_sec:300,pin_failed_attempts:0,pin_locked_until:null,practice_mode_enabled:false,preferred_language:locale});
  if(p==="/v1/context/business-profile"&&method==="GET")return reply({business_category:"custom",daily_hours:"0",economic_archetype:"buy_resell",entry_mode:"start_new",equipment:[],offer_card_type:"catalogue",offering_name:"",requires_fssai:false,skills:[],status:"proposed",unit_label:"",version:1});
  if(p==="/v1/context/capital-firewall"&&method==="GET")return reply({error:{code:"NO_CAPITAL_REVIEW"}},404);
  if(p==="/v1/consents"&&method==="GET")return reply({consents:[],dpdp_notice:"Offline synthetic replay"});
  if(p==="/v1/auth/preferences"&&method==="PATCH")return reply({id:owner,display_name:"Test A",has_pin:false,inactivity_timeout_sec:300,pin_failed_attempts:0,practice_mode_enabled:false,preferred_language:locale});
  if(p==="/v1/cofounder/planner/status"&&method==="GET")return reply({planner_enabled:true,live_model_enabled:false,pinned_model:"gemini-3.5-flash-lite",real_founder_data_allowed:false,emergency_stop_egress:false,emergency_stop_writes:false,real_calls_observed:0,mock_calls_observed:turnCalls,failed_calls_observed:0});
  if(p==="/v1/venture-cases"&&method==="GET")return reply({cases:saved?[saved]:[]});
  if(p==="/v1/venture-cases/"+venture+"/quotes"&&method==="GET")return reply({quotes:[]});
  if(p==="/v1/finance/scenario-estimate"&&method==="POST"){
   // Offline replay of the existing deterministic engine's independently
   // checked fixed example, not a real calculation/API call from this harness.
   assert.equal(headers["x-csrf-token"],csrf);assert.equal(revision,4);assert.equal(saveCalls,0);
   const label={en:"Payment",te:"చెల్లింపు",hi:"बाकी भुगतान"}[locale],l1=label+" 1",l2=label+" 2";
   assert.deepEqual(body,{dated_cash:{opening_cash_paise:110000,events:[{day_index:2,label:l1,kind:"outflow",amount_paise:90000,sequence:0},{day_index:5,label:l2,kind:"outflow",amount_paise:45000,sequence:1}],outflows_before_inflows:true}});
   assert.equal(cashCalls++,0);
   return reply({saved:false,cash_ceiling:null,bill_preview:null,sales_summary:null,moq_purchase:null,missing_facts:[],dated_cash:{opening_cash_paise:110000,ending_balance_paise:-25000,lowest_balance_paise:-25000,lowest_balance_day:5,has_shortfall:true,first_shortfall_day:5,first_shortfall_event_label:l2,first_shortfall_paise:25000,peak_shortfall_paise:25000,minimum_extra_cash_needed_paise:25000,steps:[{day_index:2,label:l1,kind:"outflow",delta_paise:-90000,balance_after_paise:20000,is_shortfall:false},{day_index:5,label:l2,kind:"outflow",delta_paise:-45000,balance_after_paise:-25000,is_shortfall:true}]}});
  }
  if(p==="/v1/cofounder/planner/turn"&&method==="POST"){
   assert.equal(headers["x-csrf-token"],csrf);assert.equal(headers["x-sahayak-audience"],"adult");assert(!headers.authorization&&!headers["x-sahayak-input-classification"]);checkScope(body);turnCalls++;const a=body.action;let t;
   if(revision===0){assert.deepEqual(a,{kind:"start",text:w.start});revision=1;statements.push(fact("authored_utterance",w.start,"founder_verbatim","utt1",1));t=install(base(1,"discover",w.first,{kind:"question",id:"q1",text:w.q}));}
   else if(revision===1){assert.deepEqual(a,{kind:"answer",question_id:"q1",text:w.answer});revision=2;statements[0].status="superseded";statements.push(fact("authored_utterance",w.answer,"founder_verbatim","utt2",2));drafts.push(propose("draft-room","premises",w.room,2),propose("draft-budget","available_capital",w.unknown,2,"mark_unknown"));t=install(base(2,"compare",w.compare,{kind:"options",options:ids.map((id,i)=>({id,title:w.opts[i],reason:w.reasons[i],evidence_refs:["founder-note"],unknowns:[w.unknown]}))}));}
   else if(revision===2){assert.deepEqual(a,{kind:"consider",hypothesis_id:ids[0]});revision=3;t=install(task(3),roadmap(3));}
   else if(entryContext&&revision===4){assert.deepEqual(a,{kind:"review_task",task_id:"recheck-4"});revision=5;t=install(task(5),roadmap(5));}
   else if(revision===5){assert.deepEqual(a,{kind:"review_task",task_id:"recheck-5"});revision=6;t=install(task(6),roadmap(6));}
   else throw Error("Unexpected replay turn");
   return reply(t);
  }
  if(p==="/v1/cofounder/planner/cases/"+caseId&&method==="GET")return reply(detail);
  if(p==="/v1/cofounder/planner/cases/"+caseId+"/edit"&&method==="POST"){
   assert.equal(headers["x-csrf-token"],csrf);assert.equal(body.expected_revision,revision);assert.equal(body.expected_snapshot_id,"snap-"+revision);assert.equal(body.expected_as_of,day);editCalls++;
   if(revision===6){assert.equal(saveCalls,1);assert.deepEqual(body.updates,[{field:"premises",action:"set",value:afterEdit}]);revision=7;statements.find(f=>f.fact_id==="confirmed-room").status="superseded";statements.push(fact("premises",afterEdit,"founder_confirmed_edit","confirmed-room-2",7));install(task(7,true),roadmap(7,true),false);return reply(detail)}
   assert.equal(saveCalls,0);
   if(entryContext&&revision===3){assert.equal(body.confirm_entry_mode,suggestedEntry);assert(!body.updates?.length&&!body.confirm_draft_ids?.length&&!body.dated_cash_schedule);entryMode=suggestedEntry;revision=4;install(task(4,true),roadmap(4,true),false);return reply(detail);}
   if(revision===3){assert.deepEqual(body.confirm_draft_ids,["draft-room"]);assert(!body.updates?.length&&!body.reject_draft_ids?.length&&!body.dated_cash_schedule);revision=4;drafts[0].status="confirmed";statements.push(fact("premises",w.room,"founder_confirmed_edit","confirmed-room",4));install(task(4,true),roadmap(4,true),false);return reply(detail);}
   assert.equal(revision,4);assert.equal(body.expected_dated_cash_schedule_revision,0);assert.equal(body.clear_dated_cash,false);assert(!body.updates?.length&&!body.confirm_draft_ids?.length);assert.equal(cashCalls,1);
   const due=n=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
   const label={en:"Payment",te:"చెల్లింపు",hi:"बाकी भुगतान"}[locale],expectLabel={en:"Expected receipt",te:"రావచ్చని అనుకునే డబ్బు",hi:"मिलने की उम्मीद वाला पैसा"}[locale];
   const schedule={start_date:day,opening_cash_paise:110000,outflows_before_inflows:true,events:[{event_date:due(2),label:label+" 1",kind:"outflow",amount_paise:90000,sequence:0,inflow_authority:null},{event_date:due(5),label:label+" 2",kind:"outflow",amount_paise:45000,sequence:1,inflow_authority:null},{event_date:due(6),label:expectLabel+" 1",kind:"inflow",amount_paise:90000,sequence:2,inflow_authority:"expected"}]};
   assert.deepEqual(body.dated_cash_schedule,schedule);revision=5;attachedSchedule={schedule_revision:1,confirmed_at_case_revision:5,confirmed_as_of:day,...schedule};
   const step=(e,index,balance)=>({day_index:index,event_date:e.event_date,label:e.label,kind:e.kind,delta_paise:e.kind==="inflow"?e.amount_paise:-e.amount_paise,balance_after_paise:balance,is_shortfall:balance<0,inflow_authority:e.inflow_authority,counted_in_confirmed_balance:e.inflow_authority!=="expected"});
   const projection={ending_balance_paise:-25000,lowest_balance_paise:-25000,lowest_balance_day:5,lowest_balance_date:due(5),has_cash_shortfall:true,first_shortfall_day:5,first_shortfall_date:due(5),first_shortfall_event_label:label+" 2",first_shortfall_paise:25000,peak_shortfall_paise:25000,minimum_extra_cash_needed_paise:25000,daily_steps:[step(schedule.events[0],2,20000),step(schedule.events[1],5,-25000)]};
   cashSummary={engine_source:"dated_cash",schedule_revision:1,confirmed_at_case_revision:5,inflow_authority_policy:"confirmed_only_authoritative",expected_inflows_excluded_count:1,expected_inflows_excluded_paise:90000,projected_with_expected_inflows:{...projection,ending_balance_paise:65000,daily_steps:[...projection.daily_steps,step(schedule.events[2],6,65000)]},start_date:day,opening_cash_paise:110000,available_business_cash_paise:110000,zero_capital_mode:false,...projection,missing_facts:[],notes:[]};
   install(task(5,true),roadmap(5,true),false);return reply(detail);
  }
  if(p==="/v1/cofounder/planner/cases/"+caseId+"/review-save"&&method==="POST"){assert.equal(headers["x-csrf-token"],csrf);assert.equal(revision,6);assert.equal(body.expected_revision,6);assert.equal(body.expected_snapshot_id,"snap-6");assert.equal(body.expected_as_of,day);assert.equal(body.founder_confirmed,true);assert.equal(body.plan_label,w.saveLabel);assert(body.operation_id);assert.equal(saveCalls,0);saveCalls++;saved={id:venture,venture_id:venture,label:w.saveLabel,business_category:"custom",entry_mode:"challenge_idea",case_revision:1,channel:null,confirmed_facts:{premises:w.room},authored_text:w.opts[0],created_at:date,updated_at:date,work_place:null,sell_place:null,status:"active",withdrawn_dependencies:[]};detail.persisted_venture_id=venture;return reply({saved:true,already_saved:false,venture_id:venture,venture_case_revision:1,case_ref:ref(6),downstream_handoff:{venture_id:venture,venture_case_revision:1,committed_money_or_order:false,requires_separate_approval:true}});}
  throw Error("Unexpected route "+method+" "+p);
 }};
}
(async()=>{
 const {build}=await import("vite");
 Object.assign(process.env,{VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API:"true",VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE:"false",VITE_USE_COOKIE_SESSION:"true",VITE_API_BASE_URL:"",VITE_RENDER_AUTH_TEST:"true",VITE_RENDER_READ_ONLY_STAGING:"false",VITE_ENABLE_LOCAL_OPENING_VOICE:"false",VITE_ENABLE_LOCAL_DECISION_READ_ALOUD:"false",VITE_ENABLE_QA_INSPECTOR:"false"});
 await build({root:cwd,configFile:path.join(cwd,"vite.config.ts"),build:{outDir:dist,emptyOutDir:true},logLevel:"warn"});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
 const b=await chromium.launch({headless:true,...(process.platform==="win32"?{channel:"chrome"}:{})}),proof=[];
 try{for(const locale of ["en","te","hi"])for(const width of allSizes?[320,390,1440]:[locale==="te"?320:390]){for(const entryContext of entryProbe?["new","existing"]:[null]){
 const replay=createReplay(locale,entryContext),w=entryContext==="existing"?{...copy[locale],...operatingCopy[locale]}:copy[locale],c=await b.newContext({serviceWorkers:"block",viewport:{width,height:width===1440?960:844}});
 const errors=[],denied=[];try{
 await c.route("**/*",async route=>{const req=route.request(),url=new URL(req.url());try{if(url.origin!==origin)throw Error("External request blocked");if(url.pathname.startsWith("/v1/"))return route.fulfill(replay.handle(req.method(),url,req.postDataJSON(),req.headers()));if(req.method()==="GET")return route.continue();throw Error("Unexpected non-read");}catch(e){denied.push(e.message);return route.abort();}});
 await c.addInitScript(()=>{const ops=[];Object.defineProperty(window,"__plannerReplayOps",{value:ops});for(const k of ["getUserMedia","getDisplayMedia"])if(navigator.mediaDevices&&typeof navigator.mediaDevices[k]==="function")navigator.mediaDevices[k]=()=>{ops.push(k);throw Error("No microphone/camera in replay")};if(window.speechSynthesis)window.speechSynthesis.speak=()=>{ops.push("speak");throw Error("No speech in replay")};const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){ops.push(String(k)+"="+String(v));return set.call(this,k,v)};});
 const p=await c.newPage(),q=id=>p.getByTestId(id),shot=async name=>{
   if(allSizes){
    await p.mouse.move(0,0);
    await p.evaluate(()=>document.fonts.ready);
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),locale+"/"+width+"/"+name+" horizontal overflow");
    const small=await p.locator(".cf-planner :is(button,summary,select,input:not([type=checkbox]),label:has(input[type=checkbox])):visible").evaluateAll(nodes=>nodes.filter(el=>el.offsetHeight<48||el.offsetWidth<48).map(el=>el.dataset.testid||el.tagName));
    assert.deepEqual(small,[],locale+"/"+width+"/"+name+" targets below 48px");
    return p.screenshot({path:path.join(output,locale+"-"+width+(entryContext?"-"+entryContext:"")+"-"+name+".png")});
   }
   await p.screenshot({path:path.join(output,locale+(entryContext?"-"+entryContext:"")+"-"+name+".png"),fullPage:true});await p.screenshot({path:path.join(output,locale+(entryContext?"-"+entryContext:"")+"-"+name+"-viewport.png")});};
 p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(15000);
 await p.goto(origin+"/");await expect(q("language-start-screen")).toBeVisible();await shot("00-language");
 await q("start-select-"+locale).click();await expect(q("audience-gate")).toBeVisible();await expect(q("auth-test-sign-in")).toContainText({en:"Open a test account",te:"టెస్ట్ ఖాతాలోకి వెళ్లండి",hi:"टेस्ट खाते में जाएँ"}[locale]);await shot("01-audience");await q("auth-test-sign-in").click();await expect(q("auth-screen")).toBeVisible();if(allSizes)await shot("01b-sign-in");await q("auth-phone-input").selectOption("0000000001");await q("auth-password-input").fill("offline-synthetic-only");await q("auth-submit-btn").click();await expect(q("planner-fixture-notice")).toBeVisible();await expect(q("cofounder-text-input")).toBeVisible();await expect(q("cofounder-composer")).toHaveAttribute("data-voice-available","false");await expect(q("cofounder-speak-btn")).toHaveCount(0);assert(await p.locator(".planner-typed-note").isVisible());await shot("02-intent");
 await expect(q("lang-pill")).toHaveAccessibleName(new RegExp(await q("lang-pill").innerText()));
 const submit=async text=>{await q("cofounder-text-input").fill(text);await q("cofounder-send-btn").click();};
 const bounds=async id=>{const r=await q(id).boundingBox();assert(r&&r.width>0&&r.x>=-1&&r.x+r.width<=p.viewportSize().width+1,id+" out of bounds");return {top:Math.round(r.y),bottom:Math.round(r.y+r.height),height:Math.round(r.height)}};
 const noOverflow=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await submit(w.start);await expect(q("planner-question")).toHaveText(w.q);await expect(q("planner-progress")).toBeVisible();
 await expect(q("planner-question")).toBeFocused();
 await expect(q("cofounder-text-input")).toHaveAccessibleName(w.q);
 await p.keyboard.press("Tab");await expect(q("cofounder-text-input")).toBeFocused();
 await p.evaluate(()=>scrollTo(0,0));const question=await bounds("cofounder-send-btn");assert(question.height>=48&&question.bottom<650,"Question action below usable fold");await expect(q("planner-unknowns")).not.toBeVisible();await shot("03-question");await noOverflow();
 await submit(w.answer);await expect(q("planner-hypothesis")).toHaveCount(2);await expect(q("planner-options")).toContainText(w.opts[1]);
 await expect(q("planner-consider-home-stock")).toHaveAccessibleDescription(w.reasons[0]);
 if(allSizes&&!entryProbe&&width<600){
   await p.evaluate(()=>scrollTo(0,0));
   const second=await bounds("planner-consider-preorder"),dock=await bounds("bottom-nav");
   assert(second.bottom<=dock.top,locale+"/"+width+" second option under dock: "+second.bottom);
 }
 await expect(p.getByText(w.unknown,{exact:true})).toHaveCount(1);await p.evaluate(()=>scrollTo(0,0));const option=await bounds("planner-consider-home-stock");assert(option.bottom<770,"First alternative action behind dock");await shot("04-options");await noOverflow();await q("planner-evidence-details").click();await expect(q("planner-evidence-details").locator("..").locator("section")).toHaveCount(2);await expect(q("planner-evidence-details").locator("..").locator("section").first()).toContainText(w.answer);await q("planner-evidence-details").click();
 await q("planner-consider-home-stock").click();await expect(q("planner-next-task")).toContainText(w.task);await expect(q("planner-roadmap-map")).toBeVisible();await expect(q("planner-roadmap-count")).toContainText("0/12");assert.equal(await q("planner-roadmap-map").locator(".planner-map-segments i").count(),12);await p.evaluate(()=>scrollTo(0,0));const task=await bounds("planner-review-task");await shot("05-task");assert(task.bottom<770,"Current task CTA under dock: "+locale+"/"+entryContext+" bottom "+task.bottom);await noOverflow();
 if(entryProbe){
  const labels=expectedContext[locale];
  await expect(q("planner-context-title")).toHaveText(labels.neutral);await expect(q("cofounder-workspace").locator("section.cf-main")).toHaveAttribute("aria-label",labels.neutral);
  await expect(q("planner-roadmap-map")).toHaveAttribute("aria-label",labels.neutralMap);
  await expect(q("planner-proposal-details")).toContainText("4");
  // Existing metadata review: one exact explicit edit, no other data copies.
  await q("planner-proposal-details").click();await p.locator(".planner-meta-detail > summary").click();
  await expect(q("planner-entry-confirm")).toBeVisible();await q("planner-entry-confirm").click();
  await expect(q("planner-roadmap-stale")).toBeVisible();await expect(q("planner-save-details")).toHaveCount(0);
  if(entryContext==="existing")await expect(q("planner-context-title")).toHaveText(labels.existing);
  else await expect(q("planner-context-title")).not.toHaveText(labels.neutral);
  await q("planner-review-task").click();await expect(q("planner-next-task")).toContainText(w.task);await expect(q("planner-roadmap-count")).toContainText("0/12");
  await expect(q("planner-context-title")).toHaveText(entryContext==="existing"?labels.existing:labels.new);await expect(q("cofounder-workspace").locator("section.cf-main")).toHaveAttribute("aria-label",entryContext==="existing"?labels.existing:labels.new);
  await expect(q("planner-roadmap-map")).toHaveAttribute("aria-label",entryContext==="existing"?labels.existingMap:labels.newMap);
  await expect(q("planner-review-task")).toHaveText(entryContext==="existing"?labels.existingAction:labels.newAction);
  assert.equal(await q("planner-roadmap-map").locator(".planner-map-segments i").count(),12);assert.equal(await q("planner-roadmap-map").locator(".planner-map-segments i[data-status=reviewed]").count(),0);
  await p.evaluate(()=>scrollTo(0,0));await shot("06-confirmed-entry");const confirmedTask=await bounds("planner-review-task");assert(confirmedTask.bottom<770,"Confirmed task behind dock: "+locale+"/"+entryContext+" bottom "+confirmedTask.bottom);await noOverflow();
  assert.equal(replay.state.turnCalls,4);assert.equal(replay.state.editCalls,1);assert.equal(replay.state.cashCalls,0);assert.equal(replay.state.saveCalls,0);assert.deepEqual(denied,[]);assert.deepEqual(errors,[]);
  const writes=await p.evaluate(()=>window.__plannerReplayOps);assert(!writes.some(v=>v==="getUserMedia"||v==="getDisplayMedia"||v==="speak"||v.includes(w.answer)||v.includes(w.start)));
  proof.push({locale,entryContext,width:p.viewportSize().width,explicitEntryConfirmed:true,neutralBeforeConfirmation:true,phaseCount:12,reviewedCount:0,confirmedTask,turns:4,edits:1,noBusinessWrite:true,externalCalls:0,noMedia:true});continue;
 }
 await expect(q("planner-proposal-details")).toContainText("3");await q("planner-roadmap-details").click();await expect(q("planner-current-phase")).toBeVisible();if(allSizes)await shot("05a-map");await q("planner-proposal-details").click();assert.equal(await q("planner-roadmap-details").evaluate(el=>el.parentElement.open),false);await q("planner-proposal-select").selectOption("draft-room");await expect(q("planner-proposal-current")).toContainText(w.room);await expect(q("planner-proposal-confirm")).toBeEnabled();assert.equal(replay.state.saveCalls,0);await shot("06-confirm");await noOverflow();
 await q("planner-proposal-confirm").click();await expect(q("planner-roadmap-stale")).toBeVisible();await expect(q("planner-save-details")).toHaveCount(0);
 const due=n=>new Date(Date.parse(day+"T00:00:00Z")+n*86400000).toISOString().slice(0,10);
 await q("planner-cash-details").click();await q("planner-cash-tool").evaluate(el=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await q("planner-cash-opening").fill({en:"1100",te:"౧౧౦౦",hi:"११००"}[locale]);await q("planner-cash-date-0").fill(due(2));await q("planner-cash-amount-0").fill({en:"900",te:"౯౦౦",hi:"९००"}[locale]);await q("planner-cash-add").click();await q("planner-cash-date-1").fill(due(5));await q("planner-cash-amount-1").fill({en:"450",te:"౪౫౦",hi:"४५०"}[locale]);await q("planner-cash-add-expected").click();await q("planner-cash-expected-date-0").fill(due(6));await q("planner-cash-expected-amount-0").fill({en:"900",te:"౯౦౦",hi:"९००"}[locale]);await q("planner-cash-review").click();await expect(q("planner-cash-check")).toBeDisabled();if(allSizes)await shot("06a-cash-review");await q("planner-cash-confirm").check();await q("planner-cash-check").click();await expect(q("planner-cash-first-gap")).toHaveText("₹250.00");await expect(q("planner-cash-peak-gap")).toHaveText("₹250.00");assert.equal(replay.state.cashCalls,1);assert.equal(replay.state.saveCalls,0);await expect(q("planner-cash-ending")).toHaveText("−₹250.00");
 await expect(q("planner-cash-result").getByRole("heading")).toBeFocused();
 if(allSizes)await q("planner-cash-result").evaluate(el=>el.scrollIntoView({block:"start"}));
 await shot("05b-cash-preview");await noOverflow();await expect(q("planner-cash-attach")).toBeDisabled();await q("planner-cash-attach-confirm").check();await q("planner-cash-attach").click();await expect(q("planner-attached-first-gap")).toHaveText("₹250.00");await expect(q("planner-memo-ending")).toHaveText("₹650.00");await expect(q("planner-memo-first-gap")).toHaveText("₹250.00");await expect(q("planner-save-details")).toHaveCount(0);await expect(q("planner-roadmap-stale")).toBeVisible();await expect(q("planner-attached-ending")).toHaveText("−₹250.00");
 if(allSizes)await q("planner-attached-cash").evaluate(el=>el.scrollIntoView({block:"start"}));
 await shot("06b-attached-schedule");await noOverflow();

 await q("planner-review-task").click();await expect(q("planner-save-details")).toBeVisible();await q("planner-save-details").click();await expect(q("planner-save-unconfirmed")).toBeVisible();await q("planner-save-label").fill(w.saveLabel);await expect(q("planner-save-confirmed")).toBeDisabled();await q("planner-save-confirm").check();await shot("07-save-review");await q("planner-save-confirmed").click();await expect(q("planner-open-saved")).toBeVisible();
 await expect(q("planner-save-result").getByRole("status")).toBeFocused();
 await expect(q("planner-open-saved")).toBeInViewport({ratio:1});
 if(allSizes)await shot("07b-handoff");
 await q("planner-edit-details").click();await q("planner-edit-field").selectOption("premises");await q("planner-edit-value").fill({en:"Only after checking permission",te:"అనుమతి ఉందో చూసిన తర్వాత మాత్రమే",hi:"अनुमति जाँचने के बाद ही"}[locale]);await q("planner-edit-confirm").check();await q("planner-edit-apply").click();await expect(q("planner-roadmap-stale")).toBeVisible();
 await q("planner-roadmap-details").click();await q("planner-phase-select").selectOption("premises");await q("planner-phase-select").selectOption("target_customers");
 await expect(q("planner-open-saved")).toBeVisible();await q("planner-open-saved").click();await expect(q("venture-case-selected")).toContainText(w.saveLabel);await expect(q("venture-case-create-form")).toHaveCount(0);await expect(q("venture-create-toggle")).toBeVisible();await shot("08-saved");await noOverflow();
 await expect(q("venture-case-selected").getByRole("heading",{name:w.saveLabel})).toBeFocused();
 await expect(q("venture-quote-label-input")).not.toBeVisible();
 await q("venture-case-selected").locator("summary").first().click();
 await expect(q("venture-quote-label-input")).toBeVisible();await noOverflow();
 assert.equal(replay.state.turnCalls,4);assert.equal(replay.state.editCalls,3);assert.equal(replay.state.saveCalls,1);assert.deepEqual(denied,[]);assert.deepEqual(errors,[]);
 const writes=await p.evaluate(()=>window.__plannerReplayOps);assert(!writes.some(v=>v==="getUserMedia"||v==="getDisplayMedia"||v==="speak"||v.includes(w.room)||v.includes(w.answer)||v.includes(w.start)));
 proof.push({locale,width:p.viewportSize().width,question,option,task,turns:4,datedCashFixturePreview:true,attachedSessionSchedule:true,expectedReceiptExcluded:true,explicitConfirm:true,oneSavedFixture:true,externalCalls:0,noMedia:true});
 }finally{await c.close()}
 }}
 assert.deepEqual(staticFailures,[]);console.log(JSON.stringify({mode:"offline_http_replay_not_real_backend_or_model",proof,screenshots:output},null,2));
 }finally{await b.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error("Offline replay held:",e.message);process.exitCode=1});
