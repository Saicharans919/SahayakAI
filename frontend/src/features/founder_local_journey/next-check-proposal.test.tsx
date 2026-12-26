import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

const initial=location.href;
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();history.replaceState(null,"",initial);});
const get=(id:string)=>screen.getByTestId("local-founder-"+id);
const click=(id:string)=>fireEvent.click(get(id));
const set=(id:string,v:string)=>fireEvent.change(get(id),{target:{value:v}});
const section=()=>screen.queryByTestId("local-founder-decision-basis-section");

test.each([["en","critique","askBuyerAlternative","What do you use instead"],
  ["te","discover","compareNoSpendTasks","రెండు పనులు"],["hi","operate","rehearseBuyerHandover","कागज़ पर"]] as const)(
  "the real local %s visit selects and retires the %s paper check",async(locale,intent,code,label)=>{
  vi.resetModules();vi.stubEnv("VITE_ENABLE_FOUNDER_CANVAS","true");vi.stubEnv("VITE_ENABLE_FOUNDER_LOCAL_JOURNEY","true");
  vi.stubEnv("VITE_ENABLE_FOUNDER_DECISION_REVIEW","false");
  const fetch=vi.fn().mockRejectedValue(new Error("not a network flow")),writes=vi.spyOn(Storage.prototype,"setItem"),db=vi.fn();
  vi.stubGlobal("fetch",fetch);vi.stubGlobal("indexedDB",{open:db});
  history.replaceState(null,"","/#/founder-canvas/private");const {App}=await import("../../App");render(<App/>);
  await screen.findByTestId("private-founder-start",{}, {timeout:5000});
  fireEvent.click(screen.getByTestId("private-founder-language-"+locale));fireEvent.click(screen.getByTestId("private-founder-start"));
  await screen.findByTestId("local-founder-adult",{}, {timeout:5000});click("adult");click("mode-"+intent);
  set("offer","Private fixture 821");set("unit","piece");set("quantity","2");set("minutesPerUnit","10");set("availableMinutes","30");
  set("work","Private area 662");set("sell","Private market 992");set("asOf","2032-05-03");
  click("cash-estimate");set("unitCost","7.25");set("businessCash","20");click("terms-noOther");click("review-offer");
  expect(get("decision-basis-condition")).toHaveAttribute("data-next-check",code);
  expect(get("decision-basis-next-check")).toHaveTextContent(label);
  expect(section()).not.toHaveTextContent(/821|662|992|7\.25/);
  expect(get("decision-basis-evidence")).toHaveAttribute("data-grade","noneAdmitted");
  click("amounts-visibility");expect(section()).toBeNull();click("amounts-visibility");click("edit");expect(section()).toBeNull();
  set("availableMinutes","1");click("terms-noOther");click("review-offer");
  expect(get("decision-basis-condition")).toHaveAttribute("data-next-check","followCondition");
  expect(get("decision-basis-condition")).toHaveAttribute("data-condition","timeOrQuantity");
  expect(screen.queryByTestId("local-founder-decision-basis-next-check")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();expect(db).not.toHaveBeenCalled();
});
