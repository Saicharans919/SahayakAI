// Captures only synthetic local screens, not the user's browser profile.
const {chromium}=require('../../../frontend/node_modules/playwright');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});try{
 const dir=path.join(__dirname,'evidence');fs.mkdirSync(dir,{recursive:true});
 for(const v of ['a','b','c'])for(const [w,h] of [[360,800],[1440,900]]){
 const ctx=await browser.newContext({viewport:{width:w,height:h},deviceScaleFactor:1,reducedMotion:'reduce'}),p=await ctx.newPage();
 await p.goto(pathToFileURL(path.join(__dirname,'index.html')).href+'?v='+v+'&lang=te');
 await p.locator('h1').waitFor();await p.evaluate(()=>document.fonts.ready);
 await p.screenshot({path:path.join(dir,'home-'+v+'-'+w+'.png')});
 await ctx.close();}
 console.log('Six Telugu synthetic rendered entry screens; Chrome '+browser.version());
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
