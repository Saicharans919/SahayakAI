/* Actual Chrome mount of the reusable component, offline invented responses.
 * No App route, server, media capture, provider, actual spoken audio or storage.
 * Bundles in memory; separate ignored screenshots, never touches prior proof. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {build}=require("esbuild");
const {chromium}=require("@playwright/test");
const root=path.resolve(__dirname,"..");
const out=path.join(root,"node_modules",".planner-proof","voice-review-replay");
const rows={
 en:["Not ₹2000, ₹200. Expected, not received.","Not ₹2000, ₹250. Expected on 2026-12-30, not received.","Check your costs before buying."],
 te:["₹2000 కాదు ₹200. ఇంకా రాలేదు.","₹2000 కాదు ₹250. డిసెంబర్ 30న రావచ్చు, ఇంకా రాలేదు.","కొనే ముందు ఖర్చులు సరిచూడండి."],
 hi:["दो हज़ार नहीं, दो सौ रुपये। अभी मिले नहीं।","दो हज़ार नहीं, ढाई सौ रुपये। 30 दिसंबर को मिलने की उम्मीद है, अभी नहीं मिले।","खरीदने से पहले खर्च जाँचें।"]
};
(async()=>{
 const fixture=`
 import React,{useState} from "react";import{createRoot}from"react-dom/client";
 import{PlannerVoiceReview}from "./src/features/cofounder_context/PlannerVoiceReview";
 import "./src/styles/tokens.css";import "./src/styles/cofounder-v2.css";import "./src/features/cofounder_context/planner-conversation.css";
 const probe=window.proof={recognize:0,synthesize:0,handback:0,send:0,play:0,pause:0,revoke:0};
 const given=window.fixture;const scope={owner_id:"synthetic-owner-a",session_generation:1,approval_epoch:1,locale:given.locale,case_ref:{case_id:"synthetic-case",revision:2,snapshot_id:"synthetic-snapshot",as_of:"2026-12-29"},turn_id:"synthetic-turn",question_id:"synthetic-question"};
 const blob=()=>{const a=new ArrayBuffer(44+4800),v=new DataView(a),tag=(p,s)=>[...s].forEach((x,i)=>v.setUint8(p+i,x.charCodeAt(0)));tag(0,"RIFF");v.setUint32(4,a.byteLength-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,24000,true);v.setUint32(28,48000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,4800,true);v.setInt16(44,1,true);return new Blob([a],{type:"audio/wav"})};
 const revoke=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=s=>{probe.revoke++;revoke(s)};
 // A format-valid synthetic PCM fixture tests lifecycle only, never claims real speech.
 window.Audio=class{play(){probe.play++;return Promise.resolve()}pause(){probe.pause++}removeAttribute(){}load(){}};
 const port={mode:"synthetic_fixture",recognize:async(r,s)=>{probe.recognize++;return{scope:r.scope,clip_id:r.clip_id,status:"review",transcript:given.words[0],confidence:null,requires_readback_confirmation:true}},synthesize:async(r,s)=>{probe.synthesize++;return{scope:r.scope,text:r.text,status:"ready",audio:blob()}}};
 function Fixture(){const[draft,setDraft]=useState(null);return <main className="cf-workspace cf-planner"><PlannerVoiceReview scope={scope} port={port} allowed visible isCurrent={()=>true} sanitize={s=>s.normalize("NFKC")} checkedReply={given.words[2]} onReviewedDraft={d=>{probe.handback++;setDraft(d)}}/>{draft&&<><output data-testid="parent-draft">{draft.text}</output><button data-testid="separate-send" onClick={()=>probe.send++}>Separate fixture send</button></>}</main>}
 createRoot(document.getElementById("root")).render(<Fixture/>);
 `;
 const bundle=await build({stdin:{contents:fixture,resolveDir:root,loader:"tsx"},bundle:true,write:false,outdir:out,jsx:"automatic",platform:"browser",define:{"process.env.NODE_ENV":"\"production\""},logLevel:"silent"});
 const script=bundle.outputFiles.find(f=>f.path.endsWith(".js")).text,css=bundle.outputFiles.find(f=>f.path.endsWith(".css")).text;
 fs.mkdirSync(out,{recursive:true});
 const b=await chromium.launch({headless:true,...(process.platform==="win32"?{channel:"chrome"}:{})});
 const results=[];
 try{for(const [locale,width] of [["en",390],["te",320],["hi",390],["en",1440]]){
  const c=await b.newContext({viewport:{width,height:844},serviceWorkers:"block"}),p=await c.newPage(),blocked=[],errors=[];
  await c.route("**/*",route=>{blocked.push(new URL(route.request().url()).protocol);return route.abort()});
  p.on("pageerror",e=>errors.push(String(e)));
  await p.setContent('<!doctype html><html lang="'+locale+'"><body><div id="root"></div></body></html>');
  await p.evaluate(given=>{window.fixture=given;window.forbidden=[];const deny=kind=>{window.forbidden.push(kind);throw Error("unexpected "+kind)};window.fetch=()=>deny("fetch");window.XMLHttpRequest=class{constructor(){deny("xhr")}};Storage.prototype.setItem=()=>deny("storage");Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:()=>deny("media capture")}});Object.defineProperty(window,"speechSynthesis",{value:{speak:()=>deny("speech")}});},{locale,words:rows[locale]});
  await p.addStyleTag({content:css+"\nbody{margin:0;padding:16px;font-family:system-ui,sans-serif;background:var(--surface);color:var(--ink)}main{margin:auto}"});
  await p.addScriptTag({content:script});
  const loc=id=>p.getByTestId("planner-voice-"+id),counts=()=>p.evaluate(()=>window.proof);
  await loc("panel").waitFor();assert.equal(await loc("panel").getAttribute("data-live-voice-available"),"false");assert.equal((await counts()).play,0);
  await loc("recognize").click();assert.equal(await loc("go").isDisabled(),true);await loc("consent").check();await loc("go").click();
  await loc("draft").waitFor();assert.equal(await loc("draft").inputValue(),rows[locale][0]);assert.equal((await counts()).handback,0);
  await loc("draft").fill(rows[locale][1]);assert.equal(await loc("confirm").isEnabled(),true);
  const bounds=await p.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,controls:[...document.querySelectorAll(".planner-voice-review button,.planner-voice-review textarea")].map(el=>{const r=el.getBoundingClientRect();return {height:r.height,left:r.left,right:r.right,bottom:r.bottom}})}));
  assert.ok(bounds.scroll<=bounds.width);assert.ok(bounds.controls.every(r=>r.height>=48&&r.left>=0&&r.right<=width));
  assert.ok((await loc("confirm").boundingBox()).y+(await loc("confirm").boundingBox()).height<=844);
  await p.screenshot({path:path.join(out,locale+"-"+width+"-review.png")});
  await loc("confirm").click();assert.equal(await p.getByTestId("parent-draft").innerText(),rows[locale][1]);assert.equal((await counts()).send,0);
  await p.getByTestId("separate-send").click();await loc("listen").click();assert.equal(await loc("exact-reply").innerText(),rows[locale][2]);assert.equal((await counts()).play,0);
  await loc("consent").check();await loc("go").click();await loc("stop").waitFor();
  await p.waitForFunction(()=>window.proof.play===1);await loc("stop").click();
  assert.deepEqual(await counts(),{recognize:1,synthesize:1,handback:1,send:1,play:1,pause:1,revoke:1});
  assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);assert.deepEqual(await p.evaluate(()=>window.forbidden),[]);results.push({locale,width,controls:bounds.controls.length,fixtureOnly:true});await c.close();
 }}finally{await b.close()}
 fs.writeFileSync(path.join(out,"results.json"),JSON.stringify(results,null,2));
 console.log(JSON.stringify({passed:results.length,scope:"isolated mounted synthetic fixture; no live voice",results}));
})().catch(e=>{console.error(e);process.exitCode=1});
