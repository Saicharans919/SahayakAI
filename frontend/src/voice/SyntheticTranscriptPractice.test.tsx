import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SyntheticTranscriptPractice } from "./SyntheticTranscriptPractice";

const base = { locale: "en-IN", audience: "adult", policy: "allowed", trial: "fixture-only" } as const;
const original = "Set aside three thousand rupees in the practice draft.";
const corrected = "Set aside two thousand rupees in the practice draft.";
const preview = '[data-practice-content="preview"]';
const draft = '[data-practice-content="draft"]';
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const agree = () => press(/I’m an adult and agree/);
const open = () => { agree(); press("Show sample text"); };

beforeEach(() => {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("isolated text-only transcript practice", () => {
  it("does not show a transcript or offer case-specific work until explicit, locale-tied consent", () => {
    const { container } = render(<SyntheticTranscriptPractice {...base} />);
    expect(screen.getByText("Sample text, no microphone")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /I’m an adult and agree/ })).toHaveAttribute("type", "button");
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(container.querySelector(preview)).toBeNull();
    expect(container.querySelector(draft)).toBeNull();
    agree();
    expect(screen.getByRole("combobox", { name: "Choose a sample" })).toHaveFocus();
    expect(container.querySelector(preview)).toBeNull();
    expect(screen.queryByRole("button", { name: "Apply to practice draft only" })).not.toBeInTheDocument();
  });

  it.each([
    { audience: "child" }, { audience: "unknown" }, { policy: "denied" }, { policy: "unknown" },
    { trial: "off" }, { locale: "en-US" }, { locale: "ta-IN" },
  ] as const)("keeps the fictional sample unavailable in a false audience/policy/locale state (%o)", override => {
    const { container } = render(<SyntheticTranscriptPractice {...base} {...override} />);
    expect(screen.queryByRole("button", { name: /I’m an adult and agree/ })).not.toBeInTheDocument();
    expect(screen.getByText(/sample is unavailable/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Type separately" })).toBeInTheDocument();
    expect(container.querySelector(preview)).toBeNull();
    expect(container.querySelector(draft)).toBeNull();
  });

  it("defaults to an off trial even for an allowed adult locale", () => {
    render(<SyntheticTranscriptPractice audience="adult" locale="en-IN" policy="allowed" />);
    expect(screen.getByText(/sample is unavailable/)).toBeInTheDocument();
  });

  it("requires separate review and apply; an approved edit invalidates the earlier review", () => {
    const { container } = render(<SyntheticTranscriptPractice {...base} />);
    open();
    expect(container.querySelector(preview)).toHaveTextContent(original);
    expect(screen.getByRole("heading", { name: "Sample preview" })).toHaveFocus();
    expect(container.querySelector(draft)).toBeNull();
    press("I reviewed this text");
    expect(screen.getByText("Reviewed. Not yet applied to the practice draft.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply to practice draft only" })).toHaveFocus();
    expect(container.querySelector(draft)).toBeNull();
    press("Use the approved correction");
    expect(container.querySelector(preview)).toHaveTextContent(corrected);
    expect(screen.queryByRole("button", { name: "Apply to practice draft only" })).not.toBeInTheDocument();
    press("I reviewed this text");
    press("Apply to practice draft only");
    expect(container.querySelector(draft)).toHaveTextContent(corrected);
    expect(screen.getByRole("heading", { name: "Current practice draft" })).toHaveFocus();
    expect(container.querySelector(preview)).toBeNull();
    expect(container.querySelector("form, a[href]")).toBeNull();
    press("Stop and clear");
    expect(container.querySelector(draft)).toBeNull();
    expect(screen.getByRole("button", { name: /I’m an adult and agree/ })).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Show sample text" })).not.toBeInTheDocument();
  });

  it("same approved text also needs a second review", () => {
    render(<SyntheticTranscriptPractice {...base} />);
    open();
    press("I reviewed this text");
    press("Restore the original sample");
    expect(screen.queryByRole("button", { name: "Apply to practice draft only" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "I reviewed this text" })).toBeInTheDocument();
  });

  it.each([
    ["te-IN", /నేను పెద్దవాణ్ని/, /నమూనా వాక్యం చూపించండి/, /మూడు వేలు/, /ఇచ్చిన సవరణ/, /రెండు వేలు/],
    ["hi-IN", /मैं वयस्क हूँ/, /नमूना पाठ दिखाएँ/, /तीन हज़ार/, /दिया हुआ सुधार/, /दो हज़ार/],
    ["en-IN", /I’m an adult/, /Show sample text/, /three thousand/, /approved correction/, /two thousand/],
  ] as const)("shows and edits the committed fixture for %s", (locale, grant, show, before, change, after) => {
    const { container } = render(<SyntheticTranscriptPractice {...base} locale={locale} />);
    press(grant);
    press(show);
    expect(container.querySelector(preview)).toHaveTextContent(before);
    press(change);
    expect(container.querySelector(preview)).toHaveTextContent(after);
    expect(container.querySelector(draft)).toBeNull();
  });

  it("shows the exact Telugu/English fixture only after choosing that predefined sample", () => {
    const { container } = render(<SyntheticTranscriptPractice {...base} locale="te-IN" />);
    press(/నేను పెద్దవాణ్ని/);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "mixed" } });
    expect(container.querySelector(preview)).toBeNull();
    press(/నమూనా వాక్యం చూపించండి/);
    expect(container.querySelector(preview)).toHaveTextContent(/Actually, home reserve /);
    expect(container.querySelector(preview)).toHaveTextContent(/remember /);
    expect(container.querySelector(draft)).toBeNull();
  });

  it("manual typing cancels the sample and never becomes a captured or applied transcript", () => {
    const { container } = render(<SyntheticTranscriptPractice {...base} />);
    open();
    press("I reviewed this text");
    press("Type separately");
    const manual = screen.getByRole("textbox", { name: "Separate fictional manual note" });
    expect(manual).toHaveFocus();
    expect(manual).toHaveValue("");
    expect(container.querySelector(preview)).toBeNull();
    expect(container.querySelector(draft)).toBeNull();
    expect(screen.queryByRole("button", { name: "Apply to practice draft only" })).not.toBeInTheDocument();
    fireEvent.change(manual, { target: { value: "Fictional notes typed by hand" } });
    expect(manual).toHaveValue("Fictional notes typed by hand");
    expect(container.querySelector(preview)).toBeNull();
    agree();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    press("Show sample text");
    expect(container.querySelector(preview)).toHaveTextContent(original);
    expect(container).not.toHaveTextContent("Fictional notes typed by hand");
  });

  it("clears reviewed and applied text and retires consent after a locale or policy change", () => {
    const { container, rerender } = render(<SyntheticTranscriptPractice {...base} />);
    open();
    press("I reviewed this text");
    rerender(<SyntheticTranscriptPractice {...base} locale="hi-IN" />);
    expect(container.querySelector(preview)).toBeNull();
    expect(container.querySelector(draft)).toBeNull();
    expect(screen.getByRole("button", { name: /मैं वयस्क हूँ/ })).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    press(/मैं वयस्क हूँ/);
    press(/नमूना पाठ दिखाएँ/);
    press(/मैंने यह वाक्य देख लिया/);
    press(/सिर्फ़ अभ्यास के मसौदे में रखें/);
    expect(container.querySelector(draft)).toHaveTextContent(/तीन हज़ार/);
    rerender(<SyntheticTranscriptPractice {...base} locale="hi-IN" policy="denied" />);
    expect(container.querySelector(preview)).toBeNull();
    expect(container.querySelector(draft)).toBeNull();
    expect(screen.queryByRole("button", { name: /मैं वयस्क हूँ/ })).not.toBeInTheDocument();
  });

  it("losing visibility retires review; pagehide also purges an applied ephemeral draft", () => {
    const hidden = vi.spyOn(document, "visibilityState", "get");
    hidden.mockReturnValue("visible");
    const { container } = render(<SyntheticTranscriptPractice {...base} />);
    open();
    press("I reviewed this text");
    hidden.mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    expect(container.querySelector(preview)).toBeNull();
    expect(screen.queryByRole("button", { name: "Apply to practice draft only" })).not.toBeInTheDocument();
    hidden.mockReturnValue("visible");
    fireEvent(document, new Event("visibilitychange"));
    open();
    press("I reviewed this text");
    press("Apply to practice draft only");
    expect(container.querySelector(draft)).toHaveTextContent(original);
    fireEvent(window, new Event("pagehide"));
    expect(container.querySelector(draft)).toBeNull();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("refuses consent while hidden and clears a timed-out review before applying", () => {
    let time = 1;
    const visible = vi.spyOn(document, "visibilityState", "get");
    visible.mockReturnValue("hidden");
    const { container } = render(<SyntheticTranscriptPractice {...base} clock={() => time} />);
    agree();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    visible.mockReturnValue("visible");
    open();
    press("I reviewed this text");
    time += 120_000;
    press("Apply to practice draft only");
    expect(container.querySelector(draft)).toBeNull();
    expect(container.querySelector(preview)).toBeNull();
    expect(screen.getByText(/sample timed out/)).toBeInTheDocument();
  });

  it("clears the sample on the foreground timeout even if the user does not act", () => {
    vi.useFakeTimers();
    const { container } = render(<SyntheticTranscriptPractice {...base} />);
    open();
    expect(container.querySelector(preview)).toBeTruthy();
    act(() => { vi.advanceTimersByTime(120_001); });
    expect(container.querySelector(preview)).toBeNull();
    expect(screen.getByText(/sample timed out/)).toBeInTheDocument();
  });

  it("ignores unexpected transcript-like props, never touches capture/network/storage, and works in Strict Mode", () => {
    const getUserMedia = vi.fn();
    const beforeMedia = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
    const capture = vi.fn(), synth = { speak: vi.fn() }, fetch = vi.fn();
    vi.stubGlobal("SpeechRecognition", capture);
    vi.stubGlobal("webkitSpeechRecognition", capture);
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("fetch", fetch);
    const store = vi.spyOn(Storage.prototype, "setItem");
    const injected: ComponentProps<typeof SyntheticTranscriptPractice> & { transcript: string } = {
      ...base, transcript: "<img src=fixture.example.invalid onerror=bad()> private@example.invalid",
    };
    try {
      const { container } = render(<StrictMode><SyntheticTranscriptPractice {...injected} /></StrictMode>);
      open();
      press("I reviewed this text");
      press("Apply to practice draft only");
      expect(container.querySelector(draft)).toHaveTextContent(original);
      expect(container.querySelector("img")).toBeNull();
      expect(container).not.toHaveTextContent("private@example.invalid");
      expect(getUserMedia).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
      expect(synth.speak).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
      expect(store).not.toHaveBeenCalled();
    } finally {
      if (beforeMedia) Object.defineProperty(navigator, "mediaDevices", beforeMedia);
      else Reflect.deleteProperty(navigator, "mediaDevices");
    }
  });
});
