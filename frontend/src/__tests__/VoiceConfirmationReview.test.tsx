import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { apiClient, type BoundPreviewResponse, type VoiceTurnResponse } from "../api/client";
import { getTranslations, type Language } from "../i18n";
import * as sync from "../offline/syncWorker";
import { audioController } from "../voice/audioController";
import * as capture from "../voice/capture";
import { SessionProvider, useSession } from "../app/SessionProvider";
import { TaskProvider, useTask } from "../app/TaskProvider";
import { VoiceDock } from "../voice/VoiceDock";
import { VoiceProvider, useVoice } from "../voice/VoiceProvider";

let App: typeof import("../App").App;
let ownerCounter = 0;
beforeAll(async () => {
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS", "false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY", "false");
  ({ App } = await import("../App"));
});
afterAll(() => vi.unstubAllEnvs());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}

function fixture(lang: "en" | "te" | "hi") {
  const owner = "voice-confirm-fixture-" + (++ownerCounter);
  window.localStorage.setItem("sahayak_auth_token", "synthetic-voice-token");
  window.localStorage.setItem("sahayak_lang", lang);
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network prohibited for synthetic voice tests")));
  vi.spyOn(apiClient, "getBootstrap").mockRejectedValue(new Error("No remote bootstrap"));
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    id: owner, display_name: "Synthetic founder", preferred_language: lang + "-IN",
    has_pin: false, inactivity_timeout_sec: 300,
  } as never);
  vi.spyOn(apiClient, "getBusinessProfile").mockResolvedValue({
    business_category: "custom", entry_mode: "start_new", unit_label: "item",
    offering_name: "Fictional repair kit", daily_hours: "2", status: "confirmed",
    skills: [], equipment: [], economic_archetype: "make_to_order",
    offer_card_type: "catalogue", requires_fssai: false, version: 1,
  } as never);
  vi.spyOn(apiClient, "getCapitalFirewall").mockResolvedValue({
    total_savings_inr:"10000.00", household_reserve_inr:"6000.00",
    business_limit_inr:"4000.00", spent_so_far_inr:"0.00", remaining_limit_inr:"4000.00",
    exceeds_business_limit:false,
  } as never);
  vi.spyOn(apiClient, "listConsents").mockResolvedValue({
    dpdp_notice:"Synthetic fixture only",
    consents:[{id:"fixture",purpose:"voice_transcription",status:"granted",policy_version:"fixture",granted_at:"2026-11-12T00:00:00Z"}],
  });
  const preview = vi.spyOn(apiClient, "previewAction").mockImplementation(async body => ({
    action_id:body.action_id, action_type:body.action_type, amount_inr:String(body.amount_inr),
    expected_record_version:body.expected_record_version, items:body.items ?? [],
    preview_hash:String(body.expected_record_version).padStart(64,"a"),
    expires_at:new Date(Date.now()+600_000).toISOString(), practice_mode:false,
    capital_reserve_warning:false, over_limit_by_inr:"0.00", blocks_recording:false,
    readback_te:"Synthetic checked amount",readback_hi:"Synthetic checked amount",readback_en:"Synthetic checked amount",
  } as BoundPreviewResponse));
  const commit = vi.spyOn(apiClient, "commitAction").mockImplementation(async body => ({
    committed:true,deduplicated:false,practice_mode:false,
    transaction_id:"00000000-0000-4000-8000-000000000921",operation_id:body.operation_id,
    amount_inr:String(body.amount_inr),capital_reserve_warning:false,over_limit_by_inr:"0.00",
    blocks_recording:false,receipt_te:"Synthetic saved",receipt_hi:"Synthetic saved",receipt_en:"Synthetic saved",
  }));
  const enqueue = vi.spyOn(sync, "enqueueOfflineOperation");
  const start = vi.fn(async () => { throw new Error("No microphone in this test"); });
  vi.spyOn(capture, "createVoiceCaptureController").mockImplementation(() => ({
    start, stop:vi.fn(async()=>null), cancel:vi.fn(), isSupported:()=>false, isCapturing:()=>false,
  }));
  const speak = vi.spyOn(audioController, "playServerTts").mockResolvedValue({spoke:false,text:"",provider:"test"});
  const localSpeak = vi.spyOn(audioController, "speakText").mockReturnValue("");
  const voice = vi.spyOn(apiClient,"voiceTurn");
  const fallback = vi.spyOn(apiClient,"transcribeAudioFile").mockRejectedValue(new Error("Unexpected fallback"));
  return {owner,preview,commit,enqueue,start,speak,localSpeak,voice,fallback};
}
type Mock = ReturnType<typeof fixture>;

async function openEntry(amount = "48.35") {
  fireEvent.click(await screen.findByTestId("nav-business",{},{timeout:5000}));
  fireEvent.click(await screen.findByTestId("biz-tab-ledger",{},{timeout:5000}));
  fireEvent.click(await screen.findByTestId("open-money-safety",{},{timeout:5000}));
  fireEvent.change(await screen.findByTestId("entry-amount-input",{},{timeout:5000}),{target:{value:amount}});
  await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
  fireEvent.click(await screen.findByTestId("entry-voice-open",{},{timeout:5000}));
}
async function upload() {
  const select = screen.queryByTestId("voice-consent-upload") ?? screen.getByTestId("voice-choose-upload");
  fireEvent.click(select);
  await act(async () => {
    fireEvent.change(screen.getByTestId("voice-dock-upload"),{target:{files:[new File([],"synthetic-empty.webm",{type:"audio/webm"})]}});
  });
}
function response(transcript: string, withProposals=false): VoiceTurnResponse {
  return {
    status:"ready",transcript,intent:"record_money",language_code:"en-IN",
    spoken_confirmation:"UNTRUSTED SYNTHETIC RESPONSE - DO NOT SPEAK",provider:"test",
    ...(withProposals ? {field_updates:{amountInr:"97.00"},drafts:[{
      action_type:"expense",amount_inr:"97.00",items:[{item:"Synthetic unintended replacement"}],
    }]} : {}),
  } as VoiceTurnResponse;
}
function assertNoWrite(m: Mock) {
  expect(m.commit).not.toHaveBeenCalled();
  expect(m.enqueue).not.toHaveBeenCalled();
  expect(screen.queryByTestId("entry-receipt")).not.toBeInTheDocument();
  expect(m.start).not.toHaveBeenCalled();
}
async function assertReview(m: Mock, language: Language, amount="48.35") {
  expect(await screen.findByTestId("voice-reply-box")).toHaveTextContent(getTranslations(language).voice.confirmingNotice);
  expect(screen.getByTestId("entry-amount-input")).toHaveValue(amount);
  assertNoWrite(m);
  expect(m.speak).not.toHaveBeenCalled();
  expect(m.localSpeak).not.toHaveBeenCalled();
}
function fallbackResponse(transcript: string, requires: unknown) {
  return {
    confidence:0.97,language_code:"en-IN",transcript,detected_numbers:[],
    ...(requires === undefined ? {} : {requires_readback_confirmation:requires}),fallback_required:false,fallback_mode:"none",provider:"test",
    message_te:"test",message_en:"test",message_hi:"test",
  } as Awaited<ReturnType<typeof apiClient.transcribeAudioFile>>;
}

function EmptyDraftProbe(){
  const s=useSession(), task=useTask(), voice=useVoice();
  return <><output data-testid="empty-draft-auth">{s.phase}:{s.hydrating?"loading":"settled"}</output>
    <output data-testid="empty-draft-state">{task.state.draft?"draft":"empty"}</output>
    <button onClick={voice.openDock}>Open voice fixture</button><VoiceDock/></>;
}

describe("Voice controls with no current draft",()=>{
  it.each([["te","kadhu"],["hi","nahin"],["te","aapu"],["hi","mat likho 500 kharch"],
    ["en","I do not have ₹1200"],["hi","मेरे पास ₹1200 नहीं हैं"],["te","నా దగ్గర ₹1200 లేదు"]] as const)
  ("%s %s cannot delegate a contradictory provider draft when no local draft exists",async(lang,spoken)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<SessionProvider initialLanguage={lang}><TaskProvider><VoiceProvider><EmptyDraftProbe/></VoiceProvider></TaskProvider></SessionProvider>);
    await waitFor(()=>expect(screen.getByTestId("empty-draft-auth")).toHaveTextContent("authenticated:settled"));
    expect(screen.getByTestId("empty-draft-state")).toHaveTextContent("empty");
    fireEvent.click(screen.getByText("Open voice fixture"));await upload();
    expect(await screen.findByTestId("voice-reply-box")).toHaveTextContent(getTranslations(lang).voice.confirmingNotice);
    expect(screen.getByTestId("empty-draft-state")).toHaveTextContent("empty");
    expect(m.voice).toHaveBeenCalledTimes(1);expect(m.preview).not.toHaveBeenCalled();assertNoWrite(m);
    expect(m.speak).not.toHaveBeenCalled();expect(m.localSpeak).not.toHaveBeenCalled();
  });
});

describe("Voice transcript is not monetary confirmation", () => {
  it.each([
    ["en","yes, save"], ["te","అవును, రాయి"], ["hi","हाँ, लिखो"],
  ] as const)("keeps explicit %s voice command as a local review; separate actual Confirm alone saves", async (lang,spoken)=>{
    const m=fixture(lang);
    m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry(); await upload(); await assertReview(m,lang);
    expect(m.fallback).not.toHaveBeenCalled();
    // Exact existing explicit control, not a synthetic voice-driven click.
    fireEvent.click(screen.getByTestId("entry-confirm-btn"));
    await screen.findByTestId("entry-receipt");
    expect(m.commit).toHaveBeenCalledTimes(1);
    expect(m.commit.mock.calls[0]?.[0].amount_inr).toBe("48.35");
  });

  it.each([
    ["en","Can I save this?"],["te","avunu save cheyala?"],["hi","haan save karu?"],
    ["en","She said 'yes, save'"],["te","సేవ్ చేయాలా?"],["hi","क्या सेव करूं?"],
  ] as const)("withholds %s question or quote before provider draft/field updates",async(lang,spoken)=>{
    const m=fixture(lang);
    m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry(); await upload(); await assertReview(m,lang);
    expect(m.fallback).not.toHaveBeenCalled();
  });

  it.each([
    ["en","Please don't save it yet"],
    ["te","దీన్ని నమోదు చేయి."],
    ["hi","सेव मत करो।"],
    ["hi","इसे सेव कर दो।"],
  ] as const)("preserves exact ₹13.75 reviewed entry and suppresses contradictory provider projection/TTS for %s %s",async(lang,spoken)=>{
    const m=fixture(lang);
    m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");const priorPreviews=m.preview.mock.calls.length;
    await upload();await assertReview(m,lang,"13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
    expect(m.preview.mock.calls.length).toBe(priorPreviews);
  });

  it.each([
    ["te","kadhu"],["te","kaadhu"],["te","save vaddu"],["te","120 kadhu"],
    ["hi","nahi"],["hi","nahin"],["hi","save mat karo"],
    ["hi","mat likho 500 kharch"],["te","120 save cheyoddu"],["hi","save mat karo 120"],
    ["hi","500 mat likho"],["te","500 aapu"],
    ["en","I don't have ₹1200"],["hi","मेरे पास ₹1200 नहीं हैं"],["te","నా దగ్గర ₹1200 లేదు"],
  ] as const)("Roman %s review denial %s preserves current amount and rejects provider draft/field updates",async(lang,spoken)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");const prior=m.preview.mock.calls.length;
    await upload();await assertReview(m,lang,"13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
    expect(m.preview.mock.calls.length).toBe(prior);
  });

  it.each([["hi","३0౦0"],["te","౩౦౦०"],["hi","३,०००.25"],["en","no, १20"],["te","కాదు, ౧20"]] as const)
  ("keeps active draft and suppresses provider changes for mixed-script %s %s",async(lang,spoken)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");const prior=m.preview.mock.calls.length;
    await upload();await assertReview(m,lang,"13.75");
    expect(m.preview.mock.calls.length).toBe(prior);
  });

  it("V29: preserves exact ₹13.75 when Telugu compound rupee-and-paise speech cannot be parsed exactly",async()=>{
    const m=fixture("te");
    const spoken="పేపర్ కోసం పదమూడు రూపాయల డెబ్బై ఐదు పైసలు ఖర్చు";
    // The provider happened to return the exact figure; it is not permission
    // to replace a current draft or use a locally truncated first token.
    m.voice.mockResolvedValue({...response(spoken,true),field_updates:{amountInr:"13.75"},drafts:[{
      action_type:"expense",amount_inr:"13.75",items:[{item:"Untrusted replacement wording"}],
    }]} as VoiceTurnResponse);
    render(<App initialLanguage="te"/>);
    await openEntry("13.75");const prior=m.preview.mock.calls.length;
    await upload();await assertReview(m,"te","13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
    expect(m.preview.mock.calls.length).toBe(prior);
  });

  it.each([
    ["te","padamoodu rupayala debbai aidu paisalu"],
    ["hi","तेरह रुपये पचहत्तर पैसे"],
    ["hi","terah rupaye pachhattar paise"],
    ["en","thirteen rupees seventy-five paise"],
    ["en","make it 13 point seven five"],
    ["en","make it 17.253"],
    ["en","make it ₹.75"],
    ["en","13.75 to 14.25"],
    ["hi","नहीं, आधा रुपया"],
  ] as const)("unsupported %s fraction/range stays local without editing or speaking",async(lang,spoken)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");await upload();await assertReview(m,lang,"13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
  });

  it.each([
    ["en","change amount to -12.50"],
    ["hi","बदलो −₹१२.५०"],
    ["te","మార్చు -౧౨.౫౦"],
    ["en","make it +12.50"],
    ["en","make it ‑12.50"],
    ["en","make it INR - 12.50"],
    ["en","make it (₹12.50)"],
    ["en","make it 12.50−"],
    ["en","change amount to negative twelve rupees"],
    ["te","mainas 12.50"],
    ["hi","माइनस १२.५०"],
  ] as const)("signed %s amount holds the current review, no sign stripping, draft edit or TTS",async(lang,spoken)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");const prior=m.preview.mock.calls.length;
    await upload();await assertReview(m,lang,"13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
    expect(m.preview.mock.calls.length).toBe(prior);
  });

  it("legacy literal-false sign ambiguity also cannot create a positive draft",async()=>{
    const m=fixture("en");m.voice.mockRejectedValue(new Error("Synthetic endpoint unavailable"));
    m.fallback.mockResolvedValue(fallbackResponse("change amount to -12.50",false));
    render(<App initialLanguage="en"/>);
    await openEntry("13.75");await upload();await assertReview(m,"en","13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
  });

  it.each(["change amount to 12.50","milk-powder 12.50"])("unsigned decimal and ordinary alphabetic hyphen stay usable: %s",async spoken=>{
    const m=fixture("en");m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage="en"/>);
    await openEntry("13.75");await upload();
    await waitFor(()=>expect(screen.getByTestId("entry-amount-input")).toHaveValue("12.5"));
    await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(m.preview.mock.calls.at(-1)?.[0].amount_inr).toBe("12.50");
    expect(m.speak.mock.calls.some(call=>String(call[0]).includes("UNTRUSTED SYNTHETIC"))).toBe(false);
    assertNoWrite(m);
  });

  it("legacy literal-false unsupported paise cannot turn its first rupee token into a draft edit",async()=>{
    const m=fixture("hi");m.voice.mockRejectedValue(new Error("Synthetic endpoint unavailable"));
    m.fallback.mockResolvedValue(fallbackResponse("तेरह रुपये पचहत्तर पैसे",false));
    render(<App initialLanguage="hi"/>);
    await openEntry("13.75");await upload();await assertReview(m,"hi","13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
  });

  it.each([
    ["en","no, 17.25","17.25","17.25"],
    ["te","కాదు, ౧౭.౨౫","17.25","17.25"],
    ["hi","नहीं, १७.२५","17.25","17.25"],
    ["hi","नहीं, दो रुपये","2","2.00"],
    ["hi","नहीं, डेढ़ सौ","150","150.00"],
    ["te","కాదు, నూట యాభై","150","150.00"],
  ] as const)("proven exact %s whole/decimal correction %s remains usable without provider amount or authority",async(lang,spoken,visible,exact)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");await upload();
    await waitFor(()=>expect(screen.getByTestId("entry-amount-input")).toHaveValue(visible));
    await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(m.preview.mock.calls.at(-1)?.[0].amount_inr).toBe(exact);
    expect(m.speak.mock.calls.some(call=>String(call[0]).includes("UNTRUSTED SYNTHETIC"))).toBe(false);
    assertNoWrite(m);
  });

  it("holds unknown audio before a ready provider can replace a reviewed draft",async()=>{
    const m=fixture("en");m.voice.mockResolvedValue(response("I am thinking about this",true));
    render(<App initialLanguage="en"/>);
    await openEntry("13.75");await upload();await assertReview(m,"en","13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
  });

  it("exact standalone stop keeps the amount and uses only local ephemeral cancellation",async()=>{
    const m=fixture("en");m.voice.mockResolvedValue(response("stop",true));
    render(<App initialLanguage="en"/>);
    await openEntry("13.75");await upload();
    expect(await screen.findByTestId("voice-reply-box")).toHaveTextContent(getTranslations("en").voice.cancelledNotice);
    expect(screen.getByTestId("entry-amount-input")).toHaveValue("13.75");
    assertNoWrite(m);expect(m.speak).not.toHaveBeenCalled();expect(m.localSpeak).not.toHaveBeenCalled();
  });

  it.each([["te","aapu"],["hi","ruko"]] as const)("exact Roman %s stop %s invalidates only the current ephemeral review",async(lang,spoken)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");await upload();
    expect(await screen.findByTestId("voice-reply-box")).toHaveTextContent(getTranslations(lang).voice.cancelledNotice);
    expect(screen.getByTestId("entry-amount-input")).toHaveValue("13.75");
    assertNoWrite(m);expect(m.speak).not.toHaveBeenCalled();expect(m.localSpeak).not.toHaveBeenCalled();
  });

  it.each([["te","kadhu, 120","120"],["te","150 kadhu 120","120"],["hi","nahin, 17.25","17.25"]] as const)
  ("exact Roman %s correction %s keeps the item and creates no write",async(lang,spoken,amount)=>{
    const m=fixture(lang);m.voice.mockResolvedValue(response(spoken,true));
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");
    const item=(screen.getByTestId("entry-item-input") as HTMLInputElement).value;
    await upload();await waitFor(()=>expect(screen.getByTestId("entry-amount-input")).toHaveValue(amount));
    expect(screen.getByTestId("entry-item-input")).toHaveValue(item);
    await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(m.preview.mock.calls.at(-1)?.[0].amount_inr).toBe(Number(amount).toFixed(2));
    assertNoWrite(m);
  });

  it.each([
    ["en","no, 32", "32", "32.00"],
    ["en","no, 120", "120", "97.00"],
    ["hi","नहीं, दो सौ", "200", "97.00"],
  ] as const)("keeps explicit %s local correction %s exact despite matching/conflicting provider draft",async(lang,spoken,amount,providerAmount)=>{
    const m=fixture(lang);
    m.voice.mockResolvedValue({...response(spoken,true),field_updates:{amountInr:providerAmount},drafts:[{
      action_type:"sale",amount_inr:providerAmount,items:[{item:"Untrusted server item"}],
    }]} as VoiceTurnResponse);
    render(<App initialLanguage={lang}/>);
    await openEntry("13.75");await upload();
    await waitFor(()=>expect(screen.getByTestId("entry-amount-input")).toHaveValue(amount));
    await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(m.preview.mock.calls.at(-1)?.[0].action_type).toBe("expense");
    expect(m.preview.mock.calls.at(-1)?.[0].amount_inr).toBe(Number(amount).toFixed(2));
    expect(m.speak.mock.calls.some(call=>String(call[0]).includes("UNTRUSTED SYNTHETIC"))).toBe(false);
    assertNoWrite(m);
  });

  it("an explicit new local amount draft ignores provider fields and still needs a separate Confirm",async()=>{
    const m=fixture("en");
    m.voice.mockResolvedValue(response("bought milk for 150 rupees today",true));
    render(<App initialLanguage="en"/>);
    await openEntry("13.75");await upload();
    await waitFor(()=>expect(screen.getByTestId("entry-amount-input")).toHaveValue("150"));
    await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    expect(m.preview.mock.calls.at(-1)?.[0].action_type).toBe("expense");
    expect(m.preview.mock.calls.at(-1)?.[0].amount_inr).toBe("150.00");
    expect(m.speak.mock.calls.some(call=>String(call[0]).includes("UNTRUSTED SYNTHETIC"))).toBe(false);
    assertNoWrite(m);
  });

  it("legacy literal-false negative save is a local hold, not a cancellation write or TTS",async()=>{
    const m=fixture("en");m.voice.mockRejectedValue(new Error("Synthetic endpoint unavailable"));
    m.fallback.mockResolvedValue(fallbackResponse("Please don't save it yet",false));
    render(<App initialLanguage="en"/>);
    await openEntry("13.75");await upload();await assertReview(m,"en","13.75");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
  });

  it("a contradictory provider cancellation cannot speak or alter the current review for a save phrase",async()=>{
    const m=fixture("en");
    m.voice.mockResolvedValue({...response("yes, save",true),status:"cancel"});
    render(<App initialLanguage="en"/>);
    await openEntry();await upload();await assertReview(m,"en");
    expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled();
    expect(m.preview).toHaveBeenCalled();
  });

  it.each([true,null,undefined,"false"] as const)("legacy readback required/unknown (%s) leaves a numeric draft unchanged",async requires=>{
    const m=fixture("en");
    m.voice.mockRejectedValue(new Error("Synthetic endpoint unavailable"));
    m.fallback.mockResolvedValue(fallbackResponse("make it 97",requires));
    render(<App initialLanguage="en"/>);
    await openEntry(); await upload(); await assertReview(m,"en");
    expect(m.fallback).toHaveBeenCalledOnce();
  });

  it("legacy literal-false permits current correction, but its explicit save phrase only opens review",async()=>{
    const m=fixture("en");
    m.voice.mockRejectedValue(new Error("Synthetic endpoint unavailable"));
    m.fallback.mockResolvedValueOnce(fallbackResponse("no, 32",false))
      .mockResolvedValueOnce(fallbackResponse("yes, save",false));
    render(<App initialLanguage="en"/>);
    await openEntry(); await upload();
    await waitFor(()=>expect(screen.getByTestId("entry-amount-input")).toHaveValue("32"));
    await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    assertNoWrite(m);
    m.speak.mockClear();m.localSpeak.mockClear();
    await upload(); await assertReview(m,"en","32");
  });

  it("never queues an entry from spoken affirmation when connectivity is lost",async()=>{
    const m=fixture("en");m.voice.mockResolvedValue(response("yes, save"));
    render(<App initialLanguage="en"/>);
    await openEntry();
    vi.spyOn(navigator,"onLine","get").mockReturnValue(false);
    await upload(); await assertReview(m,"en");
    expect(await sync.listPendingOperations(m.owner)).toEqual([]);
  });

  it("drops a late confirmation after same-sheet edit and renewed preview",async()=>{
    const m=fixture("en");const pending=deferred<VoiceTurnResponse>();
    m.voice.mockImplementation(()=>pending.promise);
    render(<App initialLanguage="en"/>);
    await openEntry();await upload();
    expect(m.voice).toHaveBeenCalledOnce();
    fireEvent.change(screen.getByTestId("entry-amount-input"),{target:{value:"62.15"}});
    await waitFor(()=>expect(screen.getByTestId("entry-confirm-btn")).toBeEnabled());
    await act(async()=>{pending.resolve(response("yes, save",true));await pending.promise;});
    expect(screen.queryByTestId("voice-transcript-box")).not.toBeInTheDocument();
    expect(screen.queryByTestId("voice-reply-box")).not.toBeInTheDocument();
    expect(screen.getByTestId("entry-amount-input")).toHaveValue("62.15");
    assertNoWrite(m);expect(m.speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("entry-confirm-btn"));
    await screen.findByTestId("entry-receipt");
    expect(m.commit.mock.calls[0]?.[0].amount_inr).toBe("62.15");
  });

  it("retires a previous voice notice when the current draft changes",async()=>{
    const m=fixture("en");m.voice.mockResolvedValue(response("yes, save"));
    render(<App initialLanguage="en"/>);
    await openEntry();await upload();await assertReview(m,"en");
    fireEvent.change(screen.getByTestId("entry-amount-input"),{target:{value:"52.00"}});
    expect(screen.queryByTestId("voice-transcript-box")).not.toBeInTheDocument();
    expect(screen.queryByTestId("voice-reply-box")).not.toBeInTheDocument();
    assertNoWrite(m);
  });

  it.each(["close","hide","locale"] as const)("discards late command across %s",async boundary=>{
    const m=fixture("en"); const pending=deferred<VoiceTurnResponse>();
    m.voice.mockImplementation(()=>pending.promise);
    render(<App initialLanguage="en"/>);
    await openEntry();await upload();
    const request=m.voice.mock.calls[0]?.[2];
    expect(request?.aborted).toBe(false);
    if(boundary==="close")fireEvent.click(within(screen.getByTestId("money-safety-modal")).getByRole("button",{name:"Close"}));
    else if(boundary==="hide")fireEvent.click(screen.getByTestId("header-privacy-toggle"));
    else {
      fireEvent.click(screen.getByTestId("lang-pill"));
      fireEvent.click(await screen.findByTestId("lang-option-hi"));
    }
    await waitFor(()=>expect(request?.aborted).toBe(true));
    await act(async()=>{pending.resolve(response("yes, save",true));await pending.promise;});
    expect(screen.queryByTestId("voice-reply-box")).not.toBeInTheDocument();
    expect(screen.queryByTestId("voice-transcript-box")).not.toBeInTheDocument();
    assertNoWrite(m);expect(m.speak).not.toHaveBeenCalled();
  });

  it("backgrounding discards a held transcript and review prompt",async()=>{
    const m=fixture("en");m.voice.mockResolvedValue(response("yes, save"));
    render(<App initialLanguage="en"/>);
    await openEntry();await upload();await assertReview(m,"en");
    const hidden=vi.spyOn(document,"hidden","get").mockReturnValue(true);
    fireEvent(document,new Event("visibilitychange"));
    expect(screen.queryByTestId("voice-transcript-box")).not.toBeInTheDocument();
    expect(screen.queryByTestId("voice-reply-box")).not.toBeInTheDocument();
    assertNoWrite(m);expect(m.speak).not.toHaveBeenCalled();
    hidden.mockRestore();
  });

  it("an old owner visit cannot confirm after unmount",async()=>{
    const m=fixture("en");const pending=deferred<VoiceTurnResponse>();
    m.voice.mockImplementation(()=>pending.promise);
    const old=render(<App initialLanguage="en"/>);
    await openEntry();await upload();const request=m.voice.mock.calls[0]?.[2];old.unmount();
    expect(request?.aborted).toBe(true);
    await act(async()=>{pending.resolve(response("yes, save",true));await pending.promise;});
    assertNoWrite(m);expect(m.speak).not.toHaveBeenCalled();
  });
});
