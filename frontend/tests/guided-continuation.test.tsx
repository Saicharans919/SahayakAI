import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,afterAll,beforeAll,expect,it,vi} from "vitest";

const languages=["en","hi","te"] as const;
let BlueprintApp: typeof import("../src/BlueprintApp").BlueprintApp;
beforeAll(async()=>{
 vi.stubEnv("VITE_RENDER_AUTH_TEST","true");vi.stubEnv("VITE_RENDER_READ_ONLY_STAGING","false");
 vi.stubEnv("VITE_ENABLE_LOCAL_OPENING_VOICE","false");vi.stubEnv("VITE_ENABLE_LOCAL_DECISION_READ_ALOUD","false");
 ({BlueprintApp}=await import("../src/BlueprintApp"));
});
afterAll(()=>vi.unstubAllEnvs());
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();history.replaceState(null,"","/")});
const g=(s:string)=>screen.getByTestId("local-founder-"+s),q=(s:string)=>screen.queryByTestId("local-founder-"+s);
const click=(s:string)=>fireEvent.click(g(s)),write=(s:string,value:string)=>fireEvent.change(g(s),{target:{value}});
const callback=(s:string)=>{const node=g(s),prop=Object.keys(node).find(key=>key.startsWith("__reactProps$"))!;return (node as unknown as Record<string,{onClick:()=>void}>)[prop].onClick};
async function reviewed(locale:typeof languages[number],mode:"discover"|"critique", idea="Fictional bag repair",unit="bag",work="Kurnool district"){
 const network=vi.fn().mockRejectedValue(Error("No egress"));vi.stubGlobal("fetch",network);
 const storage=vi.spyOn(Storage.prototype,"setItem"),db=vi.fn();vi.stubGlobal("indexedDB",{open:db});
 render(<BlueprintApp/>);fireEvent.click(screen.getByTestId("start-select-"+locale));expect(screen.getByTestId("authenticated-test-notice")).toBeVisible();fireEvent.click(screen.getByTestId("audience-adult"));
 await screen.findByTestId("local-founder-route",{},{timeout:20000});
 click("mode-"+mode);
 if(mode==="discover"){click("skill-cook");click("skill-idea-0");click("buyer-open");click("buyer-hypothesis");click("buyer-review");expect(g("buyer-result")).toHaveAttribute("data-source-status","notDemandEvidence");}
 else write("offer",idea);
 click("step-next");if(q("unit"))write("unit",unit);write("quantity","3");write("availableMinutes","120");write("minutesPerUnit","30");
 click("step-next");write("work",work);click("cash-noSpend");click("review-offer");
 expect(g("route")).toHaveAttribute("data-stage","review");
 const verifyNoIo=()=>{expect(network).not.toHaveBeenCalled();expect(storage).not.toHaveBeenCalled();expect(db).not.toHaveBeenCalled();};
 return verifyNoIo;
}
for(const locale of languages){
 it("guided discovery, one setup question, and a clean daily practice in "+locale,async()=>{
  const noIo=await reviewed(locale,"discover");
  const detail=g("setup-toggle").parentElement as HTMLDetailsElement;expect(detail.open).toBe(false);
  detail.open=true;expect(g("setup-phase").querySelectorAll("option")).toHaveLength(12);
  const before=g("setup-question").textContent;write("setup-phase","8");expect(g("setup-question").textContent).not.toBe(before);
  click("daily-open");const retained=callback("daily-confirm");click("daily-cancel");act(()=>retained());expect(g("route")).toHaveAttribute("data-stage","review");
  click("daily-open");click("daily-confirm");expect(g("route")).toHaveAttribute("data-stage","offer");expect(q("guided-continuation")).toBeNull();expect(q("receipt")).toBeNull();
  // This is the original existing-business entry, but without an account or
  // transferred words/cash. A founder can perform a whole separate rehearsal.
  click("private-one-order");expect(g("offer")).toHaveValue("");write("offer","New fictional order");
  click("step-next");expect(g("quantity")).toHaveValue("");write("unit","bag");write("quantity","2");write("availableMinutes","60");write("minutesPerUnit","20");
  click("step-next");expect(g("work")).toHaveValue("");click("cash-noSpend");click("review-offer");click("begin-practice");click("handover-handedOver");click("payment-unpaid");click("next-receipt");
  expect(g("receipt")).toHaveAttribute("data-reason","collectionOpen");click("exit");expect(q("route")).toBeNull();noIo();
 });
 it("guided known idea, Hide retires retained continuation and resets disclosure in "+locale,async()=>{
  const noIo=await reviewed(locale,"critique");
  const detail=g("setup-toggle").parentElement as HTMLDetailsElement;detail.open=true;
  write("setup-phase","11");click("daily-open");const retained=callback("daily-confirm");
  click("amounts-visibility");expect(q("guided-continuation")).toBeNull();act(()=>retained());click("amounts-visibility");
  expect(g("route")).toHaveAttribute("data-stage","review");expect((g("setup-toggle").parentElement as HTMLDetailsElement).open).toBe(false);expect(g("setup-phase")).toHaveValue("0");expect(q("daily-confirm")).toBeNull();
  click("daily-open");const old=callback("daily-confirm");click("edit");act(()=>old());expect(g("route")).toHaveAttribute("data-stage","offer");expect(g("offer")).toHaveValue("Fictional bag repair");
  noIo();
 });
}
it("a previously reviewed fictional receipt never carries data into daily practice",async()=>{
 const noIo=await reviewed("en","critique");
 click("begin-practice");click("handover-handedOver");click("payment-unpaid");click("next-receipt");
 expect(g("receipt")).toHaveAttribute("data-reason","collectionOpen");expect(q("setup-toggle")).toBeNull();
 click("daily-open");click("daily-confirm");click("private-one-order");expect(g("offer")).toHaveValue("");
 expect(q("receipt")).toBeNull();noIo();
});
it("ordinary main guided entry keeps the same no-account bridge",async()=>{
 vi.resetModules();vi.stubEnv("VITE_RENDER_AUTH_TEST","false");
 const {BlueprintApp:MainEntry}=await import("../src/BlueprintApp");
 const network=vi.fn().mockRejectedValue(Error("No egress"));vi.stubGlobal("fetch",network);
 render(<MainEntry/>);fireEvent.click(screen.getByTestId("start-select-en"));fireEvent.click(screen.getByTestId("audience-adult"));await screen.findByTestId("local-founder-route",{},{timeout:20000});
 click("mode-critique");write("offer","Fictional book repair");click("step-next");write("unit","book");write("quantity","2");write("availableMinutes","60");write("minutesPerUnit","20");click("step-next");click("cash-noSpend");click("review-offer");
 expect(g("guided-continuation")).toBeVisible();click("daily-open");click("daily-confirm");expect(g("route")).toHaveAttribute("data-stage","offer");expect(g("offer")).toHaveValue("");expect(q("guided-continuation")).toBeNull();expect(network).not.toHaveBeenCalled();
});

for(const locale of languages){
 it("setup offers a direct permit check and opt-in food platform links; changing topic or hiding retires them "+locale,async()=>{
  const noIo=await reviewed(locale,"critique","Fictional home cloud kitchen, Zomato, ₹5000, no loan","meal","Markapur");
  const detail=g("setup-toggle").parentElement as HTMLDetailsElement;detail.open=true;
  write("setup-phase","5");click("setup-open-check");
  const cost=await screen.findByTestId("local-founder-cycle-cap",{},{timeout:20000});expect(cost).toBeVisible();expect(cost).toHaveFocus();expect(cost).toHaveValue("");
  write("setup-phase","8");click("setup-open-check");
  expect((g("review-details").parentElement as HTMLDetailsElement).open).toBe(true);
  expect(g("permit-topic")).toHaveAttribute("aria-expanded","true");
  expect(screen.getByTestId("regional-public-links")).toHaveAttribute("open");
  const area=screen.getByTestId("regional-public-area");expect(area).toBeVisible();expect(area).toHaveFocus();expect(area).toHaveValue("");
  const food=screen.getByTestId("regional-food-choice");expect(food).toBeVisible();expect(food).not.toBeChecked();
  expect(screen.queryByTestId("regional-public-link")).toBeNull();expect(screen.queryByTestId("regional-food-link")).toBeNull();
  fireEvent.change(area,{target:{value:"mkp"}});expect(screen.queryByTestId("regional-public-link")).toBeNull();
  fireEvent.click(screen.getByTestId("regional-public-confirm"));
  expect(screen.getByTestId("regional-public-link")).toHaveAttribute("href","https://markapur.cdma.ap.gov.in/services");
  expect(screen.queryByTestId("regional-food-link")).toBeNull();fireEvent.click(food);
  expect(screen.getByTestId("regional-food-link")).toHaveAttribute("href","https://foscos.fssai.gov.in/");
  write("setup-phase","9");expect(q("food-channel-choice")).not.toBeNull();
  expect(screen.queryByTestId("food-delivery-channel-resources")).toBeNull();
  click("food-channel-zomato");expect(g("food-channel-zomato")).toHaveAttribute("aria-pressed","true");
  expect(screen.getByTestId("food-delivery-partner-app")).toHaveAttribute("href","https://play.google.com/store/apps/details?id=com.application.services.partner");
  expect(screen.getByTestId("food-delivery-partner-terms")).toHaveAttribute("href","https://www.eternal.com/policies/online-ordering/");
  write("setup-phase","6");expect(q("food-channel-choice")).toBeNull();
  write("setup-phase","9");expect(g("food-channel-zomato")).toHaveAttribute("aria-pressed","false");
  click("food-channel-swiggy");expect(screen.getByTestId("food-delivery-partner-app")).toHaveAttribute("href","https://play.google.com/store/apps/details?id=in.swiggy.partnerapp");
  expect(screen.queryByTestId("food-delivery-partner-terms")).toBeNull();click("amounts-visibility");expect(q("food-channel-choice")).toBeNull();
  click("amounts-visibility");const revealed=g("setup-toggle").parentElement as HTMLDetailsElement;revealed.open=true;write("setup-phase","9");expect(g("food-channel-swiggy")).toHaveAttribute("aria-pressed","false");noIo();
 });
}
