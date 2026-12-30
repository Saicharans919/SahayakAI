import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { ComponentType } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { lazyReviewTool, OptionalReviewTool } from "./optional-review-tool";

afterEach(cleanup);
test("deferred cost load never suspends the main no-spend action", async () => {
  type Props = { locale: "en" };
  let release!: (m: { default: ComponentType<Props> }) => void;
  const pending = new Promise<{ default: ComponentType<Props> }>(resolve => { release = resolve; });
  const loader = vi.fn(() => pending), Tool = lazyReviewTool(loader);
  const primary = <button>Check buyers without spending</button>;
  const view = render(<>{primary}</>);
  expect(loader).not.toHaveBeenCalled();
  view.rerender(<>{primary}<OptionalReviewTool locale="en"><Tool locale="en" /></OptionalReviewTool></>);
  expect(loader).toHaveBeenCalledOnce();
  expect(screen.getByRole("button", {name:"Check buyers without spending"})).toBeEnabled();
  expect(screen.getByTestId("local-founder-cost-check-loading")).toBeVisible();
  await act(async () => { release({ default: () => <button>Open reviewed cost check</button> }); });
  expect(await screen.findByRole("button",{name:"Open reviewed cost check"})).toBeVisible();
  expect(screen.queryByTestId("local-founder-cost-check-loading")).toBeNull();
});
test.each(["en","te","hi"] as const)("a missing %s optional chunk gives a localized hold, no reviewed result or retry", async locale => {
  const loader = vi.fn(() => Promise.reject(Error("private module failure")));
  const Tool = lazyReviewTool<{locale:typeof locale}>(loader);
  render(<><button>Continue no-spend</button><OptionalReviewTool locale={locale}><Tool locale={locale}/></OptionalReviewTool></>);
  const held=await screen.findByTestId("local-founder-cost-check-held");
  expect(held).toHaveAttribute("lang", locale);
  expect(held).not.toHaveTextContent("private module failure");
  expect(screen.getByRole("button", {name:"Continue no-spend"})).toBeEnabled();
  expect(loader).toHaveBeenCalledOnce();
  expect(screen.queryByTestId("local-founder-purchase-verified-total")).toBeNull();
});

test("retiring a pending optional import cannot mount an old cost tool", async () => {
  type Props = {locale:"en"};
  let release!: (m:{default:ComponentType<Props>})=>void;
  const mounted=vi.fn(), Tool=lazyReviewTool(() => new Promise<{default:ComponentType<Props>}>(resolve => {release=resolve;}));
  const view=render(<OptionalReviewTool locale="en"><Tool locale="en"/></OptionalReviewTool>);
  expect(screen.getByTestId("local-founder-cost-check-loading")).toBeVisible();
  view.rerender(<p>Review closed</p>);
  await act(async()=>release({default:()=>{mounted();return <button>Retired cost command</button>;}}));
  expect(mounted).not.toHaveBeenCalled();
  expect(screen.getByText("Review closed")).toBeVisible();
  expect(screen.queryByRole("button",{name:"Retired cost command"})).toBeNull();
});
