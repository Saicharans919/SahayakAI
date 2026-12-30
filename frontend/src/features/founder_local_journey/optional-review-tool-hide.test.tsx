import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "./index";

// Load the actual route in collection, but hold its separate lazy module.
// No timeout inflation or artificial delay: resolve exactly after real Hide.
const pending = vi.hoisted(() => {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release, mounted: vi.fn() };
});
vi.mock("./reviewed-purchase-line", async () => {
  await pending.promise;
  return { ReviewedPurchaseLine: () => { pending.mounted(); return <p>Retired private cost data</p>; } };
});
afterEach(() => { pending.release(); cleanup(); });

test("Hide on the real founder review retires an unresolved purchase tool", async () => {
  render(<FounderLocalJourney initialLocale="en" adultConfirmed onExit={()=>{}}/>);
  const g=(id:string)=>screen.getByTestId("local-founder-"+id);
  const click=(id:string)=>fireEvent.click(g(id));
  const write=(id:string,value:string)=>fireEvent.change(g(id),{target:{value}});
  click("mode-critique");write("offer","Fictional private offer");write("unit","bag");write("quantity","2");
  write("availableMinutes","60");write("minutesPerUnit","20");click("cash-estimate");
  write("unitCost","10");write("businessCash","100");click("terms-noOther");click("review-offer");
  expect(g("cost-check-loading")).toBeVisible();
  expect(g("authored-offer")).toHaveTextContent("Fictional private offer");
  click("amounts-visibility");
  expect(screen.queryByText("Fictional private offer",{exact:true})).toBeNull();
  await act(async()=>pending.release());
  expect(pending.mounted).not.toHaveBeenCalled();
  expect(screen.queryByText("Retired private cost data")).toBeNull();
  expect(screen.queryByTestId("local-founder-purchase-check")).toBeNull();
});
