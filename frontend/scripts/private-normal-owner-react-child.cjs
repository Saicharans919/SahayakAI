/* Private local operator child: provider-off or explicitly requested actual. No provider client. */
"use strict";
const assert=require("node:assert/strict");
const {makePipe,runPrivateOwnerBrowser}=require("./private-normal-owner-react-relay.cjs");
const pipe=makePipe();
(async()=>{
 assert.equal(process.env.SAHAYAK_PRIVATE_RELAY_CHILD,"1");
 assert(!Object.keys(process.env).some(k=>/API_KEY|DATABASE_URL|JWT_SECRET|GITHUB_TOKEN/.test(k)));
 const init=await pipe.read();
 assert(["provider-off","actual"].includes(init.mode));
 assert.deepEqual(Object.keys(init).sort(),["dist","mode","password","record","root"].sort());
 await runPrivateOwnerBrowser({...init,pipe});
})().catch(()=>{console.error("HELD private owner React child");process.exitCode=1}).finally(()=>pipe.close());
