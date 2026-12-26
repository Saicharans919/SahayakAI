import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,expect,test,vi} from "vitest";
import type {BootstrapConfigResponse} from "../api/client";

const url=window.location.href;
afterEach(()=>{
  cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();localStorage.clear();history.replaceState(null,"",url);
});
async function mounted(flag:boolean|undefined,server:boolean,path:string){
  vi.resetModules();
  vi.stubEnv("VITE_ENABLE_QA_INSPECTOR",flag===undefined?undefined:String(flag));
  vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","false");
  vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","false");
  vi.stubEnv("VITE_ENABLE_COFOUNDER_LOCAL_CONTEXT_REVIEW","false");
  history.replaceState(null,"",path);
  const denied=()=>{throw new Error("Fixture blocks external action");};
  vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("Ambient fake transport")));
  vi.stubGlobal("WebSocket",vi.fn(denied));vi.stubGlobal("Worker",vi.fn(denied));
  vi.spyOn(XMLHttpRequest.prototype,"open").mockImplementation(denied);
  const {apiClient}=await import("../api/client");
  const bootstrap=vi.spyOn(apiClient,"getBootstrap").mockResolvedValue({
    app_env:server?"development":"production",qa_enabled:server,slices:{},domains_enabled:{},domain_packs:[],
    supported_languages:[],arena_catalog:{asr:[],llm:[],tts:[],vlm:[]},active_models:{},
  } as unknown as BootstrapConfigResponse);
  const preflight=vi.spyOn(apiClient,"getQaPreflight").mockRejectedValue(new Error("Synthetic preflight unavailable"));
  const traces=vi.spyOn(apiClient,"getQaTraces").mockResolvedValue([] as never);
  const reset=vi.spyOn(apiClient,"resetQaPersona").mockImplementation(denied);
  const login=vi.spyOn(apiClient,"login").mockImplementation(denied);
  const asr=vi.spyOn(apiClient,"transcribeSpeech").mockImplementation(denied);
  const scan=vi.spyOn(apiClient,"scanDocument").mockImplementation(denied);
  const {App}=await import("../App");
  render(<App initialLanguage="en" initialPath={path}/>);
  await waitFor(()=>expect(bootstrap).toHaveBeenCalled());
  function noActions(){
    expect(reset).not.toHaveBeenCalled();expect(login).not.toHaveBeenCalled();
    expect(asr).not.toHaveBeenCalled();expect(scan).not.toHaveBeenCalled();
  }
  return {preflight,traces,noActions};
}
test.each([
  [undefined,true],
  [false,true],
  [true,false],
] as const)("actual /qa remains ordinary app without both build and server gates (%s / %s)",async(flag,server)=>{
  const {preflight,traces,noActions}=await mounted(flag,server,"/qa");
  await screen.findByTestId("cofounder-composer",{}, {timeout:8000});
  expect(screen.queryByTestId("qa-inspector-view")).toBeNull();
  expect(screen.queryByTestId("qa-reset-lakshmi")).toBeNull();
  expect(preflight).not.toHaveBeenCalled();expect(traces).not.toHaveBeenCalled();noActions();
});
test("explicit developer build and server bootstrap both true retain existing inspector controls, with mocked reads only",async()=>{
  const {preflight,traces,noActions}=await mounted(true,true,"/qa");
  expect(await screen.findByTestId("qa-inspector-view")).toBeVisible();
  for(const name of ["qa-reset-lakshmi","qa-reset-anitha","qa-reset-ramesh","qa-select-asrModel","qa-copy-bug-report"])
    expect(screen.getByTestId(name)).toBeInTheDocument();
  await waitFor(()=>expect(preflight).toHaveBeenCalled());await waitFor(()=>expect(traces).toHaveBeenCalled());
  noActions();
});
test.each([
  [undefined,true,false],
  [false,true,false],
  [true,false,false],
  [true,true,true],
] as const)("actual ordinary sign-in remains available; non-production demo bar requires both gates (%s / %s)",async(flag,server,show)=>{
  const {preflight,traces,noActions}=await mounted(flag,server,"/");
  const signIn=await screen.findByTestId("home-signin-btn");
  fireEvent.click(signIn);
  expect(await screen.findByTestId("auth-submit-btn")).toBeVisible();
  if(show){
    expect(screen.getByTestId("demo-signin-bar")).toBeVisible();
    expect(screen.getByTestId("demo-signin-lakshmi")).toBeVisible();
  }else{
    expect(screen.queryByTestId("demo-signin-bar")).toBeNull();
    expect(screen.queryByTestId("demo-signin-lakshmi")).toBeNull();
  }
  expect(preflight).not.toHaveBeenCalled();expect(traces).not.toHaveBeenCalled();noActions();
});
