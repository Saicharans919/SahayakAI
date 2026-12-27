import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OperatorVoiceProbe } from "./index";
import { exampleTotals, reservePreview, reserveScripts, scoreJSON, type Locale } from "./fixture";
import type { LocalRecognizer } from "../../voice/openingPhraseLocal";

class Fake implements LocalRecognizer {
  static available = vi.fn(async (_options: unknown): Promise<unknown> => "available");
  static created: Fake[] = [];
  private local = false;
  get processLocally() { return this.local; }
  set processLocally(v: boolean) { if (!v) throw Error("no cloud"); this.local = v; }
  lang = ""; continuous = true; interimResults = true; onstart: (() => void) | null = null;
  onresult: LocalRecognizer["onresult"] = null; onerror: (() => void) | null = null; onend: (() => void) | null = null;
  start = vi.fn(() => { expect(this.processLocally).toBe(true); expect(this.lang).toBe("te-IN"); this.onstart?.(); });
  stop = vi.fn(); abort = vi.fn();
  constructor() { Fake.created.push(this); }
}
const last = () => Fake.created[Fake.created.length - 1];
const by = (s: string) => screen.getByTestId("probe-" + s);
const value = () => (by("transcript") as HTMLTextAreaElement).value;
const score = () => JSON.parse(decodeURIComponent((by("score") as HTMLAnchorElement).href.split(",")[1]));
const result = (words: string) => ({ resultIndex: 0, results: { length: 1, 0: { isFinal: true, length: 1, 0: { transcript: words } } } });
let focused: boolean;
let visible: DocumentVisibilityState;
beforeEach(() => {
  focused = true; visible = "visible"; Fake.created.length = 0; Fake.available.mockReset().mockResolvedValue("available");
  vi.spyOn(document, "hasFocus").mockImplementation(() => focused);
  vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visible);
  vi.stubGlobal("isSecureContext", true); vi.stubGlobal("SpeechRecognition", Fake);
  Object.defineProperty(document, "permissionsPolicy", { value: { allowsFeature: (p: string) => p === "on-device-speech-recognition" }, configurable: true });
});
afterEach(() => {cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(document, "permissionsPolicy");});
function mount(locale: Locale = "en") { return render(<OperatorVoiceProbe adultOperator locale={locale} />); }
async function start() {
  fireEvent.click(by("consent"));
  await act(async () => { fireEvent.click(by("start")); });
}
describe("the isolated Telugu microphone candidate (fake platform only)", () => {
  it.each(["en", "hi", "te"] as const)("requires explicit adult consent in %s; reserves exact paise only after a tap", async locale => {
    mount(locale); expect(by("start")).toBeDisabled(); fireEvent.click(by("start"));
    expect(Fake.available).not.toHaveBeenCalled(); expect(Fake.created).toHaveLength(0);
    await start(); expect(Fake.available).toHaveBeenCalledTimes(1); expect(Fake.available).toHaveBeenCalledWith({ langs: ["te-IN"], processLocally: true, quality: "command" });
    expect(last().start).toHaveBeenCalledTimes(1);
    act(() => last().onresult?.(result(reserveScripts.te)));
    expect(last().abort).toHaveBeenCalledTimes(1); expect(value()).toBe(reserveScripts.te);
    expect(by("preview")).toHaveTextContent("reserve_paise: 300000");
    const n = (p: number) => new Intl.NumberFormat(locale + "-IN", { style:"currency", currency:"INR" }).format(p);
    expect(by("applied")).toHaveTextContent(n(2000)); expect(by("gap")).toHaveTextContent(n(5067));
    fireEvent.click(by("apply")); expect(by("applied")).toHaveTextContent(n(3000)); expect(by("gap")).toHaveTextContent(n(6067)); expect(value()).toBe("");
    expect(score()).toMatchObject({ turn_id: 1, language:"te", noise_profile:"unspecified", engine_label:"local-te-IN", slot_match:"match" });
    expect(Object.keys(score()).sort()).toEqual(["turn_id","language","noise_profile","engine_label","slot_match","press_to_ready_ms","press_to_preview_ms"].sort());
    expect(by("score").getAttribute("href")).not.toContain("300000");
    expect(by("start")).toBeDisabled(); // One take consumes the grant.
  });
  it.each(["unavailable","downloadable","downloading","unknown",null])("retains manual entry for %s without constructing or installing anything",async status => {
    Fake.available.mockResolvedValue(status); mount(); await start();
    expect(Fake.created).toHaveLength(0); expect(value()).toBe(""); expect(screen.getByRole("status")).toHaveTextContent("Type instead");
    fireEvent.change(by("transcript"), {target:{value:"3000"}}); expect(by("apply")).toBeEnabled(); expect(score().engine_label).toBe("typed");
  });
  it("keeps unknown operators and children away from all microphone APIs and fixture amounts", () => {
    render(<OperatorVoiceProbe adultOperator={false} locale="en"/>); expect(screen.queryByTestId("probe-start")).not.toBeInTheDocument();
    expect(document.body).not.toHaveTextContent("6,000"); expect(Fake.available).not.toHaveBeenCalled();
  });
  it("cancels a pending pack query without subsequently starting or reviving consent", async () => {
    let finish!: (v: unknown) => void; Fake.available.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    mount(); await start(); fireEvent.click(by("cancel")); await act(async () => finish("available"));
    expect(Fake.created).toHaveLength(0); expect(by("start")).toBeDisabled(); expect(value()).toBe("");
  });
  it("returns silence to manual after exactly eight seconds; a queued final cannot revive the transcript", async () => {
    vi.useFakeTimers(); mount(); await start(); const late = last().onresult;
    act(() => vi.advanceTimersByTime(7999)); expect(last().abort).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1)); expect(last().abort).toHaveBeenCalledTimes(1);
    act(() => late?.(result(reserveScripts.te))); expect(value()).toBe(""); expect(by("apply")).toBeDisabled(); expect(score().slot_match).toBe("abstained");
  });
  it.each(["stop","cancel","blur","hidden","unmount","mask","external-mask","locale","adult-revoked"])("releases the browser-owned capture on %s and ignores a queued result", async reason => {
    const v = mount(); await start(); const device = last(), late = device.onresult;
    if (reason==="stop" || reason==="cancel") fireEvent.click(by(reason));
    if (reason==="blur") { focused=false; fireEvent(window, new Event("blur")); }
    if (reason==="hidden") { visible="hidden"; fireEvent(document, new Event("visibilitychange")); }
    if (reason==="unmount") v.unmount();
    if (reason==="mask") fireEvent.click(screen.getByRole("button", {name:"Hide amounts"}));
    if (reason==="external-mask") v.rerender(<OperatorVoiceProbe adultOperator locale="en" amountsHidden/>);
    if (reason==="locale") v.rerender(<OperatorVoiceProbe adultOperator locale="te"/>);
    if (reason==="adult-revoked") v.rerender(<OperatorVoiceProbe adultOperator={false} locale="en"/>);
    act(() => late?.(result(reserveScripts.te)));
    expect(device.abort).toHaveBeenCalledTimes(1); if(reason==="stop")expect(device.stop).toHaveBeenCalledTimes(1);
    const field = screen.queryByTestId("probe-transcript") as HTMLTextAreaElement|null; expect(field?.value ?? "").toBe("");
    if(reason.includes("mask")) expect(document.body).not.toHaveTextContent("6,000");
    expect(document.body).not.toHaveTextContent("reserve_paise: 300000");
  });
  it("manual edit retires active recognition; a conflicting or cancelled phrase is never proposed", async () => {
    mount(); await start(); const rec=last(), late=rec.onresult;
    fireEvent.change(by("transcript"),{target:{value:"1,250.25"}}); expect(rec.abort).toHaveBeenCalled();
    act(()=>late?.(result(reserveScripts.te))); expect(value()).toBe("1,250.25");
    expect(by("preview")).toHaveTextContent("reserve_paise: 125025"); expect(by("applied")).toHaveTextContent("2,000");
    fireEvent.change(by("transcript"),{target:{value:"Cancel the draft. 5000 or 4000"}}); expect(by("apply")).toBeDisabled();
  });
  it.each(["insecure","policy-denied","absent-standard","missing-local-contract","missing-available","rejection","unfocused"])("fails closed: %s",async kind=>{
    if(kind==="insecure")vi.stubGlobal("isSecureContext", false);
    if(kind==="policy-denied")Object.defineProperty(document,"permissionsPolicy",{configurable:true,value:{allowsFeature:()=>false}});
    if(kind==="absent-standard"){vi.stubGlobal("SpeechRecognition",undefined);vi.stubGlobal("webkitSpeechRecognition",Fake);}
    if(kind==="missing-local-contract")vi.stubGlobal("SpeechRecognition",class {static available=Fake.available;});
    if(kind==="missing-available")vi.stubGlobal("SpeechRecognition",class {get processLocally(){return true;}});
    if(kind==="rejection")Fake.available.mockRejectedValue(Error("synthetic pack failure"));
    mount(); if(kind==="unfocused")focused=false; await start(); expect(Fake.created).toHaveLength(0); expect(value()).toBe("");
  });
});
it("limits drafts to exact scripts or an explicitly typed, bounded single amount",()=>{
  expect(reservePreview("Actually, home reserve మూడు వేలు. ఈసారి మాత్రమే, remember చేయొద్దు.","local-te-IN","te")?.reserve_paise).toBe(300000);
  expect(reservePreview("₹३,०००.२५","typed","hi")?.reserve_paise).toBe(300025);
  for (const s of ["3000","Save చేయొద్దు. Cancel the draft.","Confirm చేయకు. ముందు estimate మాత్రమే చూపించు.","500 instead of 3000","Set aside 3000 and 2000","₹6000.01","-3","4.448"]) expect(reservePreview(s,"local-te-IN","te")).toBeNull();
  expect(reservePreview("6,000.01","typed","hi")).toBeNull();
  expect(exampleTotals(300000)).toEqual({reserve_paise:300000,available_paise:300000,gap_paise:606700});
  expect(scoreJSON({turn_id:1, language:"te",noise_profile:"fan",engine_label:"typed",slot_match:"match",press_to_ready_ms:null,press_to_preview_ms:null, ...{transcript:"do not leak"}})).not.toContain("leak");
});
