import "@testing-library/jest-dom/vitest";
import {cleanup, fireEvent, render, screen} from "@testing-library/react";
import {afterEach, expect, test, vi} from "vitest";
import {RegionalPublicLinks} from "../features/f05_support/RegionalPublicLinks";

const links = {
  hyd: "https://hyderabad.telangana.gov.in/economy/",
  wgl: "https://warangal.telangana.gov.in/industries/",
  hnm: "https://ipass.telangana.gov.in/Industries/keyContacts1.aspx",
  vja: "https://vijayawada.cdma.ap.gov.in/ulbprofile/vijayawada/services/",
  mkp: "https://markapur.cdma.ap.gov.in/ulbprofile/markapur/services",
  knl: "https://kurnool.ap.gov.in/industries/",
};
afterEach(() => {cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();});
const choose = (value: string) => fireEvent.change(screen.getByTestId("regional-public-area"), {target:{value}});
const confirm = () => fireEvent.click(screen.getByTestId("regional-public-confirm"));
const link = () => screen.queryByTestId("regional-public-link");

test.each(["en", "te", "hi"] as const)("only an explicitly confirmed public work area offers its fixed link in %s", language => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  const write = vi.spyOn(Storage.prototype,"setItem");
  render(<RegionalPublicLinks language={language} visit={{}} currentVisit={()=>true}/>);
  const details = screen.getByTestId("regional-public-links") as HTMLDetailsElement;
  expect(details.open).toBe(false);
  expect(link()).toBeNull();
  for (const [area, url] of Object.entries(links)) {
    choose(area); expect(link()).toBeNull();
    confirm(); const a = link();
    expect(a).toHaveAttribute("href",url);
    expect(a).toHaveAttribute("target","_blank");
    expect(a).toHaveAttribute("rel","noopener noreferrer");
    expect(a).toHaveAttribute("referrerpolicy","no-referrer");
  }
  choose("unsure"); expect(link()).toBeNull();
  expect(screen.queryByTestId("regional-public-confirm")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();expect(write).not.toHaveBeenCalled();
});

test("close, locale and visit edits invalidate confirmation; stale visit cannot reveal a link", () => {
  let active = true;const visit={};
  const ui=render(<RegionalPublicLinks language="en" visit={visit} currentVisit={()=>active}/>);
  choose("hyd");confirm();expect(link()).not.toBeNull();
  fireEvent(screen.getByTestId("regional-public-links"),new Event("toggle"));expect(link()).toBeNull();
  choose("hnm");confirm();expect(link()).not.toBeNull();
  ui.rerender(<RegionalPublicLinks language="te" visit={visit} currentVisit={()=>active}/>);expect(link()).toBeNull();
  choose("knl");confirm();expect(link()).not.toBeNull();
  ui.rerender(<RegionalPublicLinks language="te" visit={{}} currentVisit={()=>active}/>);expect(link()).toBeNull();
  choose("wgl");active=false;confirm();expect(link()).toBeNull();
});

test("changing and returning to the same area requires a fresh confirmation", () => {
 const visit={};render(<RegionalPublicLinks language="en" visit={visit} currentVisit={()=>true}/>);
 choose("hyd");const button=screen.getByTestId("regional-public-confirm");
 const prop=Object.keys(button).find(key=>key.startsWith("__reactProps$"))!;
 const previous=(button as unknown as Record<string,{onClick:()=>void}>)[prop].onClick;
 choose("wgl");choose("hyd");previous();expect(link()).toBeNull();
 confirm();expect(link()).toHaveAttribute("href", links.hyd);
});

test("establishment links only use confirmed Markapur work scope and separately opted-in food activity; retained callbacks cannot navigate after withdrawal",()=>{
  const visit={};let current=true;
  const view=render(<RegionalPublicLinks language="en" visit={visit} currentVisit={()=>current} purpose="establishment"/>);
  const details=screen.getByTestId("regional-public-links") as HTMLDetailsElement;details.open=true;
  choose("hyd");expect(link()).toBeNull();
  choose("unsure");expect(screen.queryByTestId("regional-public-confirm")).toBeNull();
  choose("mkp");confirm();expect(link()).toHaveAttribute("href","https://markapur.cdma.ap.gov.in/services");
  const retained=(node:HTMLElement)=>{
    const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
    return (node as unknown as Record<string,{onClick:(e:{preventDefault:()=>void})=>void}>)[key].onClick;
  };
  const municipal=retained(link()!);
  fireEvent.click(screen.getByTestId("regional-food-choice"));
  const oldFood=retained(screen.getByTestId("regional-food-link"));
  fireEvent.click(screen.getByTestId("regional-food-choice"));
  fireEvent.click(screen.getByTestId("regional-food-choice"));
  const preventDefault=vi.fn();oldFood({preventDefault});expect(preventDefault).toHaveBeenCalledOnce();
  current=false;municipal({preventDefault});expect(preventDefault).toHaveBeenCalledTimes(2);
  current=true;view.rerender(<RegionalPublicLinks language="te" visit={visit} currentVisit={()=>current} purpose="establishment"/>);
  expect(link()).toBeNull();expect(screen.queryByTestId("regional-food-link")).toBeNull();
});

test.each(["en","te","hi"] as const)("national food link independently requires opt-in without known Markapur work scope in %s", language=>{
  const visit={};render(<RegionalPublicLinks language={language} visit={visit} currentVisit={()=>true} purpose="establishment"/>);
  const details=screen.getByTestId("regional-public-links") as HTMLDetailsElement;details.open=true;
  const food=()=>screen.getByTestId("regional-food-choice");
  expect(food()).not.toBeChecked();expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.click(food());expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
  expect(link()).toBeNull();
  choose("unsure");expect(food()).not.toBeChecked();expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.click(food());expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
  expect(link()).toBeNull();expect(screen.queryByTestId("regional-public-confirm")).toBeNull();
  choose("mkp");expect(food()).not.toBeChecked();expect(screen.queryByTestId("regional-food-link")).toBeNull();
  confirm();expect(link()).not.toBeNull();expect(screen.queryByTestId("regional-food-link")).toBeNull();
});

test.each(["en","te","hi"] as const)("optional MEPMA guidance requires exact Markapur work confirmation and deliberate desire for support in %s", language=>{
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const writes=vi.spyOn(Storage.prototype,"setItem");
  const visit={};let active=true;
  const view=render(<RegionalPublicLinks language={language} visit={visit} currentVisit={()=>active} purpose="establishment"/>);
  (screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;
  const support=()=>screen.queryByTestId("regional-mepma-choice"), href=()=>screen.queryByTestId("regional-mepma-link");
  expect(support()).toBeNull();expect(href()).toBeNull();
  choose("unsure");expect(support()).toBeNull();
  fireEvent.click(screen.getByTestId("regional-food-choice"));expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");expect(href()).toBeNull();
  choose("mkp");expect(support()).toBeNull();confirm();
  expect(support()).not.toBeChecked();expect(href()).toBeNull();
  fireEvent.click(support()!);
  expect(href()).toHaveAttribute("href","https://www.apmepma.gov.in/");
  expect(href()).toHaveAttribute("target","_blank");expect(href()).toHaveAttribute("rel","noopener noreferrer");expect(href()).toHaveAttribute("referrerpolicy","no-referrer");
  expect(screen.getByTestId("regional-mepma-source")).toHaveTextContent("2026-12-31");
  expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.click(screen.getByTestId("regional-food-choice"));expect(href()).not.toBeNull();
  const node=href()!;
  const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
  const previous=(node as unknown as Record<string,{onClick:(e:{preventDefault:()=>void})=>void}>)[key].onClick;
  fireEvent.click(support()!);expect(href()).toBeNull();expect(screen.getByTestId("regional-food-link")).not.toBeNull();
  fireEvent.click(support()!);
  const preventDefault=vi.fn();previous({preventDefault});expect(preventDefault).toHaveBeenCalledOnce();
  choose("unsure");expect(href()).toBeNull();expect(support()).toBeNull();
  choose("mkp");confirm();expect(support()).not.toBeChecked();expect(href()).toBeNull();
  fireEvent.click(support()!);
  const current=href()!;const currentKey=Object.keys(current).find(k=>k.startsWith("__reactProps$"))!;
  const currentClick=(current as unknown as Record<string,{onClick:(e:{preventDefault:()=>void})=>void}>)[currentKey].onClick;
  active=false;currentClick({preventDefault});expect(preventDefault).toHaveBeenCalledTimes(2);
  view.rerender(<RegionalPublicLinks language={language} visit={{}} currentVisit={()=>true} purpose="establishment"/>);
  expect(href()).toBeNull();expect(support()).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});

const kurnoolServices = "https://kurnool.cdma.ap.gov.in/ulbprofile/kurnool/services/";
const kLink = () => screen.queryByTestId("regional-kurnool-link");
const kChoice = () => screen.queryByTestId("regional-kurnool-choice");

test.each(["en","te","hi"] as const)("Kurnool city: confirm actual work area, then separately request a municipal inquiry in %s", language => {
  const fetcher=vi.fn();vi.stubGlobal("fetch",fetcher);
  const writes=vi.spyOn(Storage.prototype,"setItem");
  render(<RegionalPublicLinks language={language} visit={{}} currentVisit={()=>true} purpose="establishment"/>);
  (screen.getByTestId("regional-public-links") as HTMLDetailsElement).open=true;
  expect((screen.getByTestId("regional-public-area") as HTMLSelectElement).value).toBe("");
  expect(kChoice()).toBeNull();expect(kLink()).toBeNull();
  // Generic district ID is not a municipal work-area option in this flow.
  choose("knl");expect(screen.queryByTestId("regional-public-confirm")).toBeNull();
  choose("knl-city");expect(kChoice()).toBeNull();expect(link()).toBeNull();confirm();
  expect(kChoice()).not.toBeChecked();expect(kLink()).toBeNull();expect(link()).toBeNull();
  expect(screen.queryByTestId("regional-mepma-choice")).toBeNull();
  fireEvent.click(kChoice()!);
  expect(kLink()).toHaveAttribute("href",kurnoolServices);
  expect(kLink()).toHaveAttribute("rel","noopener noreferrer");expect(kLink()).toHaveAttribute("referrerpolicy","no-referrer");
  expect(screen.getByTestId("regional-kurnool-source")).toHaveTextContent("2027-01-01");
  expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.click(screen.getByTestId("regional-food-choice"));
  expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
  fireEvent.click(kChoice()!);expect(kLink()).toBeNull();expect(screen.getByTestId("regional-food-link")).toBeInTheDocument();
  choose("mkp");confirm();
  expect(kChoice()).toBeNull();expect(kLink()).toBeNull();expect(link()).toHaveAttribute("href","https://markapur.cdma.ap.gov.in/services");
  expect(screen.getByTestId("regional-mepma-choice")).not.toBeChecked();expect(screen.queryByTestId("regional-food-link")).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();
});

test("Kurnool referral retires across withdraw, re-confirm, collapse, locale, visit and unmount",()=>{
  const visit={};let active=true;
  const props={language:"en" as const,visit,currentVisit:()=>active,purpose:"establishment" as const};
  const ui=render(<RegionalPublicLinks {...props}/>);
  const details=screen.getByTestId("regional-public-links") as HTMLDetailsElement;details.open=true;
  const pick=()=>{choose("knl-city");confirm();expect(kChoice()).not.toBeChecked();fireEvent.click(kChoice()!);};
  const retained=()=>{const node=kLink()!;const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
    return (node as unknown as Record<string,{onClick:(event:{preventDefault:()=>void})=>void}>)[key].onClick;};
  const blocked=(fn:ReturnType<typeof retained>)=>{const preventDefault=vi.fn();fn({preventDefault});expect(preventDefault).toHaveBeenCalledOnce();};
  pick();const first=retained();fireEvent.click(kChoice()!);fireEvent.click(kChoice()!);blocked(first);
  const second=retained();choose("unsure");pick();blocked(second);
  const third=retained();details.open=false;fireEvent(details,new Event("toggle"));expect(kLink()).toBeNull();expect(kChoice()).toBeNull();
  details.open=true;pick();blocked(third);
  const fourth=retained();ui.rerender(<RegionalPublicLinks {...props} language="te"/>);expect(kLink()).toBeNull();pick();blocked(fourth);
  const fifth=retained();ui.rerender(<RegionalPublicLinks {...props} language="te" visit={{}}/>);expect(kLink()).toBeNull();pick();blocked(fifth);
  const final=retained();active=false;blocked(final);active=true;ui.unmount();blocked(final);
});

test("district interest does not survive same-destination scope, locale or visit changes",()=>{
  let active=true; const visit={};
  const props={language:"en" as const,visit,currentVisit:()=>active,purpose:"establishment" as const};
  const view=render(<RegionalPublicLinks {...props}/>);
  const details=screen.getByTestId("regional-public-links") as HTMLDetailsElement; details.open=true;
  const pick=(id:string)=>{choose(id);confirm();fireEvent.click(screen.getByTestId(`regional-${id}-inquiry-choice`));};
  const retain=(id:string)=>{
    const node=screen.getByTestId(`regional-${id}-inquiry-link`);
    const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;
    return (node as unknown as Record<string,{onClick:(e:{preventDefault:()=>void})=>void}>)[key].onClick;
  };
  const blocked=(fn:ReturnType<typeof retain>)=>{const preventDefault=vi.fn();fn({preventDefault});expect(preventDefault).toHaveBeenCalledOnce();};
  pick("hyd");const first=retain("hyd");pick("wgl");blocked(first);
  const second=retain("wgl");pick("hnm");blocked(second);
  const third=retain("hnm");view.rerender(<RegionalPublicLinks {...props} language="hi"/>);blocked(third);
  pick("vja");const fourth=retain("vja");view.rerender(<RegionalPublicLinks {...props} language="hi" visit={{}}/>);blocked(fourth);
  pick("vja");const fifth=retain("vja");details.open=false;fireEvent(details,new Event("toggle"));blocked(fifth);
  details.open=true;pick("hyd");const last=retain("hyd");active=false;blocked(last);active=true;view.unmount();blocked(last);
});
