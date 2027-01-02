// Run from frontend, separate from the normal guided-browser matrix.
// Build an explicitly synthetic g2 guest artifact; no backend or provider.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), http = require("node:http");
const { chromium } = require("playwright"), { expect } = require("@playwright/test");

const cwd = process.cwd();
assert(fs.existsSync(path.join(cwd, "src/BlueprintApp.tsx")), "Run from frontend");
assert(process.argv.length===2); assert.equal(process.env.GITHUB_ACTIONS,'true'); assert.equal(process.env.GITHUB_WORKFLOW,'Opt-in actual founder guided review'); assert.equal(process.env.GITHUB_REF,'refs/heads/capture/jan2-founder-review-'+process.env.GITHUB_SHA);
const cache = path.join(cwd, "node_modules/.cache");
fs.mkdirSync(cache, { recursive: true });
const scratch = fs.mkdtempSync(path.join(cache, "buyer-reply-g2-")), dist = path.join(scratch, "dist");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json", ".woff": "font/woff", ".woff2": "font/woff2" };
const staticAsset = p => /^\/assets\/[\w.%-]+\.(js|css|woff2?|svg|png|webp|jpg|ico)$/i.test(p)
  || ["/", "/index.html", "/icon.svg", "/favicon.ico", "/manifest.webmanifest", "/registerSW.js", "/sw.js"].includes(p)
  || /^\/workbox-[\w-]+\.js$/.test(p);
const blocked = [];
let origin, server, browser;

async function run() {
  // A dedicated process + empty env directory prevents repository .env
  // values or the surrounding ordinary CI profile enabling a model path.
  for (const key of Object.keys(process.env)) if (key.startsWith("VITE_")) delete process.env[key];
  Object.assign(process.env, {
    VITE_RENDER_AUTH_TEST: "true", VITE_RENDER_READ_ONLY_STAGING: "false",
    VITE_USE_COOKIE_SESSION: "true", VITE_API_BASE_URL: "", VITE_ENABLE_ORDER_LEDGER_UI: "true",
    VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API: "false", VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE: "false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE: "false", VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION: "false",
    VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE: "false", VITE_ENABLE_LOCAL_OPENING_VOICE: "false",
    VITE_ENABLE_LOCAL_DECISION_READ_ALOUD: "false", VITE_ENABLE_QA_INSPECTOR: "false",
  });
  const { build } = await import("vite");
  await build({ root: cwd, configFile: path.join(cwd, "vite.config.ts"), envDir: scratch, mode: "production",
    build: { outDir: dist, emptyOutDir: true }, logLevel: "warn" });
  assert(fs.existsSync(path.join(dist, "index.html")));
  if (process.argv[2] === "--build-only") {
    console.log("Isolated g2 guest build passed; no browser checks run.");
    return;
  }

  server = http.createServer((req, res) => {
    try {
      const url = new URL(req.url, origin), file = path.resolve(dist, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
      if (req.method !== "GET" || url.search || !staticAsset(url.pathname) || !file.startsWith(dist + path.sep)) {
        blocked.push(req.method + " " + url.pathname); res.writeHead(403).end(); return;
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
      res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      fs.createReadStream(file).pipe(res);
    } catch { res.writeHead(400).end(); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  origin = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({ headless: true, args: [
    "--disable-background-networking", "--disable-component-update",
    "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
    "--proxy-server=http://127.0.0.1:1", "--proxy-bypass-list=127.0.0.1",
  ] });


  const context = await browser.newContext({ serviceWorkers:"block",viewport:{width:390,height:844} });
  try {
    await context.route("**/*", route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin===origin&&req.method()==="GET"&&staticAsset(url.pathname)&&!url.search)return route.continue();
      blocked.push("non-static");return route.abort("blockedbyclient");
    });
    await context.routeWebSocket("**/*", ws=>{blocked.push("websocket");ws.close();});
    await context.addInitScript(()=>{
      const probes=[];Object.defineProperty(window,"__founderCaptureProbes",{value:probes});
      const deny=(obj,key)=>{if(obj&&typeof obj[key]==="function")obj[key]=()=>{probes.push(key);throw Error("private IO forbidden")}};
      for(const key of ["setItem","removeItem","clear"])deny(Storage.prototype,key);
      deny(indexedDB,"open");deny(indexedDB,"deleteDatabase");deny(navigator.mediaDevices,"getUserMedia");deny(window.speechSynthesis,"speak");
    });
    const page=await context.newPage(), errors=[];page.setDefaultTimeout(15000);
    page.on("pageerror",()=>errors.push("page-error"));await page.goto(origin+"/");
    await page.getByTestId("start-select-en").click();await expect(page.getByTestId("authenticated-test-notice")).toBeVisible();
    await page.getByTestId("audience-adult").click();
    const g=s=>page.getByTestId("local-founder-"+s);
    const frames=[],timeline=[];let denied=false,stopped=false,total=0; const cdp=await context.newCDPSession(page);
    const safe=async()=>page.url()===origin+"/"&&await page.locator("input[type=password]:visible,input[type=tel]:visible").count()===0&&await page.getByTestId("auth-phone-input").count()===0&&await page.getByTestId("auth-password-input").count()===0;
    assert(await safe());
    const start=performance.now();cdp.on("Page.screencastFrame",event=>{
      void cdp.send("Page.screencastFrameAck",{sessionId:event.sessionId}).catch(()=>{denied=true});
      if(stopped||denied)return;
      const b=Buffer.from(event.data,"base64");total+=b.length;
      if(total>60_000_000||frames.length>4500||b[0]!==255||b[1]!==216||performance.now()-start>120000){denied=true;return}
      frames.push({jpg:event.data,ms:performance.now()-start});
    });
    await cdp.send("Page.startScreencast",{format:"jpeg",quality:88,maxWidth:780,maxHeight:1688,everyNthFrame:1});
    const monitor=setInterval(()=>void safe().then(ok=>{if(!ok)denied=true}).catch(()=>{denied=true}),250);
    const mark=async(name,locator)=>{assert(!denied&&await safe());if(locator)await locator.scrollIntoViewIfNeeded();timeline.push({label:name,elapsed_ms:Math.round(performance.now()-start)});await page.waitForTimeout(1500);assert(!denied&&await safe());console.log("Verified stage:",name);};
    try {
      await mark("founder-entry",g("mode-critique"));
      await g("mode-critique").click();await g("offer").fill("Home-made lunch boxes for nearby office workers");
      await mark("authored-idea",g("offer"));
      await g("buyer-open").click();await mark("customer-check",g("buyer-hypothesis"));
      await g("buyer-hypothesis").click();await g("buyer-review").click();
      await expect(g("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");
      await mark("not-demand-evidence",g("buyer-result"));
      await g("reply-practice-toggle").click();await g("reply-practice-difficulty").click();
      await expect(g("reply-practice-result")).toBeVisible();await mark("fictional-reply-rehearsal",g("reply-practice-result"));
      await g("no-spend-next").click();await expect(g("route")).toHaveAttribute("data-stage","review");
      await mark("next-action",g("guided-continuation"));
      await g("setup-toggle").click();await expect(g("setup-question")).toBeVisible();
      await mark("setup-who-might-buy",g("setup-question"));
      await g("setup-phase").selectOption("4");await mark("setup-materials",g("setup-question"));
      await g("setup-phase").selectOption("8");await mark("setup-rules",g("setup-question"));
      await g("setup-phase").selectOption("10");await mark("setup-small-trial",g("setup-question"));
      await g("setup-phase").selectOption("11");await mark("setup-daily-next-action",g("setup-question"));
      await g("daily-open").click();await mark("explicit-clear-boundary",g("daily-confirm"));await g("daily-cancel").click();
    } finally {clearInterval(monitor);stopped=true;await cdp.send("Page.stopScreencast");await cdp.detach();}
    const end=performance.now()-start;
    assert(timeline.length===12&&frames.length>=10&&!denied);assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);assert.deepEqual(await page.evaluate(()=>window.__founderCaptureProbes),[]);
    // End guest practice only once captured. Verify cleared route.
    await g("exit").click();await expect(g("route")).toHaveCount(0);
    const enc=await browser.newContext({serviceWorkers:"block"});
    try {
      await enc.route("**/*",r=>r.abort("blockedbyclient"));await enc.routeWebSocket("**/*",ws=>ws.close());
      const blank=await enc.newPage();await blank.setContent("<!doctype html><canvas id='recording'></canvas>");
      for(const f of frames)await blank.evaluate(async({jpg,ms})=>{const image=new Image();image.src="data:image/jpeg;base64,"+jpg;await image.decode();(window.actualFrames??=[]).push({image,ms})},f);
      const output=await blank.evaluate(async end=>{
        const frames=window.actualFrames,canvas=document.getElementById("recording");canvas.width=720;canvas.height=Math.round((720*frames[0].image.height/frames[0].image.width)/2)*2+82;
        const ctx=canvas.getContext("2d"),mime="video/webm;codecs=vp8";if(!ctx||!MediaRecorder.isTypeSupported(mime))throw Error("encoder unavailable");
        const stream=canvas.captureStream(20),rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:1200000}),chunks=[];
        rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
        const stopped=new Promise((resolve,reject)=>{rec.onstop=resolve;rec.onerror=()=>reject(Error("recorder"))});let index=0;
        function paint(elapsed){while(index+1<frames.length&&frames[index+1].ms<=elapsed)index++;
          ctx.fillStyle="#172135";ctx.fillRect(0,0,canvas.width,canvas.height);const photo=frames[index].image,available=canvas.height-82;
          const scale=Math.min(canvas.width/photo.width,available/photo.height);ctx.drawImage(photo,(canvas.width-photo.width*scale)/2,(available-photo.height*scale)/2,photo.width*scale,photo.height*scale);
          ctx.fillStyle="white";ctx.textAlign="center";ctx.font="24px sans-serif";ctx.fillText("Actual app - guided practice",360,canvas.height-52);
          ctx.font="20px sans-serif";ctx.fillText("Fictional example - live AI not enabled",360,canvas.height-20);
        }
        paint(0);rec.start(1000);const started=performance.now();
        for(let i=0;i<Math.ceil(end/50);i++){const wait=i*50-(performance.now()-started);if(wait>0)await new Promise(r=>setTimeout(r,wait));paint(Math.min(end,performance.now()-started));}
        const delay=end-(performance.now()-started);if(delay>0)await new Promise(r=>setTimeout(r,delay));rec.stop();await stopped;stream.getTracks().forEach(t=>t.stop());
        const blob=new Blob(chunks,{type:"video/webm"});if(blob.size<=0||blob.size>=25000000)throw Error("size");
        const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.readAsDataURL(blob);});return {data,seconds:(performance.now()-started)/1000};
      },end);
      const file=Buffer.from(output.data,"base64"),dir=process.env.SAHAYAK_CAPTURE_DIR;
      assert(dir&&path.dirname(dir)===fs.realpathSync(process.env.RUNNER_TEMP)&&path.basename(dir).startsWith("founder-review-")&&fs.readdirSync(dir).length===0);
      assert(file.length>0&&file.length<25000000&&file.subarray(0,4).equals(Buffer.from([26,69,223,163])));
      fs.writeFileSync(path.join(dir,"founder-guided-review.webm"),file,{flag:"wx",mode:0o600});
      fs.writeFileSync(path.join(dir,"capture-manifest.json"),JSON.stringify({format:"sahayak-founder-guided-review-v1",source_commit:process.env.GITHUB_SHA,product_parent:process.env.SAHAYAK_PRODUCT_PARENT,source_tree:process.env.SAHAYAK_CAPTURE_TREE,actual_application:true,synthetic_data:true,live_ai_claim:false,provider_calls:0,business_writes:0,guest_practice_cleared:true,guided_practice_only:true,timeline,bytes:file.length,duration_seconds:output.seconds,video_sha256:require("node:crypto").createHash("sha256").update(file).digest("hex"),privacy_review:"pending visual inspection"},null,2),{flag:"wx",mode:0o600});
      console.log("Verified actual guest guided recording, 12 stages, zero provider calls/writes.");
    }finally{await enc.close();}
  }finally{await context.close();}
}
(async()=>{try{await run()}finally{try{if(browser)await browser.close()}finally{try{if(server?.listening)await new Promise(resolve=>server.close(resolve))}finally{fs.rmSync(scratch,{recursive:true,force:true})}}}})().catch(error=>{console.error("Founder recording held:", error?.name==="AssertionError"?"assertion failed":"runtime failed");process.exitCode=1});
