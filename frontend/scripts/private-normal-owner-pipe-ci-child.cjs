/* Dedicated CI mock/provider-off only. Never actual. */
"use strict";
const assert=require("node:assert/strict");
const {makePipe,runPrivateOwnerBrowser}=require("./private-normal-owner-react-relay.cjs");
const pipe=makePipe();
(async()=>{
 assert.equal(process.env.SAHAYAK_RUN_PRIVATE_OWNER_PIPE_CI,"1");
 const init=await pipe.read();
 assert(["mock","provider-off"].includes(init.mode));
 assert.deepEqual(Object.keys(init).sort(),["dist","mode","password","record","root"].sort());
 await runPrivateOwnerBrowser({...init,pipe});
})().catch(e=>{const frames=String(e?.stack||"").match(/private-normal-owner-react-relay\.cjs:\d+:\d+/g)||[];console.error("Private pipe child HOLD frames="+frames.slice(0,4).join(","));process.exitCode=1;}).finally(()=>pipe.close());
