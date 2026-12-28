// Actual App mounted via language/adult/auth. All HTTP responses are
// intercepted synthetic fixtures: no provider call, database, or real record.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright"),{expect}=require("@playwright/test");
const voiceMode=process.argv.includes("--voice"),aggregateMode=process.argv.includes("--aggregate-proof"),cashMode=process.argv.includes("--cash-proof"),cwd=process.cwd(),output=path.join(cwd,"node_modules",".planner-proof",(voiceMode?"private-voice":"private-session")+"-roadmap-cash"+(aggregateMode?"-aggregate":"")+"-ui-replay"),dist=path.join(output,"dist");
fs.mkdirSync(output,{recursive:true});
const A="a1000000-0000-4000-8000-000000000001",B="b1000000-0000-4000-8000-000000000002",csrf="offline-private-session-csrf",model="gemini-3.5-flash-lite",run="synth-1234567890abcdef",other="synth-fedcba0987654321",base="/v1/cofounder/planner",sessionPath=base+"/synthetic-session",statusPath=base+"/synthetic-session-status",hRun="x-sahayak-synthetic-session-id";
const opening="mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai.",followups=["Day 1 ko Rs 1800 stock dena hai, Day 2 ko Rs 700 bill dena hai, aur Day 4 ko Rs 900 mil sakta hai. Loan nahi chahiye.","Main din mein 6 ghante de sakta hoon, wholesale price abhi confirm nahi hai.","अभी तक की जानकारी के आधार पर दो अलग कारोबार मॉडल बताइए। बाकी जानकारी को अज्ञात रखें।"];
const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()),ref=n=>({case_id:"plan1",snapshot_id:"snap"+n,revision:n,as_of:day});
const cashPath="/v1/finance/scenario-estimate",dateAt=i=>new Date(new Date(day+"T00:00:00Z").valueOf()+i*86400000).toISOString().slice(0,10);
const cashBody={dated_cash:{opening_cash_paise:200000,events:[{day_index:1,label:"बाकी भुगतान 1",kind:"outflow",amount_paise:180000,sequence:0},{day_index:2,label:"बाकी भुगतान 2",kind:"outflow",amount_paise:70000,sequence:1}],outflows_before_inflows:true}};
const cashResult={saved:false,cash_ceiling:null,bill_preview:null,sales_summary:null,moq_purchase:null,missing_facts:[],dated_cash:{opening_cash_paise:200000,ending_balance_paise:-50000,lowest_balance_paise:-50000,lowest_balance_day:2,has_shortfall:true,first_shortfall_day:2,first_shortfall_event_label:cashBody.dated_cash.events[1].label,first_shortfall_paise:50000,peak_shortfall_paise:50000,minimum_extra_cash_needed_paise:50000,steps:[{day_index:1,label:cashBody.dated_cash.events[0].label,kind:"outflow",delta_paise:-180000,balance_after_paise:20000,is_shortfall:false},{day_index:2,label:cashBody.dated_cash.events[1].label,kind:"outflow",delta_paise:-70000,balance_after_paise:-50000,is_shortfall:true}]}};
const common=n=>({version:"founder-planner-ui-v1",turn_id:"turn"+n,case_ref:ref(n),locale:"hi",evidence:[{id:"f-utterance",status:"founder_reported",label:opening,source_ref:null,checked_on:null}],unknowns:["माँग और सप्लायर की कीमत की पुष्टि नहीं है।"]});
const turns=[
 {...common(1),stage:"discover",reply:"आपके पास ₹2,000 हैं। अनुमान लगाने से पहले खर्च और मिलने वाली रकम अलग रखें।",interaction:{kind:"question",id:"q1",text:"पहले कुछ दिनों में कौन से खर्च हैं, और कौन सी रकम मिलने की उम्मीद है?"}},
 {...common(2),stage:"compare",reply:"शुरुआत के दो तरीके देखें। किसी में भी बिक्री पक्की नहीं है।",interaction:{kind:"options",options:[{id:"o1",title:"पहले ऑर्डर, फिर सामान",reason:"माँग जाँचकर कम सामान खरीदने पर विचार करें।",evidence_refs:["f-utterance"],unknowns:["माँग और सप्लायर की कीमत की पुष्टि नहीं है।"]},{id:"o2",title:"कम स्टॉक वाली किराना दुकान",reason:"जगह और लागत तय होने पर छोटा स्टॉक सोचें।",evidence_refs:["f-utterance"],unknowns:["किराया तय नहीं है।"]}]}},
 {...common(3),stage:"establish",reply:"पहले ऑर्डर वाला तरीका सिर्फ़ जाँचने का विकल्प है।",interaction:{kind:"task",task:{id:"t1",title:"पड़ोसियों से ज़रूरत पूछें",reason:"स्टॉक खरीदने से पहले माँग, कीमत और सामान पहुँचाने का तरीका जाँचें।",status:"ready_to_review",evidence_refs:["f-utterance"],unknowns:["माँग और सप्लायर की कीमत की पुष्टि नहीं है।"]}}}
];
const actions=[{kind:"start",text:opening},{kind:"answer",question_id:"q1",text:followups[0]},{kind:"consider",hypothesis_id:"o1"}];
const usage=i=>({turnId:turns[i].turn_id,input:1200+i,output:300+i,thoughts:10+i,total:1510+i*3,latencyMs:8000+i,signature:i===1});
const telemetry=i=>({turn_id:turns[i].turn_id,requested_model_id:model,actual_model_id:model,execution_mode:"live_gemini",finish_reason:"STOP",attempts:1,input_tokens:usage(i).input,output_tokens:usage(i).output,latency_ms:usage(i).latencyMs,validation_passed:true,repair_attempted:false});
const lastUsage=i=>{const{repair_attempted:_,...t}=telemetry(i),u=usage(i);return {...t,thoughts_tokens:u.thoughts,total_tokens:u.total,final_text_thought_signature_present:u.signature}};
const next=(kind,opts={})=>({kind,question_id:null,hypothesis_id:null,task_id:null,allowed_texts:[],label:null,...opts});
function status(n,opened,closed,cap,used,start){
 const t=n?turns[n-1]:null,u=turns.slice(0,n).map((_,i)=>usage(i)),blocked=!opened?"synthetic_session_required":closed?"synthetic_session_revoked":used>=cap?"attempt_budget_exhausted":"none";
 return {auth_mode:"cookie",permission_epoch:1,pinned_model:model,active_model_route:"live_gemini_synthetic_only",live_model_enabled:true,real_founder_data_allowed:false,synthetic_only_enforced:true,adult_audience_verified:true,egress_consent_granted:true,approved_synthetic_scenario_ids:["tailor_te_roman","kirana_hi_hinglish","dairy_en_operating","zero_capital_hi"],
  synthetic_session:opened?{synthetic_session_id:run,scenario_id:"kirana_hi_hinglish",locale:"hi",status:closed?"revoked":used>=cap?"budget_exhausted":"active",created_at:new Date(start).toISOString(),expires_at:new Date(start+900000).toISOString(),remaining_seconds:890-used,max_attempts:cap,attempts_used:used,attempts_remaining:cap-used,bound_case_id:t?.case_ref.case_id??null,bound_case_revision:t?.case_ref.revision??null,bound_snapshot_id:t?.case_ref.snapshot_id??null,bound_as_of:t?.case_ref.as_of??null}:null,
  allowed_next_turn:{can_advance:blocked==="none",blocked_reason:blocked,expected_locale:opened?"hi":null,expected_case_ref:closed?null:t?.case_ref??null,allowed_actions:blocked!=="none"?[]:n===0?[next("start",{allowed_texts:[opening]})]:n===1?[next("answer",{question_id:"q1",allowed_texts:followups})]:n===2?[next("consider",{hypothesis_id:"o1",label:turns[1].interaction.options[0].title}),next("consider",{hypothesis_id:"o2",label:turns[1].interaction.options[1].title})]:[],allowed_confirmed_edits_available:blocked==="none"&&n>0,allowed_dated_cash_schedule_available:blocked==="none"&&n>0},
  case_bound:!!t,case_ref:t?.case_ref??null,synthetic_approved:t?true:null,synthetic_scenario_id:t?"kirana_hi_hinglish":null,turns_recorded:n,live_gemini_turns:n,mock_injected_turns:0,actual_live_gemini_verified:!!t,total_input_tokens:u.reduce((a,x)=>a+x.input,0),total_output_tokens:u.reduce((a,x)=>a+x.output,0),total_thoughts_tokens:u.reduce((a,x)=>a+x.thoughts,0),total_tokens:u.reduce((a,x)=>a+x.total,0),last_turn:t?lastUsage(n-1):null};
}
// C1 deterministic aggregate projection, not a recorded provider response.
const aggregateDraft={draft_id:"draft-cash-synthetic",field:"dated_cash_event",action:"set",value:"Opening \u20b92000.00 with 3 suggested cash events (unconfirmed)",is_unknown:false,paise_value:200000,dated_cash_opening_paise:200000,dated_cash_events:[{day_index:1,label:"Stock purchase",kind:"outflow",amount_paise:180000,sequence:0},{day_index:2,label:"Due bill",kind:"outflow",amount_paise:70000,sequence:1},{day_index:4,label:"Later receipt",kind:"inflow",amount_paise:90000,sequence:2}],status:"unconfirmed_model_suggestion",proposed_at_revision:3,source_turn_id:"turn3"};
// Closed canonical C1 roadmap/hypothesis projection for this intercepted synthetic fixture.
const roadmapKeys=["target_customers","market_validation","premises","equipment","sourcing","startup_and_working_capital","pricing","financing","rules_to_verify","selling_strategy","staged_launch","next_practical_action"];
const phaseTitles=["कौन खरीदेगा?","माँग की जाँच","दुकान की जगह","ज़रूरी सामान","सप्लायर से बात","शुरुआती और रोज़ के खर्च","भाव की जाँच","पैसे का इंतज़ाम","ज़रूरी नियम पूछें","बेचने का तरीका","छोटी शुरुआत","पहला काम"];
const projectedRoadmap=()=>({chosen_hypothesis_id:"o1",chosen_model_title:turns[1].interaction.options[0].title,generated_at_revision:3,stale:false,phases:roadmapKeys.map((phase_key,i)=>({phase_key,title:phaseTitles[i],guidance:i===11?"अपने पड़ोस में पूछें कि कौन सा सामान चाहिए।":"पहले इसकी असली जानकारी पता करें।",basis:i===1?"verified_evidence":"model_hypothesis",status:i===0?"reviewed":i===2?"blocked":"ready_to_review",evidence_refs:["f-utterance"],unknowns:["इसकी अभी पुष्टि नहीं है।"]}))});
const projectedHypotheses=n=>n<2?[]:turns[1].interaction.options.map(o=>({...o,business_model_type:"retail_vending",target_customers:"Local buyers (unverified)",status:n===2?"proposed":o.id==="o1"?"selected":"rejected",proposed_at_revision:2}));
function detail(n){
 const t=turns[n-1],authored=actions.slice(0,n).filter(a=>a.kind==="start"||a.kind==="answer");
 return {case_ref:t.case_ref,entry_mode:"discover_skill",business_category:"custom",suggested_entry_mode:"challenge_idea",suggested_category:"retail_vending",locale:"hi",stage:t.stage,status:"active",persisted_venture_id:null,founder_statements:authored.map((a,i)=>({fact_id:"utt"+i,field:"authored_utterance",value:a.text,status:i===authored.length-1?"current":"superseded",provenance:"founder_verbatim",is_unknown:false,reported_at_revision:i+1,paise_value:null})),proposed_fact_extractions:[{draft_id:"d1",field:"cash_pool",action:"mark_unknown",value:"unknown",is_unknown:true,paise_value:null,dated_cash_opening_paise:null,dated_cash_events:[],status:"unconfirmed_model_suggestion",proposed_at_revision:1,source_turn_id:"turn1"},...(aggregateMode&&n===3?[aggregateDraft]:[])],model_hypotheses:projectedHypotheses(n),verified_evidence:[],confirmed_dated_cash_schedule:null,checked_calculations:[],establishment_roadmap:n===3?projectedRoadmap():null,decision_receipt:{approval_required:true,language_code:"hi",verdict:"needs_more_facts",confirmed_facts:[],calculations:[]},latest_turn:t,telemetry:Array.from({length:n},(_,i)=>telemetry(i))};
}
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".woff":"font/woff",".woff2":"font/woff2",".json":"application/json",".png":"image/png"};
let origin;const staticFailures=[];
const server=http.createServer((req,res)=>{try{const u=new URL(req.url,origin),file=path.resolve(dist,"."+decodeURIComponent(u.pathname==="/"?"/index.html":u.pathname));if(req.method!=="GET"||!file.startsWith(dist+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){staticFailures.push(req.method+" "+u.pathname);res.writeHead(403).end();return}res.writeHead(200,{"content-type":types[path.extname(file)]||"application/octet-stream","cache-control":"no-store"});fs.createReadStream(file).pipe(res)}catch{res.writeHead(403).end()}});
const reply=(body,statusCode=200,noStore=true)=>({status:statusCode,headers:{"content-type":"application/json",...(noStore?{"cache-control":"private, no-store"}:{})},body:JSON.stringify(body)});
function replay(which){
 let logged=false,opened=false,closed=false,replacement=false,n=0,used=0,begins=0,closes=0,preReads=0,boundReads=0,detailReads=0,stt=0,tts=0,voiceRevokes=0,cash=0,release;
 const pending=new Promise(r=>release=r),cap=which==="clamp"?1:3,start=Date.now();
 const state=()=>status(n,opened,closed,cap,used,start);
 return {get counts(){return {begins,turns:used,fixtureTurnsProduced:n,closes,preReads,boundReads,detailReads,stt,tts,voiceRevokes,cash}},switchOwner:()=>{replacement=true},release:()=>release(),async handle(method,u,body,h){
  const p=u.pathname,owner=replacement||which==="owner-switch"&&used>0?B:A;
  if(p==="/v1/config/bootstrap"&&method==="GET")return reply({app_env:"test",active_models:{},arena_catalog:{},domain_packs:[],domains_enabled:{},qa_enabled:false,slices:{},supported_languages:[]});
  if(p==="/v1/auth/login"&&method==="POST"){assert.equal(body.phone,"0000000001");assert.equal(body.password,"offline-synthetic-only");logged=true;return reply({access_token:"offline-not-credential",csrf_token:csrf,founder_id:A,display_name:"Test A",permission_epoch:1,practice_mode_enabled:false,preferred_language:"hi",token_type:"bearer"})}
  if(p==="/v1/auth/session"&&method==="GET")return logged?reply({authenticated:true,auth_mode:"cookie",csrf_token:csrf,founder_id:owner,permission_epoch:1}):reply({error:{code:"SESSION_REQUIRED"}},401);
  assert(logged,"private read before login");
  if(p==="/v1/auth/me"&&method==="GET")return reply({id:owner,display_name:"Test A",has_pin:false,inactivity_timeout_sec:300,pin_failed_attempts:0,pin_locked_until:null,practice_mode_enabled:false,preferred_language:"hi"});
  if(p==="/v1/context/business-profile"&&method==="GET")return reply({business_category:"custom",daily_hours:"0",economic_archetype:"buy_resell",entry_mode:"start_new",equipment:[],offer_card_type:"catalogue",offering_name:"",requires_fssai:false,skills:[],status:"proposed",unit_label:"",version:1});
  if(p==="/v1/context/capital-firewall"&&method==="GET")return reply({error:{code:"NO_CAPITAL_REVIEW"}},404);
  if(p==="/v1/consents"&&method==="GET")return reply({consents:[],dpdp_notice:"Offline synthetic replay"});
  if(p==="/v1/auth/preferences"&&method==="PATCH"){assert.deepEqual(body,{preferred_language:"hi"});return reply({id:A,display_name:"Test A",has_pin:false,inactivity_timeout_sec:300,pin_failed_attempts:0,pin_locked_until:null,practice_mode_enabled:false,preferred_language:"hi"})}
  assert.equal(h["x-sahayak-audience"],"adult");assert(!h.authorization&&!h["x-sahayak-input-classification"]);
  if(voiceMode&&p.startsWith("/private-fixture/planner-voice/")&&method==="POST"){
   assert(opened&&!closed);assert.equal(h[hRun],run);assert.equal(h["x-csrf-token"],csrf);const scope=body.scope;
   assert.equal(scope.owner_id,A);assert.equal(scope.approval_epoch,1);assert.equal(scope.locale,"hi");assert(Number.isSafeInteger(scope.session_generation)&&scope.session_generation>0);
   assert.deepEqual(scope.case_ref,n?ref(n):null);assert.equal(scope.turn_id,n?turns[n-1].turn_id:null);assert.equal(scope.question_id,n&&turns[n-1].interaction.kind==="question"?turns[n-1].interaction.id:null);
   const common={synthetic_session_id:run,scope,locale_hint:"hi-IN",execution_mode:"approved_synthetic",usage:{input_tokens:10,output_tokens:4,total_tokens:14}};
   if(p.endsWith("/transcribe")){
    assert.equal(stt++,0);assert.equal(n,0);assert.equal(used,0);assert.deepEqual(Object.keys(body).sort(),["clip_id","consent","purpose","scope"]);assert.equal(body.clip_id,"kirana-opening-hi-01");assert.equal(body.purpose,"recognize_synthetic_clip");assert.equal(body.consent,true);
    if(which==="voice-stop")await pending;
    if(which==="voice-owner-hold")replacement=true;
    return reply({...common,clip_id:body.clip_id,status:"review",model:which==="voice-stt-hold"?"wrong-model":"gemini-transcribe-1",transcript:"मुझे छोटी किराना दुकान खोलनी है। किराया तय नहीं है। मेरे पास दो हजार रुपये हैं।",confidence:null,requires_readback_confirmation:true,provider_reported_languages:["hi-IN"],duration_ms:3000});
   }
   if(p.endsWith("/listen")){
    assert.equal(tts++,0);assert.equal(n,1);assert.equal(body.purpose,"listen_checked_reply");assert.equal(body.consent,true);assert.equal(body.text,turns[0].reply);
    const wav=Buffer.alloc(4844);wav.write("RIFF",0);wav.writeUInt32LE(wav.length-8,4);wav.write("WAVEfmt ",8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write("data",36);wav.writeUInt32LE(4800,40);wav.writeInt16LE(1,44);
    return reply({...common,text:body.text,status:"ready",model:"gemini-3.8-flash-lite-tts",duration_ms:which==="voice-tts-hold"?101:100,sample_rate_hz:24000,mime_type:"audio/wav",audio_base64:wav.toString("base64")});
   }
   if(p.endsWith("/revoke")){assert.equal(voiceRevokes++,0);assert.equal(body.purpose,"revoke_voice");assert.equal(body.confirmed,true);return reply({synthetic_session_id:run,scope,status:"revoked"})}
  }
  if(cashMode&&p===cashPath&&method==="POST"){
   assert(opened&&!closed);assert.equal(n,3);assert.equal(used,3);assert.equal(cash++,0);assert.equal(h[hRun],run);assert.equal(h["x-csrf-token"],csrf);assert.equal(h["x-sahayak-cash-case-id"],"plan1");assert.equal(h["x-sahayak-cash-snapshot-id"],"snap3");assert.equal(h["x-sahayak-cash-revision"],"3");assert.equal(h["x-sahayak-cash-as-of"],day);assert.equal(h["x-sahayak-cash-turn-id"],"turn3");assert.equal(h["x-sahayak-cash-confirmed"],"true");assert.deepEqual(body,cashBody);
   if(which==="cash-hide"||which==="cash-stop")await pending;
   if(which==="cash-owner")replacement=true;
   return {...reply(which==="cash-invalid"?{...cashResult,dated_cash:{...cashResult.dated_cash,ending_balance_paise:0}}:cashResult),headers:{"content-type":"application/json","cache-control":"no-store"}};
  }
  if(p===statusPath&&method==="GET"){
   assert.equal(h[hRun],opened?run:undefined);
   if(!u.search){preReads++;if(which==="denied"&&!opened)return reply({...state(),egress_consent_granted:false});if(which==="duplicate"&&!opened){const r=reply(state());return {...r,body:r.body.replace('"auth_mode":"cookie"','"auth_mode":"cookie","auth_mode":"cookie"')}}
    if(which==="changed-lease"&&opened||which==="close-mismatch"&&used>0)return reply({...state(),synthetic_session:{...state().synthetic_session,synthetic_session_id:other}});
    return reply(state())}
   assert.equal(u.search,"?case_id=plan1");boundReads++;return reply(which==="status-mismatch"?{...state(),total_tokens:1}:which==="cash-stale"&&cash?{...state(),synthetic_session:{...state().synthetic_session,synthetic_session_id:other}}:state());
  }
  if(p===sessionPath&&method==="POST"){assert.equal(begins++,0);assert.equal(h[hRun],undefined);assert.equal(h["x-csrf-token"],csrf);assert.deepEqual(body,{scenario_id:"kirana_hi_hinglish",ttl_seconds:900,max_attempts:3});opened=true;return reply(state(),201)}
  if(p===base+"/turn"&&method==="POST"){
   assert(opened&&!closed&&used<cap);assert.equal(h[hRun],run);assert.equal(h["x-csrf-token"],csrf);assert.deepEqual(body,{version:"founder-planner-ui-v1",locale:"hi",case_ref:n?ref(n):null,action:actions[n]});used++;
   if(which==="hide"||which==="stop")await pending;
   if(which==="provider-hold")return reply({error_code:"PLANNER_PROVIDER_UNAVAILABLE",status:"hold",retryable:true,state_mutated:false},503);
   n++;return reply(turns[n-1]);
  }
  if(p===base+"/cases/plan1"&&method==="GET"){assert.equal(h[hRun],run);detailReads++;return reply(which==="detail-mismatch"?{...detail(n),persisted_venture_id:A}:detail(n))}
  if(p===sessionPath&&method==="DELETE"){assert(opened&&!closed);assert.equal(h[hRun],run);assert.equal(h["x-csrf-token"],csrf);assert.equal(closes++,0);closed=true;return reply(state())}
  throw Error("unexpected route "+method+" "+p)
 }};
}
(async()=>{
 const {build}=await import("vite");
 Object.assign(process.env,{VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION:"true",VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE:voiceMode?"true":"false",VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE:"false",VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API:"false",VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE:"false",VITE_USE_COOKIE_SESSION:"true",VITE_API_BASE_URL:"",VITE_RENDER_AUTH_TEST:"true",VITE_RENDER_READ_ONLY_STAGING:"false",VITE_ENABLE_LOCAL_OPENING_VOICE:"false",VITE_ENABLE_LOCAL_DECISION_READ_ALOUD:"false",VITE_ENABLE_QA_INSPECTOR:"false"});
 if(!process.argv.includes("--reuse-build"))await build({root:cwd,mode:voiceMode?"private-planner-voice-proof":"private-planner-session-proof",configFile:path.join(cwd,"vite.config.ts"),build:{outDir:dist,emptyOutDir:true},logLevel:"warn"});
 else assert(fs.existsSync(path.join(dist,"index.html")),"Missing existing exact artifact");
 if(process.argv.includes("--build-only")){console.log("Private session build only; no provider or network request.");return}
 await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
 const b=await chromium.launch({channel:"chrome",headless:true}),proof=[];
 const lanes=cashMode?[["cash-ok",390],["cash-ok",320],["cash-unknown",390],["cash-stale",390],["cash-owner",390],["cash-hide",390],["cash-stop",390],["cash-invalid",390]]:voiceMode?[["voice-ok",390],["voice-ok",320],["voice-stt-hold",390],["voice-tts-hold",390],["voice-stop",390],["voice-owner-hold",390],["voice-revoke-draft",390],["voice-revoke-ended",320]]:[["ok",390],["ok",320],["ok",1440],["clamp",390],["denied",390],["duplicate",390],["changed-lease",390],["status-mismatch",390],["detail-mismatch",390],["provider-hold",390],["owner-switch",390],["hide",390],["stop",390],["close-mismatch",390],["expiry",390],["owner-switch-exit",390]],wanted=process.argv.find(a=>a.startsWith("--lane="))?.slice(7);
 try{for(const [which,width] of lanes.filter(([name])=>!wanted||wanted===name)){
  const context=await b.newContext({viewport:{width,height:844},serviceWorkers:"block"}),f=replay(which),denied=[],errors=[];
  try{
   await context.route("**/*",async route=>{const req=route.request(),u=new URL(req.url());try{if(u.origin!==origin)throw Error("External origin");if(u.pathname.startsWith("/v1/")||voiceMode&&u.pathname.startsWith("/private-fixture/planner-voice/"))return route.fulfill(await f.handle(req.method(),u,req.postDataJSON(),req.headers()));if(req.method()==="GET")return route.continue();throw Error("Unexpected non-read")}catch(e){if(["hide","stop"].includes(which)&&u.pathname.endsWith("/turn")||which==="voice-stop"&&u.pathname.endsWith("/transcribe")||["cash-hide","cash-stop"].includes(which)&&u.pathname===cashPath)return;denied.push(e.message);await route.abort()}});
   await context.addInitScript(({voiceMode})=>{const ops=[];Object.defineProperty(window,"__privateProofOps",{value:ops});for(const k of ["getUserMedia","getDisplayMedia"])if(navigator.mediaDevices?.[k])navigator.mediaDevices[k]=()=>{ops.push(k);throw Error("No media")};if(window.speechSynthesis)window.speechSynthesis.speak=()=>{ops.push("speak");throw Error("No speech")};const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){ops.push(String(k)+"="+String(v));return set.call(this,k,v)};if(voiceMode){window.__voicePlayback={play:0,pause:0,revoke:0};window.Audio=class{onended=null;onerror=null;play(){window.__voicePlayback.play++;window.__endVoicePlayback=()=>this.onended?.();return Promise.resolve()}pause(){window.__voicePlayback.pause++}removeAttribute(){}load(){}};const rev=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=url=>{window.__voicePlayback.revoke++;rev(url)}};},{voiceMode});
   const p=await context.newPage(),q=id=>p.getByTestId(id);p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(12000);
   await p.goto(origin+"/");await expect(q("language-start-screen")).toBeVisible();await q("start-select-hi").click();await expect(q("auth-test-sign-in")).toContainText("काल्पनिक किराना बातचीत");await q("auth-test-sign-in").click();await expect(q("auth-screen")).toBeVisible();await q("auth-phone-input").selectOption("0000000001");await q("auth-password-input").fill("offline-synthetic-only");await q("auth-submit-btn").click();await expect(q("private-session-open")).toBeVisible();assert.equal(f.counts.turns,0);assert.equal(f.counts.begins,0);assert.equal(f.counts.preReads,0);
   for(const id of ["cofounder-text-input","cofounder-speak-btn","planner-save-details","planner-edit-details","nav-business","nav-bill","bottom-nav","auth-test-task-menu","private-live-send"])await expect(q(id)).toHaveCount(0);
   await expect(q("private-session-proof")).toHaveCount(0);
   const box=await q("private-session-open").boundingBox();assert(box.height>=48&&box.y+box.height<=844);
   await p.evaluate(({voiceMode})=>{const n=document.createElement("p");n.textContent=voiceMode?"OFFLINE FIXTURE - NO PROVIDER OR ACTUAL SPEECH":"OFFLINE HTTP FIXTURE - NO PROVIDER CALL";n.style.cssText=(voiceMode?"position:fixed;top:0;left:0;right:0;pointer-events:none;margin:0;font-size:11px;":"position:sticky;top:0;")+"z-index:99;background:#fff3cd;color:#3a2d00;padding:8px;text-align:center;font-weight:bold";if(voiceMode)document.body.style.paddingTop="30px";document.body.prepend(n)},{voiceMode});
   if(which==="ok")await p.screenshot({path:path.join(output,"offline-"+width+"-01-open.png")});
   await q("private-session-open").click();
   if(["denied","duplicate"].includes(which)){await expect(q("private-session-held")).toBeVisible();assert.equal(f.counts.begins,0);assert.equal(f.counts.turns,0)}
   else{
    await expect(q("private-session-choice-0")).toHaveText(opening);await expect(q("private-session-send")).toBeDisabled();assert.equal(f.counts.begins,1);assert.equal(f.counts.turns,0);
    if(voiceMode){
     await expect(q("planner-voice-panel")).toHaveAttribute("data-voice-mode","private-synthetic-voice");await expect(q("planner-voice-recognize")).toBeVisible();await expect(q("private-voice-revoke")).toHaveCount(0);assert.equal(f.counts.stt,0);
     await q("planner-voice-recognize").click();await expect(q("planner-voice-go")).toBeDisabled();await q("planner-voice-consent").check();await q("planner-voice-go").click();
     if(which==="voice-stop"){await expect.poll(()=>f.counts.stt).toBe(1);await q("planner-voice-stop").click();f.release();await expect(q("private-voice-revoke-status")).toBeVisible();assert.equal(f.counts.voiceRevokes,1);assert.equal(f.counts.turns,0);await q("private-session-close").click();await expect(q("private-session-closed")).toBeVisible()}
     else if(which==="voice-owner-hold"){await expect(q("audience-gate").or(q("private-planner-unavailable"))).toBeVisible();assert.equal(f.counts.turns,0)}
     else if(which==="voice-stt-hold"){await expect(q("planner-voice-status")).toBeVisible();await expect(q("planner-voice-draft")).toHaveCount(0);assert.equal(f.counts.turns,0);await q("private-voice-revoke").click();await expect(q("private-voice-revoke-status")).toBeVisible();await expect(q("private-voice-revoke")).toHaveCount(0);assert.equal(f.counts.voiceRevokes,1);await q("private-session-close").click();await expect(q("private-session-closed")).toBeVisible()}
     else{
      await expect(q("planner-voice-draft")).toBeVisible();await expect(q("private-voice-recognition-proof")).toBeVisible();await expect(q("planner-voice-confirm")).toBeDisabled();assert.equal(f.counts.turns,0);
      await q("planner-voice-draft").fill(opening);await expect(q("planner-voice-confirm")).toBeEnabled();await p.screenshot({path:path.join(output,"offline-"+width+"-voice-review.png")});
      await q("planner-voice-confirm").click();assert.equal(f.counts.turns,0);await expect(q("private-voice-revoke")).toBeVisible();
      if(which==="voice-revoke-draft"){await q("private-voice-revoke").click();await expect(q("private-voice-revoke-status")).toBeVisible();await expect(q("private-voice-revoke")).toHaveCount(0);assert.equal(f.counts.voiceRevokes,1);assert.equal(f.counts.turns,0)}
      await expect(q("private-session-send")).toBeEnabled();await q("private-session-send").click();
     }
    }else{await q("private-session-choice-0").click();assert.equal(f.counts.turns,0);await expect(q("private-session-send")).toBeEnabled();await q("private-session-send").click();}
    if(voiceMode&&["voice-stop","voice-owner-hold","voice-stt-hold"].includes(which)){/* terminal voice-only path checked above */}
    else
    if(which==="hide"||which==="stop"){
     await expect.poll(()=>f.counts.turns).toBe(1);
     if(which==="hide"){await q("private-planner-hide").click();f.release();await expect(q("private-planner-unavailable")).toBeVisible()}
     else{await q("planner-stop").click();f.release();await expect(q("private-session-held")).toBeVisible();await q("private-session-close").click();await expect(q("private-session-closed")).toBeVisible()}
    }else if(which==="owner-switch"){await expect(q("audience-gate").or(q("private-planner-unavailable"))).toBeVisible()}
    else if(["changed-lease","status-mismatch","detail-mismatch","provider-hold"].includes(which)){await expect(q("private-session-held")).toBeVisible();await expect(q("private-session-proof")).toHaveCount(0);await expect(q("private-session-send")).toHaveCount(0);assert.equal(f.counts.turns,which==="changed-lease"?0:1)}
    else{
     await expect(q("planner-question")).toHaveText(turns[0].interaction.text);await expect(q("private-session-proof")).toBeVisible();assert.equal(f.counts.turns,1);
     if(voiceMode&&which==="voice-revoke-draft"){await expect(q("planner-voice-listen")).toHaveCount(0);await expect(q("private-voice-revoke")).toHaveCount(0);assert.equal(f.counts.tts,0)}
     else if(voiceMode){
      await expect(q("planner-voice-listen")).toBeVisible();assert.equal(f.counts.tts,0);await q("planner-voice-listen").click();await expect(q("planner-voice-exact-reply")).toHaveText(turns[0].reply);await q("planner-voice-consent").check();await q("planner-voice-go").click();assert.equal(f.counts.turns,1);
      if(which==="voice-tts-hold"){await expect(q("planner-voice-status")).toBeVisible();await expect(q("private-voice-playback-proof")).toHaveCount(0);assert.equal(await p.evaluate(()=>window.__voicePlayback.play),0);await q("private-voice-revoke").click();await expect(q("private-voice-revoke-status")).toBeVisible();await expect(q("private-voice-revoke")).toHaveCount(0);assert.equal(f.counts.voiceRevokes,1);await q("private-session-close").click();await expect(q("private-session-closed")).toBeVisible()}
      else{await expect(q("private-voice-playback-proof")).toBeVisible();assert.equal(await p.evaluate(()=>window.__voicePlayback.play),1);await p.screenshot({path:path.join(output,"offline-"+width+"-voice-listen.png")});if(which==="voice-revoke-ended"){await p.evaluate(()=>window.__endVoicePlayback());await expect(q("private-voice-revoke")).toBeVisible();assert.equal(f.counts.voiceRevokes,0);await q("private-voice-revoke").click()}else await q("planner-voice-stop").click();await expect(q("private-voice-revoke-status")).toBeVisible();await expect(q("private-voice-revoke")).toHaveCount(0);assert.equal(f.counts.voiceRevokes,1);assert.deepEqual(await p.evaluate(()=>window.__voicePlayback),{play:1,pause:1,revoke:1});assert.equal(f.counts.turns,1)}
     }
     if(which==="voice-tts-hold"){/* terminal voice lane */}
     else if(which==="owner-switch-exit"){f.switchOwner();await q("private-planner-exit").click();await expect(q("audience-gate").or(q("private-planner-unavailable"))).toBeVisible();assert.equal(f.counts.turns,1);assert.equal(f.counts.closes,0);await expect(q("private-session-proof")).toHaveCount(0)}
     else if(which==="expiry"){await p.evaluate(()=>{const now=performance.now.bind(performance);Object.defineProperty(performance,"now",{value:()=>now()+901000})});await expect(q("private-session-held")).toBeVisible();await expect(q("private-session-proof")).toHaveCount(0);await expect(q("private-session-send")).toHaveCount(0);assert.equal(f.counts.turns,1);await q("private-session-close").click();await expect(q("private-session-closed")).toBeVisible();assert.equal(f.counts.closes,1)}
     else if(which==="clamp"){await expect(q("private-session-budget")).toBeVisible();await expect(q("private-session-send")).toHaveCount(0)}
     else if(which==="close-mismatch"){await q("private-session-close").click();await expect(q("private-session-close-unconfirmed")).toBeVisible();assert.equal(f.counts.closes,0)}
     else{
      await expect(q("private-session-choice-0")).toHaveText(followups[0]);await expect(q("private-session-send")).toBeDisabled();
      await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(output,"offline-"+width+"-02-question.png")});
      await q("private-session-choice-0").click();assert.equal(f.counts.turns,1);await p.evaluate(()=>scrollTo(0,0));const sendBox=await q("private-session-send").boundingBox();assert(sendBox.height>=48&&(voiceMode||sendBox.y+sendBox.height<=844),"Question Send must be reachable in first viewport after choice");await p.screenshot({path:path.join(output,"offline-"+width+"-02-selected.png")});await q("private-session-send").click();await expect(q("planner-hypothesis")).toHaveCount(2);await expect(q("private-session-send")).toBeDisabled();assert.equal(f.counts.turns,2);
      await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(output,"offline-"+width+"-03-options.png")});
      await q("private-session-consider-o1").click();assert.equal(f.counts.turns,2);await p.evaluate(()=>scrollTo(0,0));const considerBox=await q("private-session-send").boundingBox();assert(considerBox.height>=48&&(voiceMode||considerBox.y+considerBox.height<=844),"Option Send must be reachable");await q("private-session-send").click();await expect(q("planner-next-task")).toContainText(turns[2].interaction.task.title);await expect(q("private-session-budget")).toBeVisible();await expect(q("private-session-send")).toHaveCount(0);assert.equal(f.counts.turns,3);await expect(q("private-session-roadmap")).toBeVisible();await expect(q("planner-roadmap-count")).toContainText("0/12");assert.equal(await q("planner-roadmap-map").locator(".planner-map-segments i").count(),12);assert.equal(await q("planner-roadmap-map").locator('[data-status="reviewed"]').count(),0);await expect(q("private-session-roadmap-unreviewed")).toContainText("अभी आपने");await expect(q("private-session-roadmap-step").first()).not.toBeVisible();await q("private-session-roadmap-details").click();await expect(q("private-session-roadmap-step")).toHaveCount(12);await expect(q("private-session-roadmap-step").nth(2)).toContainText("इसकी अभी पुष्टि नहीं है।");await expect(q("private-session-roadmap-step").nth(2)).toContainText("दुकान की जगह");await q("private-session-roadmap-details").click();
      await q("private-session-proof").locator("summary").click();await expect(q("private-session-proof")).toContainText("4539 tokens");await q("private-session-proof").locator("summary").click();
      await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:path.join(output,"offline-"+width+"-04-task.png")});
      assert.equal(f.counts.boundReads,3);assert.equal(f.counts.detailReads,3);
      if(aggregateMode){await expect(p.getByText(aggregateDraft.value,{exact:true})).toHaveCount(0);for(const id of ["planner-save-details","planner-edit-details","planner-cash-preview"])await expect(q(id)).toHaveCount(0)}
      if(cashMode){
       await expect(q("planner-cash-details")).toBeVisible();await q("planner-cash-details").click();await expect(q("planner-cash-opening")).toHaveValue("");await expect(q("planner-cash-date-0")).toHaveValue("");await expect(q("planner-cash-amount-0")).toHaveValue("");assert.equal(f.counts.cash,0);
       await q("planner-cash-review").click();await expect(q("planner-cash-error")).toBeVisible();assert.equal(f.counts.cash,0);
       if(which!=="cash-unknown"){
        await q("planner-cash-opening").fill("2000");await q("planner-cash-date-0").fill(dateAt(1));await q("planner-cash-amount-0").fill("1800");await q("planner-cash-add").click();await q("planner-cash-date-1").fill(dateAt(2));await q("planner-cash-amount-1").fill("700");await q("planner-cash-add-expected").click();await q("planner-cash-expected-date-0").fill(dateAt(4));await q("planner-cash-expected-amount-0").fill("900");
        await q("planner-cash-review").click();await expect(q("planner-cash-review-opening")).toContainText("₹2,000.00");await expect(q("planner-cash-expected-reviewed")).toContainText("₹900.00");await expect(q("planner-cash-check")).toBeDisabled();assert.equal(f.counts.cash,0);await q("planner-cash-confirm").check();await expect(q("planner-cash-check")).toBeEnabled();await q("planner-cash-check").click();await expect.poll(()=>f.counts.cash).toBe(1);assert.equal(f.counts.turns,3);
        if(which==="cash-hide"){await q("private-planner-hide").click();f.release();await expect(q("private-planner-unavailable")).toBeVisible();await expect(q("planner-cash-result")).toHaveCount(0)}
        else if(which==="cash-owner"){await expect(q("audience-gate").or(q("private-planner-unavailable"))).toBeVisible();await expect(q("planner-cash-result")).toHaveCount(0)}
        else if(which==="cash-stale"){await expect(q("private-session-held")).toBeVisible();await expect(q("planner-cash-result")).toHaveCount(0)}
        else if(which==="cash-stop"){await q("planner-cash-stop").click();f.release();await expect(q("private-cash-limit")).toBeVisible();await expect(q("planner-cash-result")).toHaveCount(0)}
        else if(which==="cash-invalid"){await expect(q("private-cash-limit")).toBeVisible();await expect(q("planner-cash-result")).toHaveCount(0)}
        else{await expect(q("planner-cash-first-gap")).toHaveText("₹500.00");await expect(q("planner-cash-first-gap").locator(".. ".trim()).locator("time")).toHaveAttribute("datetime",dateAt(2));await expect(q("planner-cash-peak-gap")).toHaveText("₹500.00");await expect(q("planner-cash-ending")).toHaveText("−₹500.00");await expect(q("planner-cash-result")).toBeVisible();await expect(q("planner-cash-expected-reviewed")).toContainText("₹900.00");await expect(q("planner-cash-attach")).toHaveCount(0);await q("planner-cash-result").scrollIntoViewIfNeeded();await p.screenshot({path:path.join(output,"offline-"+width+"-cash-result.png")});await expect(q("planner-cash-correct")).toContainText("यह नतीजा हटाएँ");await q("planner-cash-correct").click();await expect(q("private-cash-limit")).toBeVisible();await expect(q("planner-cash-result")).toHaveCount(0);await q("planner-cash-details").click();await q("planner-cash-details").click();await expect(q("private-cash-limit")).toBeVisible();await expect(q("planner-cash-check")).toHaveCount(0);assert.equal(f.counts.boundReads,5);assert.equal(f.counts.detailReads,5)}
        assert.equal(f.counts.cash,1);assert.equal(f.counts.turns,3);
       }else{assert.equal(f.counts.cash,0);await expect(q("planner-cash-result")).toHaveCount(0)}
      }
     }
     if(which==="ok"||which==="clamp"||["voice-ok","voice-revoke-draft","voice-revoke-ended"].includes(which)||cashMode&&!["cash-hide","cash-owner"].includes(which)){await q("private-session-close").click();await expect(q("private-session-closed")).toBeVisible();assert.equal(f.counts.closes,1);await expect(q("private-session-proof")).toHaveCount(0);await expect(q("planner-current-turn")).toHaveCount(0);await expect(q("private-session-roadmap")).toHaveCount(0);await expect(q("planner-cash-tool")).toHaveCount(0);await p.screenshot({path:path.join(output,"offline-"+width+"-05-closed.png")})}
    }
   }
   await expect(q("private-session-open")).toHaveCount(0);await expect(q("planner-retry")).toHaveCount(0);await expect(q("planner-reload-case")).toHaveCount(0);await expect(q("cofounder-text-input")).toHaveCount(0);
   assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert.deepEqual(denied,[]);assert.deepEqual(errors,[]);const ops=await p.evaluate(()=>window.__privateProofOps);assert(!ops.some(x=>["getUserMedia","getDisplayMedia","speak"].includes(x)||[opening,...followups,...turns.map(t=>t.reply),"बाकी भुगतान 1","\"opening_cash_paise\":200000"].some(text=>x.includes(text))));
   proof.push({which,width,...f.counts,offlineOnly:true});
  }finally{f.release();await context.close()}
 }}finally{await b.close();await new Promise(r=>server.close(r))}
 assert.deepEqual(staticFailures,[]);fs.writeFileSync(path.join(output,wanted?"results-"+wanted+".json":"results.json"),JSON.stringify(proof,null,2));console.log(JSON.stringify({mode:"offline_http_fixture_no_actual_provider",proof,screenshots:output},null,2));
})().catch(e=>{console.error("Private session offline UI proof held:",e.message);process.exitCode=1});
