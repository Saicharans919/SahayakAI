import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { founderQuestionFixture } from "../../voice/transcriptPractice";

let Canvas: typeof import("./index").default;
beforeAll(async () => {
  vi.stubEnv("VITE_ENABLE_FOUNDER_TRANSCRIPT_FIXTURE", "true");
  Canvas = (await import("./index")).default;
});
afterAll(() => vi.unstubAllEnvs());
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); });

const noop = () => {};
const get = (id: string) => screen.getByTestId("founder-canvas-" + id);
const find = (id: string) => screen.queryByTestId("founder-canvas-" + id);
const wait = (id: string) => screen.findByTestId("founder-canvas-" + id);
const click = (id: string) => fireEvent.click(get(id));
const change = (id: string, value: string) => fireEvent.change(get(id), { target: { value } });
function adult() {
  expect(find("transcript-sample")).not.toBeInTheDocument();
  click("adult");
  click("begin");
}
function question(open: boolean) {
  const panel = get("question-panel") as HTMLDetailsElement;
  panel.open = open;
  fireEvent(panel, new Event("toggle"));
}
async function reveal() {
  question(true);
  await wait("transcript-show");
}
function review() {
  click("transcript-show");
  click("transcript-review");
}

it("previews, reviews, then inserts only into the actual blank question; it never checks it automatically", async () => {
  const fetchCall = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network not allowed"));
  render(<Canvas locale="te" hideAmounts={false} onExit={noop} />);
  adult();
  await reveal();
  click("transcript-show");
  expect(get("transcript-preview")).toHaveTextContent(founderQuestionFixture);
  expect(get("transcript-preview")).toHaveFocus();
  expect(get("question-input")).toHaveValue("");
  expect(find("transcript-insert")).not.toBeInTheDocument();
  expect(find("question-result")).not.toBeInTheDocument();

  click("transcript-review");
  expect(get("transcript-insert")).toHaveFocus();
  expect(get("question-input")).toHaveValue("");
  click("transcript-insert");
  expect(get("question-input")).toHaveValue(founderQuestionFixture);
  expect(get("question-input")).toHaveFocus();
  expect(get("idea")).toHaveValue("");
  expect(find("question-result")).not.toBeInTheDocument();
  expect(find("transcript-sample")).not.toBeInTheDocument();

  click("question-check");
  expect(get("question-accepted")).toHaveTextContent(founderQuestionFixture);
  expect(get("question-add-idea")).toBeInTheDocument();
  expect(find("question-trial-cue")).not.toBeInTheDocument();
  expect(fetchCall).not.toHaveBeenCalled();
});

it("manual typing or an idea edit/undo revokes review and cannot overwrite the field", async () => {
  render(<Canvas locale="te" hideAmounts={false} onExit={noop} />);
  adult();
  await reveal();
  review();
  const retired = get("transcript-insert");
  change("question-input", "A separate typed question");
  expect(find("transcript-sample")).not.toBeInTheDocument();
  fireEvent.click(retired);
  expect(get("question-input")).toHaveValue("A separate typed question");
  change("question-input", "");
  expect(await wait("transcript-sample")).toHaveAttribute("data-phase", "idle");
  expect(find("transcript-insert")).not.toBeInTheDocument();

  review();
  change("idea", "An invented tea stall");
  change("idea", "");
  expect(await wait("transcript-sample")).toHaveAttribute("data-phase", "idle");
  expect(find("transcript-insert")).not.toBeInTheDocument();
  expect(get("question-input")).toHaveValue("");
});

it("clears on collapse, locale change and masking; other languages still have the typed field", async () => {
  const { rerender } = render(<Canvas locale="te" hideAmounts={false} onExit={noop} />);
  adult();
  await reveal();
  review();
  question(false);
  expect(find("transcript-sample")).not.toBeInTheDocument();
  await reveal();
  expect(find("transcript-insert")).not.toBeInTheDocument();
  review();
  rerender(<Canvas locale="hi" hideAmounts={false} onExit={noop} />);
  expect(find("transcript-sample")).not.toBeInTheDocument();
  expect(get("question-input")).toHaveValue("");
  rerender(<Canvas locale="te" hideAmounts={false} onExit={noop} />);
  expect(await wait("transcript-sample")).toHaveAttribute("data-phase", "idle");
  review();
  rerender(<Canvas locale="te" hideAmounts onExit={noop} />);
  expect(find("question-input")).not.toBeInTheDocument();
  expect(find("transcript-sample")).not.toBeInTheDocument();
  rerender(<Canvas locale="te" hideAmounts={false} onExit={noop} />);
  await reveal();
  expect(find("transcript-insert")).not.toBeInTheDocument();
  expect(get("question-input")).toHaveValue("");
});

it("cancels, backgrounds and expires without filling the question or forgetting manual input", async () => {
  const { unmount } = render(<Canvas locale="te" hideAmounts={false} onExit={noop} />);
  adult();
  await reveal();
  review();
  click("transcript-cancel");
  expect(get("transcript-show")).toHaveFocus();
  expect(get("question-input")).toHaveValue("");
  review();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  fireEvent(document, new Event("visibilitychange"));
  expect(find("transcript-preview")).not.toBeInTheDocument();
  visibility.mockReturnValue("visible");
  fireEvent(document, new Event("visibilitychange"));
  expect(get("question-input")).toHaveValue("");

  vi.useFakeTimers();
  review();
  act(() => { vi.advanceTimersByTime(120_000); });
  expect(get("transcript-unavailable")).toBeVisible();
  expect(find("transcript-insert")).not.toBeInTheDocument();
  change("question-input", "A new typed question");
  expect(get("question-input")).toHaveValue("A new typed question");
  expect(find("transcript-sample")).not.toBeInTheDocument();
  unmount();
});

it("clears on reset, pagehide and exit from the Canvas", async () => {
  const onExit = vi.fn();
  const { unmount } = render(<Canvas locale="te" hideAmounts={false} onExit={onExit} />);
  adult();
  await reveal();
  review();
  click("reset");
  expect(get("adult")).not.toBeChecked();
  expect(find("transcript-sample")).not.toBeInTheDocument();

  adult();
  await reveal();
  review();
  fireEvent(window, new Event("pagehide"));
  expect(get("adult")).not.toBeChecked();
  expect(find("transcript-sample")).not.toBeInTheDocument();

  adult();
  await reveal();
  review();
  click("exit");
  expect(onExit).toHaveBeenCalledOnce();
  unmount();
  render(<Canvas locale="te" hideAmounts={false} onExit={noop} />);
  adult();
  await reveal();
  expect(find("transcript-insert")).not.toBeInTheDocument();
  expect(get("question-input")).toHaveValue("");
});
