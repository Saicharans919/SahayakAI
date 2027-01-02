import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlueprintApp } from "../BlueprintApp";
import { learningCopy, learningLessonIds, correctChoice } from "../features/child_learning/learning-copy";

const by = (id: string) => screen.getByTestId(id);
const click = (id: string) => fireEvent.click(by(id));
const query = (id: string) => screen.queryByTestId(id);
const lesson = () => by("offline-learning-lesson");
const route = () => by("offline-learning-practice");
const feedback = () => within(route()).queryByRole("status");
const choice = (index: number, answer: 0 | 1) => index === 0 ? (answer === 0 ? "offline-learning-two" : "offline-learning-three") : `offline-learning-choice-${answer}`;
function handler(el: HTMLElement): () => void {
  const key = Object.keys(el).find(k => k.startsWith("__reactProps$"));
  if (!key) throw Error("Missing React callback");
  return (el as unknown as Record<string, { onClick: () => void }>)[key].onClick;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe("Actual entry: private seven-topic learning course", () => {
  it.each(["en", "te", "hi"] as const)("teaches every topic, handles wrong/correct, back/restart/replay/leave without IO in %s", async locale => {
    window.localStorage.setItem("sahayak_auth_token", "synthetic-old-token");
    window.localStorage.setItem("sahayak_cofounder_state", "SYNTHETIC-LEARNING-CANARY");
    const get = vi.spyOn(Storage.prototype, "getItem");
    const set = vi.spyOn(Storage.prototype, "setItem");
    const remove = vi.spyOn(Storage.prototype, "removeItem");
    const clear = vi.spyOn(Storage.prototype, "clear");
    const idb = vi.spyOn(IDBFactory.prototype, "open");
    const xhr = vi.spyOn(XMLHttpRequest.prototype, "send");
    const fetcher = vi.fn().mockRejectedValue(Error("No learning network"));
    const mic = vi.fn().mockRejectedValue(Error("No learning microphone"));
    const speech = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("speechSynthesis", { getVoices: () => [], speak: speech });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: mic } });
    try {
      render(<BlueprintApp />);
      click("start-select-" + locale);
      click("audience-learning"); await screen.findByTestId("offline-learning-practice", {}, { timeout: 8000 });
      expect(route()).toHaveAttribute("lang", locale);
      const c = learningCopy[locale];
      expect(route()).toHaveTextContent(c.note);
      expect(route().querySelectorAll("input, textarea, select, form, a[href], audio, video, iframe")).toHaveLength(0);
      expect(document.body).not.toHaveTextContent("SYNTHETIC-LEARNING-CANARY");
      expect(query("auth-screen")).toBeNull(); expect(query("local-founder-route")).toBeNull();
      const staleStockAnswer = handler(by("offline-learning-two"));
      const staleStockExit = handler(by("offline-learning-exit"));
      expect(query("offline-learning-next")).toBeNull();
      click("offline-learning-two");
      expect(feedback()).toHaveTextContent(/5\s+−\s+3\s+=\s+2/);
      const staleStockNext = handler(by("offline-learning-next"));
      click("offline-learning-next");
      expect(lesson()).toHaveAttribute("data-lesson", "idea");
      act(() => { staleStockAnswer(); staleStockNext(); staleStockExit(); });
      expect(lesson()).toHaveAttribute("data-lesson", "idea"); expect(feedback()).toBeNull();
      click("offline-learning-choice-1");
      click("offline-learning-previous");
      expect(lesson()).toHaveAttribute("data-lesson", "stock"); expect(feedback()).toBeNull();

      for (let i = 0; i < learningLessonIds.length; i++) {
        const id = learningLessonIds[i], correct = correctChoice[id], wrong = correct === 0 ? 1 : 0;
        expect(lesson()).toHaveAttribute("data-lesson", id);
        expect(by("offline-learning-progress")).toHaveTextContent(c.progress(i + 1, learningLessonIds.length));
        expect(within(lesson()).getByRole("heading", { level: 2 })).toHaveTextContent(c.lessons[id].title);
        expect(feedback()).toBeNull(); expect(query("offline-learning-next")).toBeNull();
        click(choice(i, wrong));
        expect(feedback()).toHaveTextContent(c.lessons[id].retry);
        expect(query("offline-learning-next")).toBeNull();
        click("offline-learning-retry"); expect(feedback()).toBeNull();
        click(choice(i, correct));
        expect(feedback()).toHaveTextContent(c.lessons[id].answer);
        click("offline-learning-next");
      }
      expect(lesson()).toHaveAttribute("data-lesson", "complete");
      expect(by("offline-learning-done")).toHaveTextContent(c.done);
      expect(route()).toHaveTextContent(c.safety); expect(feedback()).toBeNull();
      click("offline-learning-previous"); expect(lesson()).toHaveAttribute("data-lesson", "scam"); expect(feedback()).toBeNull();
      click("offline-learning-choice-0"); click("offline-learning-next"); click("offline-learning-replay");
      expect(lesson()).toHaveAttribute("data-lesson", "stock"); expect(feedback()).toBeNull();
      click("offline-learning-two"); click("offline-learning-next"); click("offline-learning-restart");
      expect(lesson()).toHaveAttribute("data-lesson", "stock"); expect(feedback()).toBeNull();
      click("offline-learning-two"); click("offline-learning-next"); click("offline-learning-exit");
      expect(by("audience-gate")).toBeVisible(); expect(query("offline-learning-practice")).toBeNull();
      click("audience-learning"); await screen.findByTestId("offline-learning-practice");
      expect(lesson()).toHaveAttribute("data-lesson", "stock"); expect(feedback()).toBeNull();
      expect(fetcher).not.toHaveBeenCalled(); expect(mic).not.toHaveBeenCalled(); expect(speech).not.toHaveBeenCalled();
      expect(idb).not.toHaveBeenCalled(); expect(xhr).not.toHaveBeenCalled();
      expect(set).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled(); expect(clear).not.toHaveBeenCalled();
      expect(get.mock.calls.some(([key]) => key === "sahayak_auth_token" || key === "sahayak_cofounder_state")).toBe(false);
    } finally { Reflect.deleteProperty(navigator, "mediaDevices"); }
  });
  it("keeps the key conceptual answers meaningful, not just localized button positions", () => {
    const lessons = learningCopy.en.lessons;
    expect(lessons.price.answer).toContain("₹15 − ₹10 = ₹5");
    expect(lessons.change.answer).toContain("₹20 − ₹15 = ₹5");
    expect(lessons.saving.answer).toContain("₹45 − ₹20 = ₹25");
    expect(lessons.payment.answer).toContain("₹0 was received today");
    expect(lessons.idea.answer).toContain("not a confirmed order");
    expect(lessons.scam.answer).toContain("ask a trusted adult");
    expect(learningLessonIds.every(id => learningCopy.te.lessons[id].choices.length === 2 && learningCopy.hi.lessons[id].choices.length === 2)).toBe(true);
  });
});
