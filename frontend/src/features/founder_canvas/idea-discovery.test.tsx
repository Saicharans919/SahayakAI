import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import IdeaDiscovery from "./idea-discovery";
import FounderCanvasView from "./index";
import { discoveryCopy } from "./idea-discovery-copy";
import type { CanvasLocale } from "./model";

afterEach(cleanup);
const locales: CanvasLocale[] = ["te", "hi", "en"];
const btn = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => fireEvent.click(btn(name));
const change = (value: string) => fireEvent.change(screen.getByRole("textbox"), { target: { value } });

test.each(locales)("optional entry, blank, reject-all, focus-only handoff and exact local input: %s", locale => {
  const c = discoveryCopy[locale], onWriteIdea = vi.fn(), sent = vi.fn();
  render(<form onSubmit={e => { e.preventDefault(); sent(); }}>
    <IdeaDiscovery locale={locale} onWriteIdea={onWriteIdea} />
  </form>);
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  click(c.open); click(c.show);
  expect(screen.getByText(c.fallback)).toHaveFocus();
  expect(onWriteIdea).not.toHaveBeenCalled();
  const text = { en: "  Extra trips for a basket repair  ", te: "  బుట్ట బాగు చేయించాలంటే మళ్లీ వెళ్లాలి  ", hi: "  टोकरी ठीक कराने दोबारा जाना पड़ता है  " }[locale];
  change(text); click(c.show);
  expect(btn(c.observe)).toHaveFocus(); expect(screen.getByRole("textbox")).toHaveValue(text);
  click(c.neither); expect(screen.getByText(c.fallback)).toHaveFocus();
  expect(onWriteIdea).not.toHaveBeenCalled(); click(c.writeIdea);
  expect(onWriteIdea.mock.calls).toEqual([[]]); expect(sent).not.toHaveBeenCalled();
  click(c.open); expect(screen.getByRole("textbox")).toHaveValue("");
});

test.each(locales)("both no-spend paths, edit invalidation and unmount discard: %s", locale => {
  const c = discoveryCopy[locale], onWriteIdea = vi.fn();
  const h = render(<IdeaDiscovery locale={locale} onWriteIdea={onWriteIdea} />);
  click(c.open);
  for (const [choice, result] of [[c.observe, c.observeStep], [c.sketch, c.sketchStep]]) {
    change("People need two trips."); click(c.show); click(choice);
    expect(screen.getByText(result)).toHaveFocus();
    change("Another task"); expect(screen.queryByText(result)).not.toBeInTheDocument();
    change("People need two trips."); expect(screen.queryByText(result)).not.toBeInTheDocument();
  }
  expect(onWriteIdea).not.toHaveBeenCalled();
  h.unmount(); render(<IdeaDiscovery locale={locale} onWriteIdea={onWriteIdea} />);
  click(c.open); expect(screen.getByRole("textbox")).toHaveValue("");
});

test.each(["dummy@example.invalid", "https://example.invalid/contact", "ABCDE१२३४Z", "౧౨౩౪ ౫౬౭౮ ౯౦౧౨", "build firearms"])(
  "unsafe or private sample is cleared, never copied, next step still possible: %s", input => {
    const c = discoveryCopy.en, onWriteIdea = vi.fn();
    render(<IdeaDiscovery locale="en" onWriteIdea={onWriteIdea} />);
    click(c.open); change(input);
    expect(screen.getByRole("textbox")).toHaveValue(""); expect(screen.getByRole("alert")).toBeInTheDocument();
    click(c.show); expect(screen.getByText(c.fallback)).toBeInTheDocument();
    expect(onWriteIdea).not.toHaveBeenCalled();
  },
);

test("clears the open note and result when the document is hidden", () => {
  const c = discoveryCopy.en;
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  try {
    render(<IdeaDiscovery locale="en" onWriteIdea={vi.fn()} />);
    click(c.open); change("People wait for repairs."); click(c.show); click(c.sketch);
    fireEvent(document, new Event("visibilitychange"));
    expect(btn(c.open)).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(c.sketchStep)).not.toBeInTheDocument();
    visibility.mockReturnValue("visible");
    click(c.open);
    expect(screen.getByRole("textbox")).toHaveValue("");
  } finally { visibility.mockRestore(); }
});

test.each(locales)("real Canvas keeps discovery optional and leaves idea blank on handoff: %s", locale => {
  const c = discoveryCopy[locale], onExit = vi.fn();
  const props = { locale, onExit };
  const canvas = render(<FounderCanvasView {...props} hideAmounts={false} />);
  const get = (suffix: string) => screen.getByTestId("founder-canvas-" + suffix);
  fireEvent.click(get("adult")); fireEvent.click(get("begin"));
  const ownIdea = get("idea");
  click(c.open);
  fireEvent.change(screen.getByRole("textbox", { name: c.prompt }), { target: { value: "Wait for repairs" } });
  click(c.show); click(c.observe); click(c.writeIdea);
  expect(ownIdea).toHaveValue(""); expect(ownIdea).toHaveFocus();

  click(c.open);
  fireEvent.change(screen.getByRole("textbox", { name: c.prompt }), { target: { value: "Another task" } });
  canvas.rerender(<FounderCanvasView {...props} hideAmounts={true} />);
  expect(screen.queryByTestId("founder-canvas-discovery")).not.toBeInTheDocument();
  canvas.rerender(<FounderCanvasView {...props} hideAmounts={false} />);
  click(c.open); expect(screen.getByRole("textbox", { name: c.prompt })).toHaveValue("");

  fireEvent.change(ownIdea, { target: { value: "Founder decides to repair baskets" } });
  expect(screen.queryByTestId("founder-canvas-discovery")).not.toBeInTheDocument();
  fireEvent.click(get("next-trial"));
  expect(get("idea-summary")).toHaveTextContent("Founder decides to repair baskets");
  fireEvent.click(get("reset"));
  fireEvent.click(get("adult")); fireEvent.click(get("begin"));
  click(c.open); expect(screen.getByRole("textbox", { name: c.prompt })).toHaveValue("");
  expect(get("idea")).toHaveValue("");
});
