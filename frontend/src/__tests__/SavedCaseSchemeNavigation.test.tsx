import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach,beforeEach,expect,test,vi } from "vitest";
import { SchemePublicNavigation,type SavedCaseSchemeScope } from "../features/f05_support/SchemePublicNavigation";
import { F05SupportShell } from "../features/f05_support";
import { getTranslations } from "../i18n";
import { FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";

const currentSession=vi.hoisted(()=>({phase:"authenticated",hydrating:false,practiceMode:false,hideAmounts:false,
  founderId:"synthetic-owner-a",generation:7,authToken:"same-cookie-sentinel",effectiveLanguage:"en"}));
vi.mock("../app/SessionProvider",()=>({useSession:()=>currentSession,SessionProvider:({children}:{children:ReactNode})=>children}));
const safeCase:SavedCaseSchemeScope={
  id:"12345678-1234-1234-1234-123456789abc",revision:2,ownerId:"synthetic-owner-a",ownerGeneration:7,
  label:"Test lunch boxes",businessCategory:"food",workAreaLabel:"Vijayawada Municipal Corporation area, Andhra Pradesh"
};
const visit={};
const always=()=>true;
const fetcher=vi.fn(()=>Promise.reject(Error("No network during saved scope navigation")));
let write:unknown;
beforeEach(()=>{
  Object.assign(currentSession,{phase:"authenticated",hydrating:false,practiceMode:false,hideAmounts:false,
    founderId:"synthetic-owner-a",generation:7,authToken:"same-cookie-sentinel",effectiveLanguage:"en"});
  vi.stubGlobal("fetch",fetcher);fetcher.mockClear();write=vi.spyOn(Storage.prototype,"setItem");
});
afterEach(()=>{
  try{expect(fetcher).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();}
  finally{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();}
});
const get=(id:string)=>screen.getByTestId(id);
const click=(id:string)=>fireEvent.click(get(id));
const nav=()=>get("f05-official-navigation");
const noTopic=()=>expect(screen.queryByTestId("official-source-topic-directory")).toBeNull();
const noSource=()=>expect(within(nav()).queryAllByRole("link")).toHaveLength(0);
const view=(props:Partial<Parameters<typeof SchemePublicNavigation>[0]>={})=><SchemePublicNavigation language="en" visit={visit} currentVisit={always} savedCaseScope={safeCase} {...props}/>;
function retained(node:HTMLElement){
  const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
  return (node as unknown as Record<string,{onClick:(event:{preventDefault:()=>void})=>void}>)[key].onClick;
}

test("saved activity and exact work-place label are read back without re-entry, and links still need explicit scope",()=>{
  render(view());
  expect(get("official-source-case-label")).toHaveTextContent("Source: your saved plan: Test lunch boxes");
  expect(get("official-source-case-work-area")).toHaveTextContent(safeCase.workAreaLabel!);
  expect(get("official-source-saved-case-context")).toHaveTextContent("not verified government information");
  expect(nav()).not.toHaveTextContent(safeCase.id);
  expect(nav()).not.toHaveTextContent(safeCase.ownerId);
  noTopic();noSource();
  click("official-source-case-confirm");
  expect(get("official-source-case-confirmed")).toBeVisible();
  expect(get("official-source-topic-directory")).toBeVisible();
  expect(within(get("official-source-topic-directory")).queryAllByRole("link")).toHaveLength(0);
  expect(get("regional-public-area")).toHaveValue("vja");
  expect(get("regional-saved-work-draft")).toBeVisible();
  expect(screen.queryByTestId("regional-public-link")).toBeNull();
  expect(screen.queryByTestId("regional-vja-inquiry-choice")).toBeNull();
  click("regional-public-confirm");
  expect(screen.queryByTestId("regional-vja-inquiry-link")).toBeNull();
  click("regional-vja-inquiry-choice");
  const regional=get("regional-vja-inquiry-link");
  expect(regional).toHaveAttribute("href","https://vijayawada.cdma.ap.gov.in/ulbprofile/vijayawada/services/");
  expect(regional).toHaveAttribute("referrerpolicy","no-referrer");
  click("official-source-topic-micro");
  expect(get("official-source-link-udyam")).toHaveAttribute("href","https://udyamregistration.gov.in/Important.aspx");
  expect(screen.queryByTestId("official-source-link-svanidhi")).toBeNull();
});

test.each(["Test Kurnool","Kurnool","500020",null])("no civic or vendor inference from founder-stated work text %s",workAreaLabel=>{
  render(view({savedCaseScope:{...safeCase,workAreaLabel,businessCategory:"retail_vending"}}));
  click("official-source-case-confirm");
  expect(get("regional-public-area")).toHaveValue("");
  expect(screen.queryByTestId("regional-public-link")).toBeNull();
  expect(screen.queryByTestId("regional-saved-work-draft")).toBeNull();
  expect(within(get("official-source-topic-directory")).queryAllByRole("link")).toHaveLength(0);
  expect(screen.queryByTestId("official-source-street-borrowing")).toBeNull();
});

test("clearing confirmation retires old source callbacks and never revives regional or borrowing decisions",()=>{
  render(view());
  const staleConfirm=retained(get("official-source-case-confirm"));
  click("official-source-case-confirm");click("official-source-topic-street");click("official-source-street-borrowing");
  const oldSource=retained(get("official-source-link-svanidhi"));
  click("regional-public-confirm");click("regional-vja-inquiry-choice");
  const oldRegion=retained(get("regional-vja-inquiry-link"));
  click("official-source-case-clear");noTopic();noSource();
  const prevented=vi.fn();oldSource({preventDefault:prevented});oldRegion({preventDefault:prevented});
  expect(prevented).toHaveBeenCalledTimes(2);
  act(()=>staleConfirm({preventDefault:prevented}));noSource();
  click("official-source-case-confirm");expect(get("regional-public-area")).toHaveValue("vja");
  expect(screen.queryByTestId("regional-vja-inquiry-link")).toBeNull();
  click("official-source-topic-street");expect(get("official-source-street-borrowing")).not.toBeChecked();
  expect(screen.queryByTestId("official-source-link-svanidhi")).toBeNull();
});

test.each([
  {revision:3}, {id:"12345678-1234-1234-1234-123456789abd"}, {label:"Test bag repair"},
  {workAreaLabel:"Kurnool district, Andhra Pradesh"}, {businessCategory:"custom"}, {ownerId:"synthetic-owner-b"}, {ownerGeneration:8}
])("changed saved case basis requires reconfirmation and retires stale public links: %o",patch=>{
  const ui=render(view());click("official-source-case-confirm");click("official-source-topic-micro");
  const previous=retained(get("official-source-link-esdp"));
  ui.rerender(view({savedCaseScope:{...safeCase,...patch}}));
  noTopic();noSource();const denied=vi.fn();previous({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
  click("official-source-case-confirm");expect(within(get("official-source-topic-directory")).queryAllByRole("link")).toHaveLength(0);
});

test("unverified or private-shaped saved context fails closed rather than substituted or displayed",()=>{
  render(view({savedCaseScope:{...safeCase,label:"Test https://example.invalid/private"}}));
  expect(get("official-source-case-context-held")).toBeVisible();noTopic();noSource();
  expect(nav()).not.toHaveTextContent("example.invalid");
  expect(screen.queryByTestId("official-source-case-confirm")).toBeNull();
});

test("language change also needs fresh case confirmation, and an exact full saved label is only a draft",()=>{
  const ui=render(view());click("official-source-case-confirm");click("official-source-topic-street");click("official-source-street-borrowing");
  const stale=retained(get("official-source-link-svanidhi"));
  ui.rerender(view({language:"te"}));noTopic();noSource();
  const denied=vi.fn();stale({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
  click("official-source-case-confirm");
  expect(get("regional-public-area")).toHaveValue("vja");
  expect(get("regional-saved-work-draft")).toBeVisible();
  expect(screen.queryByTestId("regional-vja-inquiry-link")).toBeNull();
});

function shell(scope:SavedCaseSchemeScope=safeCase){return <F05SupportShell t={getTranslations("en")} language="en"
  silentMode={true} authToken="same-cookie-sentinel" domainPack={FALLBACK_DOMAIN_PACKS[0]}
  sliceFlags={{}} businessLimitInr={0} onCaptionUpdate={()=>{}} savedCaseScope={scope}/>;}

test("F05 rejects stale owner/generation against the actual session even with same cookie sentinel",()=>{
  const ui=render(shell());expect(get("official-source-case-label")).toHaveTextContent(safeCase.label);
  click("official-source-case-confirm");click("official-source-topic-micro");const stale=retained(get("official-source-link-udyam"));
  Object.assign(currentSession,{founderId:"synthetic-owner-b",generation:8});
  ui.rerender(shell());
  expect(get("official-source-saved-case-owner-held")).toBeVisible();
  expect(screen.queryByTestId("official-source-case-label")).toBeNull();
  expect(screen.queryByTestId("f05-official-navigation")).toBeNull();
  expect(screen.queryByText(safeCase.label)).toBeNull();
  const denied=vi.fn();stale({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
  ui.rerender(shell({...safeCase,ownerId:"synthetic-owner-b",ownerGeneration:8,label:"Test bag repair"}));
  expect(get("official-source-case-label")).toHaveTextContent("Test bag repair");noTopic();noSource();
});

test.each([{hideAmounts:true},{hydrating:true},{practiceMode:true},{phase:"guest",founderId:null,authToken:null}])("F05 held/private session cannot reveal saved case context: %o",delta=>{
  Object.assign(currentSession,delta);render(shell());
  expect(screen.queryByTestId("official-source-case-label")).toBeNull();
  expect(screen.queryByTestId("official-source-topic-directory")).toBeNull();
  expect(screen.queryByText(safeCase.label)).toBeNull();
});
