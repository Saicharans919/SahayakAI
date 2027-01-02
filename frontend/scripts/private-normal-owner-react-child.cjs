/* Provider-off check entry only. No actual or mock-provider execution here. */
"use strict";
const assert=require("node:assert/strict");
const {makePipe,runPrivateOwnerBrowser}=require("./private-normal-owner-react-relay.cjs");
const pipe=makePipe();
(async()=>{
 const init=await pipe.read();
 assert.equal(init.mode,"provider-off");
 assert.deepEqual(Object.keys(init).sort(),["dist","mode","password","record","root"].sort());
 await runPrivateOwnerBrowser({...init,pipe});
})().catch(()=>{console.error("HELD private provider-off child");process.exitCode=1}).finally(()=>pipe.close());
