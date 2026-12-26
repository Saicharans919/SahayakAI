import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderCanvasView from "./index";
import { canvasCopy } from "./copy";
import { formatPaise, type CanvasLocale } from "./model";

afterEach(cleanup);

const locales: CanvasLocale[] = ["te", "hi", "en"];
const get = (part: string) => screen.getByTestId("founder-canvas-" + part);
const click = (part: string) => fireEvent.click(get(part));
const type = (part: string, value: string) => fireEvent.change(get(part), { target: { value } });

test.each(locales)("calls entered costs estimates, counts each stated item once, and keeps blanks distinct from zero in %s", locale => {
  const c = canvasCopy[locale];
  const props = { locale, onExit: vi.fn() };
  const canvas = render(<FounderCanvasView {...props} hideAmounts={false} />);
  click("adult"); click("begin");
  type("idea", "Show a made-up reusable mailer");
  click("next-trial");
  type("trial", "Rehearse packing small items");
  type("unit", "packet"); type("qty", "2");
  click("next-cost");
  expect(screen.getByText(c.assumption)).toBeVisible();

  type("perUnit", "10.05");
  click("add-cost");
  type("cost-line-1-item", "Extra setup material");
  type("cost-line-1-amount", "2.00");
  click("add-cost");
  type("cost-line-2-item", "Separate per-packet material");
  type("cost-line-2-phase", "perTrialUnit");
  click("calculate");

  expect(get("estimate-result")).toHaveFocus();
  expect(get("setupSum-label")).toHaveTextContent(c.partialSetup);
  expect(get("setupSum")).toHaveAttribute("data-paise", "200");
  expect(get("trialSum-label")).toHaveTextContent(c.partialTrial);
  expect(get("trialSum")).toHaveAttribute("data-paise", "2010");
  expect(get("total")).toHaveTextContent(c.unknown);
  expect(get("total")).not.toHaveAttribute("data-paise");
  expect(get("cost-line-2-result")).toHaveAttribute("data-reason", "amountMissing");
  expect(get("estimate-result")).toHaveAttribute("data-status", "unknown");

  type("setup", "0");
  type("cost-line-2-amount", "0");
  expect(screen.queryByTestId("founder-canvas-estimate-result")).not.toBeInTheDocument();
  click("calculate");
  expect(get("estimate-result")).toHaveAttribute("data-status", "complete");
  expect(get("cost-line-2-result")).toHaveAttribute("data-paise", "0");
  expect(get("setupSum-label")).toHaveTextContent(c.setupSum);
  expect(get("trialSum-label")).toHaveTextContent(c.trialSum);
  expect(get("total-label")).toHaveTextContent(c.total);
  expect(get("total")).toHaveAttribute("data-paise", "2210");
  expect(get("total")).toHaveTextContent(formatPaise(2210, locale));

  canvas.rerender(<FounderCanvasView {...props} hideAmounts={true} />);
  expect(screen.queryByTestId("founder-canvas-estimate-result")).not.toBeInTheDocument();
  expect(screen.queryByTestId("founder-canvas-setup")).not.toBeInTheDocument();
});
