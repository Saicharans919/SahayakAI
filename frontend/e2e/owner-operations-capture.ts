import { expect, type CDPSession, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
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
    for (const binary of ["SAHAYAK_CAPTURE_FFMPEG", "SAHAYAK_CAPTURE_FFPROBE"]) {
      const executable = process.env[binary] ?? "";
      gate(path.isAbsolute(executable) && fs.existsSync(executable) && fs.statSync(executable).isFile(), "encoder executable unavailable");
      fs.accessSync(executable, fs.constants.X_OK);
    }
    gate(process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_WORKFLOW === "Opt-in isolated owner operations recording" &&
      (process.env.GITHUB_EVENT_NAME === "workflow_dispatch" ||
        process.env.GITHUB_REF === "refs/heads/v3/jan2-operations-recording-" + sha) && process.env.APP_ENV === "test" &&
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
    // Hold the actual painted JPEG at each 20-fps time slot using a
    // hardlink, avoiding concat demuxer variability. No new pixels are
    // generated: the monotonic actual frame timestamps choose the source.
    const seq = path.join(this.framesDir, "sequence");
    fs.mkdirSync(seq, {mode: 0o700});
    const slots = Math.max(1, Math.ceil(end / 50));
    gate(slots <= 3600, "capture budget");
    let index = 0;
    for (let i = 0; i < slots; i++) {
      const ms = i * 50;
      while (index + 1 < this.frames.length && this.frames[index + 1].ms <= ms) index++;
      fs.linkSync(path.join(this.framesDir, this.frames[index].file), path.join(seq, String(i).padStart(5, "0") + ".jpg"));
    }
    const video = path.join(this.dir, "owner-operations.mp4");
    // Add a fixed truthful border below the actual captured app; no footage
    // editing to imply a live AI response or a transfer of real money.
    try { execFileSync(process.env.SAHAYAK_CAPTURE_FFMPEG!, ["-hide_banner", "-loglevel", "error", "-n", "-threads", "2", "-filter_threads", "1", "-f", "image2", "-framerate", "20", "-start_number", "0",
      "-i", path.join(seq, "%05d.jpg"), "-vf", "scale=720:-2,pad=iw:ih+82:0:0:color=0x172135," +
      "drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Isolated test records - no real money':fontsize=24:fontcolor=white:x=(w-tw)/2:y=h-67," +
      "drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf:text='Actual app and database - mock model adapters':fontsize=20:fontcolor=white:x=(w-tw)/2:y=h-35",
      "-an", "-c:v", "libx264", "-threads", "2", "-preset", "fast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-movflags", "+faststart", video], { stdio: ["ignore", "ignore", "pipe"], timeout: 120_000 });
    } catch (error) {
      const fault = error as {stderr?: Buffer; code?: string; status?: number; signal?: string};
      const detail = fault.stderr?.toString("utf8") ?? "";
      const category = fault.code === "ENOENT" ? "encoder_missing" : fault.code === "EACCES" ? "encoder_permission" : fault.code === "ENOBUFS" ? "encoder_buffer" : fault.code === "ETIMEDOUT" ? "encoder_timeout" :
        /unknown encoder|codec not found|encoder not found|error while opening encoder/i.test(detail) ? "encoder_codec" :
        /invalid data|no streams|no stream|does not contain any stream|packet|decode|decoding/i.test(detail) ? "encoder_decode" :
        /already exists|permission denied|no space left|read-only|unable to choose an output format|could not write header|error writing/i.test(detail) ? "encoder_output" :
        /unrecognized option|option not found|error splitting/i.test(detail) ? "encoder_option" :
        /resource temporarily unavailable|cannot allocate memory|thread/i.test(detail) ? "encoder_resource" :
        /drawtext|font|freetype/i.test(detail) ? "encoder_font" :
        /unsafe file name|impossible to open|no such file|concat/i.test(detail) ? "encoder_input" :
        /invalid argument|filter|dimensions|width|height/i.test(detail) ? "encoder_filter" : "encoder_other";
      throw new Error("Owner capture held: " + category + "; encoder_status=" + (Number.isInteger(fault.status) && Math.abs(fault.status!) <= 255 ? String(fault.status) : "none") + "; encoder_stderr_bucket=" + (detail.length === 0 ? "empty" : detail.length < 128 ? "short" : detail.length < 4096 ? "medium" : "long") + "; encoder_signal=" + (fault.signal === "SIGTERM" || fault.signal === "SIGKILL" || fault.signal === "SIGSEGV" ? fault.signal : "none"));
    }
    const probe = JSON.parse(execFileSync(process.env.SAHAYAK_CAPTURE_FFPROBE!, ["-v", "error", "-show_streams", "-show_format", "-of", "json", video], { encoding: "utf8", timeout: 15_000 }));
    const bytes = fs.statSync(video).size;
    const seconds = Number(probe.format?.duration);
    gate(bytes > 0 && bytes < LIMIT && Number.isFinite(seconds) && seconds > 10 &&
      seconds <= MAX_DURATION / 1000 + 1 && probe.streams?.length === 1 &&
      probe.streams[0].codec_type === "video" && probe.streams[0].codec_name === "h264", "MP4 proof failed");
    gate(!this.invalid && !this.denied, "capture safety changed during encoding");
    const manifest = {
      format: "sahayak-owner-operations-capture-v1",
      source_commit: this.sha, source_tree: this.tree,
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
