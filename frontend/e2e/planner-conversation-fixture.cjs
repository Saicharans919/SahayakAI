// Synthetic-only actual workspace presentation proof. No backend route, live
// model, account data, persistence or permanent app entry is created.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright"),{expect}=require("@playwright/test");
const cwd=process.cwd();assert(fs.existsSync(path.join(cwd,"src/screens/CoFounderWorkspace.tsx")));
fs.mkdirSync(path.join(cwd,"test-results"),{recursive:true});
const root=fs.mkdtempSync(path.join(cwd,"test-results","planner-ui-fixture-")),dist=path.join(root,"dist");
const rel=name=>path.relative(root,path.join(cwd,"src",name)).split(path.sep).join("/");
fs.writeFileSync(path.join(root,"index.html"),'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic planner fixture</title><div id="root"></div><script type="module" src="./fixture.tsx"></script>');
const copy={en:{reply:"Let's understand what work you know before choosing a business.",q:"What work can you do well?",a:"I know sewing",questionNext:"What kind of sewing do you know?",h1:"Alter and repair clothes",r1:"Uses the skill you reported.",h2:"Teach basic sewing",r2:"A second possible way to use that skill.",u:"Demand, costs and prices still need a local check.",task:"Check a possible workspace",reason:"Find out if there is enough space and the needed equipment before spending."},te:{reply:"వ్యాపారం ఎంచుకునే ముందు మీకు వచ్చిన పనిని తెలుసుకుందాం.",q:"మీకు ఏ పని బాగా వచ్చు?",a:"నాకు కుట్టు పని వచ్చు",questionNext:"ఏ కుట్టు పని మీకు వచ్చు?",h1:"బట్టలు సరిచేయడం",r1:"మీరు చెప్పిన పనికి సరిపోతుంది.",h2:"కుట్టు పని నేర్పడం",r2:"మీకు వచ్చిన పనితో మరో ఆలోచన.",u:"కొనేవారు ఉన్నారా, ఖర్చు ఎంత, ధర ఎంత ఇంకా చూడాలి.",task:"పని చేయడానికి చోటు చూడండి",reason:"ఖర్చు పెట్టే ముందు సరిపడా చోటు, కావాల్సిన సామాను ఉన్నాయో చూడండి."},hi:{reply:"कारोबार चुनने से पहले आपका काम समझते हैं।",q:"आपको कौन सा काम अच्छे से आता है?",a:"मुझे सिलाई आती है",questionNext:"किस तरह की सिलाई आती है?",h1:"कपड़े ठीक करना",r1:"आपके बताए हुनर से जुड़ा काम।",h2:"सिलाई सिखाना",r2:"उसी हुनर से जुड़ा एक और विकल्प।",u:"माँग, खर्च और भाव की स्थानीय जाँच बाकी है।",task:"काम के लिए जगह देखें",reason:"पैसे लगाने से पहले जगह और ज़रूरी सामान देखें।"}};
fs.writeFileSync(path.join(root,"fixture.tsx"),[
'import React,{useState} from "react";import {createRoot} from "react-dom/client";',
'import {CoFounderWorkspace} from '+JSON.stringify(rel("screens/CoFounderWorkspace.tsx"))+';',
'import {getTranslations} from '+JSON.stringify(rel("i18n/index.ts"))+';',
'import {EMPTY_COFOUNDER_STATE} from '+JSON.stringify(rel("app/coFounderStore.ts"))+';',
'import '+JSON.stringify(rel("styles/tokens.css"))+';',
'const copy='+JSON.stringify(copy)+';',
'const requested=new URLSearchParams(location.search).get("locale");const locale=requested==="te"||requested==="hi"?requested:"en";const w=copy[locale];',
'const observed:any[]=[];Object.defineProperty(window,"__plannerFixtureCalls",{value:observed});',
'const port={mode:"synthetic_fixture",owner_id:"a1000000-0000-4000-8000-000000000001",session_generation:1,isCurrent:()=>true,request:async(body:any,signal:AbortSignal)=>{if(signal.aborted)throw Error("aborted");observed.push(body);const n=observed.length;const evidence=n===2?[{id:"skill",status:"founder_reported",label:w.a,source_ref:null,checked_on:null}]:[];',
'const interaction=n===1?{kind:"question",id:"question-1",text:w.q}:n===2?{kind:"options",options:[{id:"repair",title:w.h1,reason:w.r1,evidence_refs:["skill"],unknowns:[w.u]},{id:"teach",title:w.h2,reason:w.r2,evidence_refs:[],unknowns:[w.u]}]}:n===3?{kind:"task",task:{id:"workspace",title:w.task,reason:w.reason,status:"blocked",evidence_refs:[],unknowns:[w.u]}}:{kind:"question",id:"question-2",text:w.questionNext};return {version:"founder-planner-ui-v1",turn_id:"turn-"+n,case_ref:{case_id:"fixture-case",snapshot_id:"snapshot-"+n,revision:n},locale,stage:n===1?"discover":n===2?"compare":"establish",reply:w.reply,evidence,unknowns:[w.u],interaction};}} as const;',
'function Fixture(){const [hidden,setHidden]=useState(false),noop=()=>{};return <><button type="button" data-testid="fixture-hide" onClick={()=>setHidden(x=>!x)}>Fixture hide</button><CoFounderWorkspace plannerFixture={port} t={getTranslations(locale)} language={locale} silentMode slowVoice={false} hideAmounts={hidden} authToken="__cookie_session__" practiceMode={false} authenticated businessCategory="custom" offeringName="" dailyHours={null} capitalFirewall={null} fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE} turns={[]} onTurnsChange={noop} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop}/></>}',
'createRoot(document.getElementById("root")!).render(<React.StrictMode><Fixture/></React.StrictMode>);'
].join("\n"));
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".svg":"image/svg+xml",".woff":"font/woff",".woff2":"font/woff2"};
let origin;const violations=[];const server=http.createServer((req,res)=>{try{const u=new URL(req.url,origin),p=path.resolve(dist,"."+decodeURIComponent(u.pathname==="/" ? "/index.html":u.pathname));if(req.method!=="GET"||!p.startsWith(dist+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile()){violations.push(req.method+" "+u.pathname);res.writeHead(403).end();return;}res.writeHead(200,{"content-type":types[path.extname(p)]||"application/octet-stream","cache-control":"no-store"});fs.createReadStream(p).pipe(res)}catch{res.writeHead(403).end()}});
(async()=>{const {build}=await import("vite"),{default:react}=await import("@vitejs/plugin-react");await build({root,configFile:false,envDir:root,plugins:[react()],define:{"import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE":JSON.stringify("true"),"import.meta.env.VITE_API_BASE_URL":JSON.stringify("http://127.0.0.1:1")},build:{outDir:dist,emptyOutDir:false},logLevel:"warn"});
await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;let b;
try{b=await chromium.launch({headless:true,...(process.platform==="win32"?{channel:"chrome"}:{})});const proof=[];
for(const locale of ["en","te","hi"]){
 const c=await b.newContext({serviceWorkers:"block",viewport:{width:locale==="te"?320:390,height:844}});
 try{const requests=[],errors=[];
 await c.route("**/*",route=>{const req=route.request(),u=new URL(req.url());if(u.origin===origin&&(u.pathname==="/"||u.pathname.startsWith("/assets/"))&&req.method()==="GET")return route.continue();requests.push(req.method()+" "+u.origin+u.pathname);return route.abort()});
 await c.addInitScript(()=>{const ops=[];Object.defineProperty(window,"__plannerUnexpected",{value:ops});for(const k of ["getItem","setItem","removeItem","clear"]){const f=Storage.prototype[k];Storage.prototype[k]=function(...args){ops.push("storage."+k);return f.apply(this,args)}};const deny=(o,k)=>{if(o&&typeof o[k]==="function")o[k]=()=>{ops.push(k);throw Error("Synthetic fixture disallows "+k)}};deny(window,"fetch");deny(indexedDB,"open");deny(indexedDB,"deleteDatabase");deny(navigator.mediaDevices,"getUserMedia");deny(window.speechSynthesis,"speak");if(window.XMLHttpRequest)deny(XMLHttpRequest.prototype,"open");});
 const p=await c.newPage();p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(15000);
 await p.goto(origin+"/?locale="+locale);const q=id=>p.getByTestId(id);const w=copy[locale];
 const readable=async(ids)=>{for(const id of ids){const items=await q(id).all();for(const e of items){const r=await e.boundingBox();assert(r&&r.width>=200&&r.x>=0&&r.x+r.width<=p.viewportSize().width,"Unreadable "+id+" width/position");if(await e.evaluate(el=>el.tagName==="BUTTON"))assert(r.height>=48);}}};
 await expect(q("planner-fixture-notice")).toBeVisible();await expect(q("cofounder-text-input")).toBeVisible();
 await q("cofounder-text-input").fill(w.a);await q("cofounder-send-btn").click();await expect(q("planner-question")).toHaveText(w.q);await expect(q("planner-question")).toHaveCount(1);await expect(q("cofounder-bill-btn")).toHaveCount(0);await expect(q("cofounder-speak-btn")).toHaveCount(0);
 await readable(["planner-current-turn","planner-question","cofounder-text-input"]);await p.screenshot({path:path.join(root,locale+"-question.png"),fullPage:true});
 await q("cofounder-text-input").fill(w.a);await q("cofounder-send-btn").click();await expect(q("planner-hypothesis")).toHaveCount(2);await expect(q("cofounder-text-input")).toHaveCount(0);await expect(q("planner-options")).toHaveText(new RegExp(w.h1));assert.equal(await q("planner-evidence-details").evaluate(el=>el.parentElement.open),false);
 await readable(["planner-current-turn","planner-options","planner-hypothesis","planner-consider-repair","planner-consider-teach"]);await p.screenshot({path:path.join(root,locale+"-options.png"),fullPage:true});
 await q("planner-evidence-details").click();await expect(q("planner-evidence-details").locator("..")).toContainText(w.a);
 await q("planner-consider-repair").click();await expect(q("planner-next-task")).toContainText(w.task);await expect(q("planner-hypothesis")).toHaveCount(0);await expect(q("planner-review-task")).toHaveCount(1);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
 const calls=await p.evaluate(()=>window.__plannerFixtureCalls);assert.equal(calls.length,3);assert.equal(calls[0].case_ref,null);assert.deepEqual(calls[1].case_ref,{case_id:"fixture-case",snapshot_id:"snapshot-1",revision:1});assert.equal(calls[1].action.question_id,"question-1");assert.equal(calls[2].action.hypothesis_id,"repair");
 await readable(["planner-current-turn","planner-next-task","planner-review-task"]);await p.screenshot({path:path.join(root,locale+"-task.png"),fullPage:true});
 await q("fixture-hide").click();await expect(q("planner-hidden")).toBeVisible();await expect(q("planner-current-turn")).toHaveCount(0);await q("fixture-hide").click();await expect(q("cofounder-text-input")).toHaveValue("");await expect(q("planner-next-task")).toHaveCount(0);
 assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);assert.deepEqual(await p.evaluate(()=>window.__plannerUnexpected),[]);
 proof.push({locale,viewport:locale==="te"?320:390,questions:1,hypotheses:2,nextTask:1,synthetic:true,noExternalOrStorage:true});
 }finally{await c.close()}
}
assert.deepEqual(violations,[]);console.log(JSON.stringify({proof,violations,screenshots:root},null,2));
}finally{if(b)await b.close();await new Promise(r=>server.close(r))}})().catch(e=>{console.error(String(e));process.exitCode=1});
