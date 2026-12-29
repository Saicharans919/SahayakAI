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
