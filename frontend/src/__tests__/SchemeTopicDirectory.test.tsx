import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SchemeTopicDirectory } from "../features/f05_support/SchemeTopicDirectory";

const urls = {
  udyam:"https://udyamregistration.gov.in/Important.aspx",
  esdp:"https://www.msme.gov.in/offerings/schemes-and-services/details/entrepreneurship-and-skill-development-programs-gzMxMTMtQWa",
  vending:"https://indiacode.gov.in/act/46b66bc7-71fa-4675-ad77-372ac3ef875e/details",
  svanidhi:"https://www.pib.gov.in/PressReleasePage.aspx?PRID=2303797&lang=2&reg=48",
} as const;
type Id=keyof typeof urls;
const visit={};
const fetcher=vi.fn(()=>Promise.reject(new Error("Network forbidden in scheme directory")));
let write:unknown, open:unknown;
beforeEach(()=>{
  fetcher.mockClear();vi.stubGlobal("fetch",fetcher);
  write=vi.spyOn(Storage.prototype,"setItem");
  open=vi.spyOn(window,"open").mockImplementation(()=>null);
});
afterEach(()=>{
  try {
    expect(fetcher).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  } finally {cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();}
});
const get=(id:string)=>screen.getByTestId(id);
const click=(id:string)=>fireEvent.click(get(id));
const choose=(id:string)=>click("official-source-topic-"+id);
const card=(id:Id)=>get("official-source-card-"+id);
const link=(id:Id)=>get("official-source-link-"+id);
const absent=(id:Id)=>expect(screen.queryByTestId("official-source-card-"+id)).not.toBeInTheDocument();
function assertCard(id:Id, provenance:string, question:string){
  expect(card(id)).toBeVisible();
  expect(get("official-source-provenance-"+id)).toHaveTextContent(provenance);
  expect(get("official-source-ask-"+id)).toHaveTextContent(question);
  const a=link(id);
  expect(a).toHaveAttribute("href",urls[id]);
  expect(a).toHaveAttribute("target","_blank");
  expect(a).toHaveAttribute("rel","noopener noreferrer");
  expect(a).toHaveAttribute("referrerpolicy","no-referrer");
  expect(new URL((a as HTMLAnchorElement).href).protocol).toBe("https:");
  expect(card(id)).not.toHaveTextContent(/₹|\b(?:approved for you|you are eligible|guaranteed benefit|grant amount)\b/i);
}
function retained(node:HTMLElement){
  const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
  return (node as unknown as Record<string,{onClick:(event:{preventDefault:()=>void})=>void}>)[key].onClick;
}

test.each(["en","te","hi"] as const)("explicit founder topic, source-only references, and independent borrowing opt-in: %s",lang=>{
  const words={
    en:{source:"official information references",udyam:"Ministry of MSME",esdp:"official ESDP programme",vending:"2014",loan:"27 August 2026",
       uAsk:"For the work I do",eAsk:"Is there training",vAsk:"where I actually vend",sAsk:"Before I consider borrowing"},
    te:{source:"అధికారిక సమాచారం ఉన్న లింకులు మాత్రమే",udyam:"MSME మంత్రిత్వ శాఖ",esdp:"ESDP కార్యక్రమం",vending:"2014",loan:"27 ఆగస్టు 2026",
       uAsk:"నేను చేసే పనికి ఉద్యమ్",eAsk:"నా ప్రాంతం దగ్గర శిక్షణ",vAsk:"నేను నిజంగా అమ్మే చోట",sAsk:"రుణం గురించి ఆలోచించే ముందు"},
    hi:{source:"सरकारी जानकारी के लिंक हैं",udyam:"MSME मंत्रालय",esdp:"ESDP कार्यक्रम",vending:"2014",loan:"27 अगस्त 2026",
       uAsk:"मेरे काम के लिए उद्यम",eAsk:"मेरे काम के लिए पास में ट्रेनिंग",vAsk:"असल में सामान बेचता/बेचती हूँ",sAsk:"कर्ज़ लेने पर विचार करने से पहले"}
  }[lang];
  render(<SchemeTopicDirectory language={lang} visit={visit} currentVisit={()=>true}/>);
  const directory=get("official-source-topic-directory");
  expect(directory).toHaveAttribute("lang",lang);
  expect(directory).toHaveTextContent(words.source);
  expect(within(directory).queryAllByRole("link")).toHaveLength(0);
  choose("micro");
  expect(get("official-source-topic-micro")).toHaveAttribute("aria-pressed","true");
  assertCard("udyam",words.udyam,words.uAsk);
  assertCard("esdp",words.esdp,words.eAsk);
  absent("svanidhi");absent("vending");
  expect(within(directory).getAllByRole("link")).toHaveLength(2);
  choose("street");
  absent("udyam");absent("esdp");absent("svanidhi");
  assertCard("vending",words.vending,words.vAsk);
  expect(get("official-source-street-borrowing")).not.toBeChecked();
  click("official-source-street-borrowing");
  assertCard("svanidhi",words.loan,words.sAsk);
  click("official-source-street-borrowing");absent("svanidhi");
  choose("other");expect(get("official-source-topic-no-match")).toBeVisible();
  expect(within(directory).queryAllByRole("link")).toHaveLength(0);
  click("official-source-topic-clear");
  expect(screen.queryByTestId("official-source-topic-no-match")).not.toBeInTheDocument();
  expect(within(directory).queryAllByRole("link")).toHaveLength(0);
});

test("withdrawing borrowing or switching back to vending never revives a previous credit link",()=>{
  render(<SchemeTopicDirectory language="en" visit={visit} currentVisit={()=>true}/>);
  choose("street");click("official-source-street-borrowing");const stale=retained(link("svanidhi"));
  click("official-source-street-borrowing");click("official-source-street-borrowing");
  const blocked=vi.fn();stale({preventDefault:blocked});expect(blocked).toHaveBeenCalledOnce();
  choose("micro");choose("street");
  expect(get("official-source-street-borrowing")).not.toBeChecked();absent("svanidhi");
  stale({preventDefault:blocked});expect(blocked).toHaveBeenCalledTimes(2);
});

test("stale card and topic callbacks fail closed across explicit area and scope changes",()=>{
  const next={};
  let active=true;
  const currentVisit=()=>active;
  const view=render(<SchemeTopicDirectory language="en" visit={visit} currentVisit={currentVisit}/>);
  choose("micro");const oldCard=retained(link("esdp"));const oldChoose=retained(get("official-source-topic-street"));
  choose("other");choose("micro");
  const denied=vi.fn();
  oldCard({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
  act(()=>oldChoose({preventDefault:denied}));expect(get("official-source-topic-micro")).toHaveAttribute("aria-pressed","true");
  const validCard=retained(link("esdp"));
  active=false;validCard({preventDefault:denied});expect(denied).toHaveBeenCalledTimes(2);
  active=true;view.rerender(<SchemeTopicDirectory language="en" visit={next} currentVisit={currentVisit}/>);
  absent("esdp");expect(get("official-source-topic-micro")).toHaveAttribute("aria-pressed","false");
  validCard({preventDefault:denied});expect(denied).toHaveBeenCalledTimes(3);
});

test("language change retires opt-in; a new explicit choice and borrowing opt-in are required",()=>{
  const active=()=>true;
  const view=render(<SchemeTopicDirectory language="en" visit={visit} currentVisit={active}/>);
  choose("street");click("official-source-street-borrowing");
  const stale=retained(link("svanidhi"));
  view.rerender(<SchemeTopicDirectory language="te" visit={visit} currentVisit={active}/>);
  absent("svanidhi");absent("vending");
  choose("street");expect(get("official-source-street-borrowing")).not.toBeChecked();
  const denied=vi.fn();stale({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
});

test("unmount revokes retained explicit source click",()=>{
  const view=render(<SchemeTopicDirectory language="en" visit={visit} currentVisit={()=>true}/>);
  choose("micro");const old=retained(link("udyam"));
  view.unmount();const denied=vi.fn();old({preventDefault:denied});expect(denied).toHaveBeenCalledOnce();
});
