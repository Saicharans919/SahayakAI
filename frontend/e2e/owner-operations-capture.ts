import { expect, type CDPSession, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { performance } from "node:perf_hooks";

// Opt-in only; ordinary tests never record, inspect recording directories, or
// change request routing. All actual writes are the existing disposable test.
const ENABLED = process.env.SAHAYAK_CAPTURE_OPT_IN === "disposable-owner-operations-v1";
const UI = "http://127.0.0.1:4173";
const API = "http://127.0.0.1:8000";
const LIMIT = 100_000_000;
const MAX_DURATION = 180_000;
const SHA = /^[a-f0-9]{40}$/u;
const stages = ["signed-in", "saved-plan", "review-order-link", "linked-order",
  "material-check", "review-advance", "recorded-advance", "returned-order",
  "review-plan-update", "updated-plan", "government-help", "same-plan-return"] as const;
type Stage = typeof stages[number];
type Frame = { file: string; ms: number };

function gate(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error("Owner capture held: " + message);
}
function localURL(url: string): boolean {
  try {
    return [UI, API].includes(new URL(url).origin) ||
      url.startsWith("data:") || url.startsWith("blob:" + UI + "/");
  } catch { return false; }
}
export function captureEnabled(): boolean { return ENABLED; }

export class OwnerOperationsCapture {
  private dir: string;
  private framesDir: string;
  private cdp?: CDPSession;
  private started = 0;
  private frames: Frame[] = [];
  private times: { label: Stage; elapsed_ms: number }[] = [];
  private stopped = false;
  private denied = false;
  private invalid = false;
  private bytes = 0;
  private monitor?: ReturnType<typeof setInterval>;
  private readonly frameErrors = () => { this.invalid = true; };
  private constructor(private page: Page, private credentialCanaries: string[], private sha: string, private tree: string, dir: string) {
    this.dir = dir;
    this.framesDir = path.join(dir, "private-frames");
  }

  // Call BEFORE synthetic registration. Require the separately scoped workflow
  // and verified fresh PostgreSQL receipt; never accept an arbitrary API URL.
  static async prepare(page: Page, api: string, phone: string, password: string) {
    if (!ENABLED) return undefined;
    const sha = process.env.SAHAYAK_CAPTURE_REVIEWED_SHA ?? "";
    const tree = process.env.SAHAYAK_CAPTURE_TREE ?? "";
    const dir = process.env.SAHAYAK_CAPTURE_DIR ?? "";
    const runner = process.env.RUNNER_TEMP;
    gate(process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_WORKFLOW === "Opt-in isolated owner operations recording" &&
      (process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ||
        process.env.GITHUB_REF === "refs/heads/capture/jan2-ops-final-" + sha) && process.env.APP_ENV === "test" &&
      process.env.RUN_LIVE_COOKIE_STRICT_E2E === "1" && process.env.RUN_LIVE_INTEGRATED_E2E === "0" &&
      process.env.REQUIRE_COOKIE_SESSION_AUTH === "true" && process.env.REQUIRE_EXPLICIT_AUDIENCE_GATE === "true" &&
      process.env.EMERGENCY_STOP_EGRESS === "true" && process.env.EMERGENCY_STOP_WRITES === "false" &&
      process.env.SAHAYAK_CAPTURE_FRESH_PG16 === "1" && api === API &&
      process.env.DATABASE_URL === "postgresql+asyncpg://sahayak_app:sahayak_app_dev@127.0.0.1:55432/sahayakai_recording_ci" &&
      SHA.test(sha) && SHA.test(tree) && sha === process.env.GITHUB_SHA, "reviewed isolated workflow only");
    gate(runner && path.isAbsolute(dir) && path.dirname(dir) === fs.realpathSync(runner) &&
      path.basename(dir).startsWith("sahayak-owner-capture-") && fs.realpathSync(dir) === dir &&
      fs.lstatSync(dir).isDirectory() && (fs.statSync(dir).mode & 0o077) === 0 &&
      fs.readdirSync(dir).length === 0, "fresh private runner directory only");
    const response = await page.request.get(API + "/health", { maxRedirects: 0 });
    gate(response.ok(), "health unavailable");
    const h = await response.json();
    gate(h.status === "ok" && h.environment === "test" && h.cookie_only_auth === true &&
      h.telemetry_cohort_state === "mock_or_fixture" && h.emergency_stop_egress === true &&
      h.emergency_stop_writes === false && Object.keys(h.adapters ?? {}).sort().join(",") === "asr,llm,tts,vlm" &&
      Object.values(h.adapters).every(v => typeof v === "string" && /^(mock|dry-run)/u.test(v)),
      "test cookie/mock/egress health required");
    const capture = new OwnerOperationsCapture(page, [phone, password], sha, tree, dir);
    await page.context().route("**/*", async route => {
      if (localURL(route.request().url())) await route.continue();
      else { capture.denied = true; await route.abort("blockedbyclient"); }
    });
    await page.context().routeWebSocket("**/*", ws => { capture.denied = true; ws.close(); });
    return capture;
  }

  private async visibleSafe() {
    const visible = await this.page.locator("body").innerText();
    const inputs = await this.page.locator("input:visible,textarea:visible").evaluateAll(es =>
      es.map(e => ({ type: (e as HTMLInputElement).type, value: (e as HTMLInputElement).value })));
    return localURL(this.page.url()) && this.page.url().startsWith(UI + "/") &&
      !inputs.some(i => i.type === "password" || i.type === "tel") &&
      !this.credentialCanaries.some(s => visible.includes(s) || inputs.some(i => i.value.includes(s))) &&
      await this.page.getByTestId("auth-phone-input").count() === 0 &&
      await this.page.getByTestId("auth-password-input").count() === 0;
  }

  // No context video/tracing. Start CDP's genuine painted Chromium frames
  // only after strict-cookie login, with no auth forms in the document.
  async begin() {
    await expect(this.page.getByTestId("cofounder-workspace")).toBeVisible();
    gate(await this.visibleSafe() && !this.denied, "auth form, credential or non-loopback page present");
    const me = await this.page.request.get(API + "/v1/auth/me", {
      headers: { "X-Sahayak-Audience": "adult" }, maxRedirects: 0,
    });
    gate(me.ok() && (await me.json()).practice_mode_enabled === false,
      "real synthetic authenticated owner required");
    const session = await this.page.request.get(API + "/v1/auth/session", { maxRedirects: 0 });
    const auth = session.ok() ? await session.json() : null;
    gate(auth?.authenticated === true && auth?.auth_mode === "cookie", "actual cookie-only session required");
    const first = await this.page.request.get(API + "/v1/venture-cases", {
      headers: { "X-Sahayak-Audience": "adult" }, maxRedirects: 0,
    });
    gate(first.ok() && (await first.json()).cases?.length === 0, "owner must start with no cases");
    fs.mkdirSync(this.framesDir, { mode: 0o700 });
    this.cdp = await this.page.context().newCDPSession(this.page);
    this.started = performance.now();
    this.cdp.on("Page.screencastFrame", event => {
      void this.cdp?.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(this.frameErrors);
      if (this.stopped || this.invalid) return;
      try {
        const ms = performance.now() - this.started;
        const frame = Buffer.from(event.data, "base64");
        this.bytes += frame.length;
        gate(ms <= MAX_DURATION && this.frames.length < 4500 && this.bytes <= 480_000_000 &&
          frame[0] === 0xff && frame[1] === 0xd8, "capture budget");
        const file = String(this.frames.length).padStart(5, "0") + ".jpg";
        fs.writeFileSync(path.join(this.framesDir, file), frame, { flag: "wx", mode: 0o600 });
        this.frames.push({ file, ms });
      } catch { this.invalid = true; }
    });
    await this.cdp.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 });
    this.monitor = setInterval(() => {
      void this.visibleSafe().then(ok => { if (!ok) this.invalid = true; }).catch(this.frameErrors);
    }, 250);
    await this.mark("signed-in");
  }

  async mark(label: Stage) {
    gate(this.cdp && !this.invalid && !this.denied && !this.stopped &&
      stages[this.times.length] === label && await this.visibleSafe(), "capture safety/stage gate");
    this.times.push({ label, elapsed_ms: Math.round(performance.now() - this.started) });
    // Real browser dwell for review; no fabricated frames or replaced UI.
    await this.page.waitForTimeout(1200);
    gate(!this.invalid && !this.denied && await this.visibleSafe(), "capture safety changed");
  }

  // Verify claimed data using actual linked record endpoint before stopping.
  async finish() {
    gate(this.cdp && this.times.length === stages.length && !this.invalid && !this.denied &&
      await this.visibleSafe(), "incomplete actual journey");
    clearInterval(this.monitor);
    this.stopped = true;
    const end = performance.now() - this.started;
    await this.cdp.send("Page.stopScreencast");
    await this.cdp.detach();
    gate(this.frames.length >= 10 && end <= MAX_DURATION && !this.invalid, "insufficient actual frames");
    // Render ONLY existing Chromium-painted frames using their actual elapsed
    // times. A fresh network-denied blank browser context has no owner cookies;
    // the browser's own WebM encoder avoids any external binary dependency.
    const browser = this.page.context().browser();
    gate(browser, "private browser encoder unavailable");
    const encodingContext = await browser.newContext({serviceWorkers:"block"});
    const video = path.join(this.dir, "owner-operations.webm");
    let seconds = 0;
    let bytes = 0;
    try {
      await encodingContext.route("**/*", route => route.abort("blockedbyclient"));
      await encodingContext.routeWebSocket("**/*", ws => ws.close());
      const blank = await encodingContext.newPage();
      await blank.setContent("<!doctype html><canvas id='recording'></canvas>");
      const localFrameBytes = this.frames.reduce((n,f)=>n+fs.statSync(path.join(this.framesDir,f.file)).size,0);
      gate(localFrameBytes <= 60_000_000, "encoder frame input budget");
      for (const f of this.frames) {
        const jpg = fs.readFileSync(path.join(this.framesDir, f.file)).toString("base64");
        await blank.evaluate(async ({jpg,ms})=>{
          const image = new Image(); image.src = "data:image/jpeg;base64," + jpg;
          await image.decode();
          const scope = window as unknown as {actualFrames?: {image:HTMLImageElement,ms:number}[]};
          (scope.actualFrames ??= []).push({image,ms});
        }, {jpg,ms:f.ms});
      }
      const output = await blank.evaluate(async ({end})=>{
        const frames = (window as unknown as {actualFrames:{image:HTMLImageElement,ms:number}[]}).actualFrames;
        const canvas = document.getElementById("recording") as HTMLCanvasElement;
        canvas.width=720; canvas.height=Math.round((720*frames[0].image.height/frames[0].image.width)/2)*2+82;
        const ctx=canvas.getContext("2d"); if(!ctx) throw Error("canvas");
        const mime="video/webm;codecs=vp8"; if(!MediaRecorder.isTypeSupported(mime)) throw Error("codec");
        const stream=canvas.captureStream(20);
        const rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:1_200_000});
        const chunks:Blob[]=[];
        rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
        const stopped=new Promise<void>((resolve,reject)=>{rec.onstop=()=>resolve();rec.onerror=()=>reject(Error("recorder"));});
        let index=0;
        const paint=(elapsed:number)=>{
          while(index+1<frames.length && frames[index+1].ms<=elapsed)index++;
          ctx.fillStyle="#172135";ctx.fillRect(0,0,canvas.width,canvas.height);
          const photo=frames[index].image, available=canvas.height-82;
          const scale=Math.min(canvas.width/photo.width,available/photo.height);
          ctx.drawImage(photo,(canvas.width-photo.width*scale)/2,(available-photo.height*scale)/2,photo.width*scale,photo.height*scale);
          ctx.fillStyle="white";ctx.textAlign="center";ctx.font="24px sans-serif";
          ctx.fillText("Isolated test records - no real money",360,canvas.height-52);
          ctx.font="20px sans-serif";ctx.fillText("Actual app and database - mock model adapters",360,canvas.height-20);
        };
        paint(0);rec.start(1000);
        const started=performance.now();
        for(let i=0;i<Math.ceil(end/50);i++){
          const wait=i*50-(performance.now()-started);
          if(wait>0)await new Promise<void>(r=>setTimeout(r,wait));
          paint(Math.min(end,performance.now()-started));
        }
        const delay=end-(performance.now()-started);
        if(delay>0)await new Promise<void>(r=>setTimeout(r,delay));
        rec.stop();await stopped;stream.getTracks().forEach(t=>t.stop());
        const blob=new Blob(chunks,{type:"video/webm"});
        if(blob.size<=0||blob.size>=25_000_000)throw Error("size");
        const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(Error("blob"));reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.readAsDataURL(blob);});
        return {data,seconds:(performance.now()-started)/1000};
      },{end});
      const file=Buffer.from(output.data,"base64");
      bytes=file.length;seconds=output.seconds;
      gate(bytes>0 && bytes<25_000_000 && file.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3])) &&
        Number.isFinite(seconds)&&seconds>10&&seconds<=MAX_DURATION/1000+8,"WebM proof failed");
      fs.writeFileSync(video,file,{mode:0o600,flag:"wx"});
    } finally { await encodingContext.close(); }
    gate(!this.invalid && !this.denied, "capture safety changed during encoding");
    const manifest = {
      format: "sahayak-owner-operations-capture-v1",
      source_commit: this.sha, source_tree: this.tree, product_parent: process.env.SAHAYAK_CAPTURE_PRODUCT_PARENT,
      capture: "actual chromium painted frames after strict-cookie sign-in",
      record_scope: "disposable PostgreSQL 16; synthetic owner/plan/order/ledger only",
      provider_mode: "mock adapters; provider egress guard enabled",
      actual_application: true, synthetic_data: true, live_ai_claim: false, real_money_transfer: false,
      case_creation: "actual browser UI", existing_order_origin: "seeded by actual local order API",
      order_association: "actual browser review and confirm", advance: "actual browser review and confirm; test event only",
      government_help: "saved context explicitly confirmed; official links displayed, not opened; no eligibility claim",
      timeline: this.times, bytes, duration_seconds: seconds,
      video_sha256: createHash("sha256").update(fs.readFileSync(video)).digest("hex"),
      privacy_review: "pending human visual review before submission",
    };
    fs.writeFileSync(path.join(this.dir, "capture-manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { mode: 0o600, flag: "wx" });
    fs.rmSync(this.framesDir, { recursive: true, force: true });
  }
  async abort() {
    clearInterval(this.monitor);
    this.stopped = true;
    if (this.cdp) {
      await this.cdp.send("Page.stopScreencast").catch(() => {});
      await this.cdp.detach().catch(() => {});
    }
  }
}
