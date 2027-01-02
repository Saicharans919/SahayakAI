// Recording-only harness: genuine Chromium painted frames from the verified app.
// No login or logout frames, no provider credentials, no model calls.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {createHash}=require("node:crypto"),{performance}=require("node:perf_hooks");
const SHA=/^[a-f0-9]{40}$/;
const limit=25_000_000;
class ConnectedCapture {
 constructor({page,origin,canaries,dir,metadata}){
  this.page=page;this.origin=origin;this.canaries=canaries;this.dir=dir;this.metadata=metadata;
  this.clips={founder:{frames:[],marks:[],total:0,bytes:0},operations:{frames:[],marks:[],total:0,bytes:0}};this.invalid=false;
  assert(Object.values(metadata).every(x=>SHA.test(x)));
  assert(!fs.existsSync(dir));fs.mkdirSync(dir,{recursive:true,mode:0o700});
 }
 async safe(){
  const p=this.page;
  if(!p.url().startsWith(this.origin+"/")||await p.getByTestId("auth-screen").isVisible())return false;
  const state=await p.locator("body").evaluate(b=>({text:b.innerText,inputs:[...b.querySelectorAll("input,textarea")].filter(e=>e.getClientRects().length).map(e=>({type:e.type,value:e.value}))}));
  return !state.inputs.some(i=>["tel","password"].includes(i.type))&&!this.canaries.some(c=>state.text.includes(c)||state.inputs.some(i=>i.value.includes(c)));
 }
 async begin(name,caption){
  assert(!this.cdp&&!this.invalid&&await this.safe());
  const clip=this.clips[name];assert(clip);
  this.active=clip;this.activeName=name;this.started=performance.now();
  const cdp=await this.page.context().newCDPSession(this.page);this.cdp=cdp;
  cdp.on("Page.screencastFrame",e=>{
   void cdp.send("Page.screencastFrameAck",{sessionId:e.sessionId}).catch(()=>{if(this.cdp===cdp)this.invalid=true;});
   if(this.cdp!==cdp||this.invalid)return;
   try{
    const data=Buffer.from(e.data,"base64");
    assert(data[0]===255&&data[1]===216);clip.bytes+=data.length;
    assert(clip.frames.length<3000&&clip.bytes<60_000_000);
    clip.frames.push({base64:e.data,ms:clip.total+performance.now()-this.started});
   }catch{this.invalid=true;}
  });
  await cdp.send("Page.startScreencast",{format:"jpeg",quality:86,maxWidth:780,maxHeight:1688,everyNthFrame:2});
  this.monitor=setInterval(()=>{if(this.cdp===cdp)void this.safe().then(ok=>{if(this.cdp===cdp&&!ok)this.invalid=true;}).catch(()=>{if(this.cdp===cdp)this.invalid=true;});},200);
  await this.mark(caption,undefined,1000);
 }
 async mark(label,id,ms=1800){
  assert(this.cdp&&!this.invalid&&await this.safe());
  if(id){const element=this.page.getByTestId(id).first();if(await element.isVisible())await element.scrollIntoViewIfNeeded();}
  this.active.marks.push({label,elapsed_ms:Math.round(this.active.total+performance.now()-this.started)});
  await this.page.waitForTimeout(ms);
  assert(!this.invalid&&await this.safe());
 }
 async pause(){
  if(!this.cdp)return;
  assert(!this.invalid&&await this.safe());
  const cdp=this.cdp;this.cdp=undefined;clearInterval(this.monitor);this.active.total+=performance.now()-this.started;
  await cdp.send("Page.stopScreencast");await cdp.detach();
 }
 async abort(){
  if(!this.cdp)return;
  const cdp=this.cdp;this.cdp=undefined;clearInterval(this.monitor);
  await cdp.send("Page.stopScreencast").catch(()=>{});await cdp.detach().catch(()=>{});
 }
 async finish(proof){
  await this.pause();assert(!this.invalid);
  const browser=this.page.context().browser();assert(browser);
  const files=[];
  for(const [name,clip] of Object.entries(this.clips)){
   assert(clip.frames.length>=10&&clip.total>=8000&&clip.total<180000&&clip.marks.length>=4);
   const ctx=await browser.newContext({serviceWorkers:"block"});
   try{
    await ctx.route("**/*",r=>r.abort("blockedbyclient"));await ctx.routeWebSocket("**/*",ws=>ws.close());
    const blank=await ctx.newPage();await blank.setContent("<!doctype html><canvas id='recording'></canvas>");
    // File contents are genuine decoded Chromium frames, stored in a new
    // empty context which has no owner cookies or network access.
    for(const f of clip.frames){
     await blank.evaluate(async f=>{const image=new Image();image.src="data:image/jpeg;base64,"+f.base64;await image.decode();(window.framesActual??=[]).push({image,ms:f.ms});},f);
    }
    const result=await blank.evaluate(async ({name,end,marks})=>{
     const frames=window.framesActual,c=document.getElementById("recording"),g=c.getContext("2d");
     c.width=720;c.height=Math.round((720*frames[0].image.height/frames[0].image.width)/2)*2+120;
     const mime="video/webm;codecs=vp8";if(!MediaRecorder.isTypeSupported(mime))throw Error("codec");
     const stream=c.captureStream(20),rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:1_400_000}),chunks=[];
     rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
     const stopped=new Promise((ok,fail)=>{rec.onstop=ok;rec.onerror=()=>fail(Error("encoder"))});
     let index=0,mark=0;
     const draw=elapsed=>{
      while(index+1<frames.length&&frames[index+1].ms<=elapsed)index++;
      while(mark+1<marks.length&&marks[mark+1].elapsed_ms<=elapsed)mark++;
      g.fillStyle="#172135";g.fillRect(0,0,c.width,c.height);
      const image=frames[index].image,available=c.height-120,scale=Math.min(c.width/image.width,available/image.height);
      g.drawImage(image,(c.width-image.width*scale)/2,(available-image.height*scale)/2,image.width*scale,image.height*scale);
      g.fillStyle="#fff";g.textAlign="center";g.font="bold 23px sans-serif";
      g.fillText(marks[mark].label,360,c.height-92,696);
      g.font="20px sans-serif";g.fillText(name==="founder"?"1. Business idea and reviewed plan":"2. Same business: everyday work",360,c.height-62);
      g.fillText("Actual app and database | injected mock AI",360,c.height-36);
      g.font="17px sans-serif";g.fillText("Synthetic test records | login omitted | no real money",360,c.height-12,696);
     };
     draw(0);rec.start(500);const started=performance.now();
     for(let i=0;i<Math.ceil(end/50);i++){const wait=i*50-(performance.now()-started);if(wait>0)await new Promise(r=>setTimeout(r,wait));draw(Math.min(end,performance.now()-started));}
     const delay=end-(performance.now()-started);if(delay>0)await new Promise(r=>setTimeout(r,delay));
     rec.stop();await stopped;stream.getTracks().forEach(t=>t.stop());
     const blob=new Blob(chunks,{type:"video/webm"});if(!blob.size||blob.size>=25_000_000)throw Error("size");
     const data=await new Promise((ok,fail)=>{const reader=new FileReader();reader.onload=()=>ok(String(reader.result).split(",")[1]);reader.onerror=fail;reader.readAsDataURL(blob);});
     return {data,seconds:(performance.now()-started)/1000};
    },{name,end:clip.total,marks:clip.marks});
    const bytes=Buffer.from(result.data,"base64");
    assert(bytes.length>0&&bytes.length<limit&&bytes.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])));
    const filename=name+".webm";fs.writeFileSync(path.join(this.dir,filename),bytes,{mode:0o600,flag:"wx"});
    files.push({filename,bytes:bytes.length,seconds:result.seconds,sha256:createHash("sha256").update(bytes).digest("hex"),timeline:clip.marks});
   }finally{await ctx.close();}
  }
  const manifest={format:"connected-normal-owner-recording-v1",...this.metadata,
   actual_app:true,actual_database:"disposable PG16",provider:"injected mock gateway only",live_ai_claim:false,
   credential_frames:false,synthetic_records:true,real_money:false,login_omitted:true,
   proof,files,privacy_review:"pending visual inspection after download"};
  fs.writeFileSync(path.join(this.dir,"capture-manifest.json"),JSON.stringify(manifest,null,2)+"\n",{mode:0o600,flag:"wx"});
 }
}
module.exports={ConnectedCapture};
