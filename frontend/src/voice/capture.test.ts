import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createVoiceCaptureController } from "./capture";

const stopTrack = vi.fn();
const stream = () => ({ getTracks: () => [{stop: stopTrack}] }) as unknown as MediaStream;
class Recorder {
  static last: Recorder;
  static failStart = false;
  static constructorFails = false;
  static isTypeSupported() { return true; }
  state = "inactive";
  mimeType = "audio/webm";
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor() {
    if (Recorder.constructorFails) throw new Error("unsupported");
    Recorder.last = this;
  }
  start() {
    if (Recorder.failStart) throw new Error("failed");
    this.state = "recording";
  }
  stop() { this.state = "inactive"; }
  deliver() {
    this.ondataavailable?.({ data: new Blob(["fixture"], {type:this.mimeType}) });
    this.onstop?.();
  }
}
const get = vi.fn<() => Promise<MediaStream>>();
const descriptor = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
describe("single-owner voice capture with delayed permissions", () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue(stream()); stopTrack.mockClear();
    vi.stubGlobal("MediaRecorder", Recorder);
    Object.defineProperty(navigator,"mediaDevices",{configurable:true,value:{getUserMedia:get}});
    Recorder.failStart=false; Recorder.constructorFails=false;
  });
  afterEach(() => {
    vi.useRealTimers(); vi.unstubAllGlobals();
    if (descriptor) Object.defineProperty(navigator,"mediaDevices",descriptor);
    else Reflect.deleteProperty(navigator,"mediaDevices");
  });
  it("does not start a second prompt; discards late permission after cancellation", async () => {
    let permit!: (s: MediaStream) => void;
    get.mockReturnValueOnce(new Promise(r => { permit=r; }));
    const a=createVoiceCaptureController(), b=createVoiceCaptureController();
    const pending=a.start(); a.cancel();
    await expect(b.start()).rejects.toThrow("MIC_BUSY");
    permit(stream());
    await expect(pending).rejects.toMatchObject({name:"AbortError"});
    expect(stopTrack).toHaveBeenCalledTimes(1); expect(get).toHaveBeenCalledTimes(1);
    await b.start(); expect(b.isCapturing()).toBe(true); b.cancel();
  });
  it("a repeated stop shares the same result and cleans up once", async () => {
    const a=createVoiceCaptureController(); await a.start();
    const first=a.stop(), second=a.stop(); expect(first).toBe(second);
    Recorder.last.deliver(); expect((await first)?.size).toBe(7);
    expect(await second).toBe(await first); expect(stopTrack).toHaveBeenCalledTimes(1);
  });
  it("cancelling a stopping recording settles the waiting upload with no bytes", async () => {
    const a=createVoiceCaptureController(); await a.start();
    const p=a.stop(); const old=Recorder.last; a.cancel(); await expect(p).resolves.toBeNull();
    await a.start(); old.deliver(); expect(a.isCapturing()).toBe(true); a.cancel();
  });
  it.each(["constructor","start"])("returns the stream on a %s failure", async (mode) => {
    const a=createVoiceCaptureController();
    Recorder.constructorFails=mode==="constructor"; Recorder.failStart=mode==="start";
    await expect(a.start()).rejects.toThrow();
    expect(stopTrack).toHaveBeenCalledTimes(1);
    Recorder.constructorFails=false; Recorder.failStart=false;
    await a.start(); a.cancel();
  });
  it("enforces the time limit even without an auto-stop listener", async () => {
    vi.useFakeTimers(); const a=createVoiceCaptureController(); await a.start({maxDurationMs:250});
    await vi.advanceTimersByTimeAsync(250);
    expect(Recorder.last.state).toBe("inactive");
    await vi.advanceTimersByTimeAsync(2000); expect(stopTrack).toHaveBeenCalledTimes(1);
  });
});
