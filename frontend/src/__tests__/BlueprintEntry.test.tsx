import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BlueprintApp } from "../BlueprintApp";

function handler(el: HTMLElement): () => void {
  const key = Object.keys(el).find(k => k.startsWith("__reactProps$"));
  if (!key) throw new Error("missing mounted React handler");
  return (el as unknown as Record<string, { onClick: () => void }>)[key].onClick;
}
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("production Blueprint v3 entry", () => {
  it.each(["en", "te", "hi"] as const)("requires a neutral audience choice and keeps learning isolated in %s", async locale => {
    window.localStorage.setItem("sahayak_auth_token", "synthetic-old-token");
    window.localStorage.setItem("sahayak_cofounder_state", "PRIVATE CANARY");
    window.history.replaceState(null, "", "/#/business");
    const fetcher = vi.fn().mockRejectedValue(new Error("Unexpected network"));
    vi.stubGlobal("fetch", fetcher);
    const read = vi.spyOn(Storage.prototype, "getItem");
    const write = vi.spyOn(Storage.prototype, "setItem");
    render(<BlueprintApp />);
    click("start-select-" + locale);
    expect(screen.getByTestId("audience-gate")).toBeVisible();
    expect(screen.queryByTestId("auth-screen")).not.toBeInTheDocument();
    const oldAdult = handler(screen.getByTestId("audience-adult"));
    click("audience-learning"); await screen.findByTestId("offline-learning-practice",{}, {timeout:8000});
    for (const hash of ["#/f01", "#/f02", "#/f03", "#/f04", "#/f05", "#/business", "#/auth", "#/bill"]) {
      act(() => {
        window.history.replaceState(null, "", "/" + hash);
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        oldAdult();
      });
      expect(screen.getByTestId("offline-learning-practice")).toBeVisible();
      expect(screen.queryByTestId("my-business-view")).not.toBeInTheDocument();
      expect(screen.queryByTestId("local-founder-route")).not.toBeInTheDocument();
      expect(screen.queryByTestId("auth-screen")).not.toBeInTheDocument();
      expect(document.body).not.toHaveTextContent("PRIVATE CANARY");
    }
    click("offline-learning-two");
    expect(screen.getByRole("status")).toBeVisible();
    click("offline-learning-exit");
    expect(screen.getByTestId("audience-gate")).toBeVisible();
    expect(fetcher).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(read.mock.calls.some(([key]) => key === "sahayak_auth_token" || key === "sahayak_cofounder_state")).toBe(false);
  });
  it("defaults to actual typed journey for adults without loading account state", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Unexpected network")));
    const write = vi.spyOn(Storage.prototype, "setItem");
    render(<BlueprintApp />);
    click("start-select-en");
    click("audience-adult"); await screen.findByTestId("local-founder-route",{}, {timeout:8000});
    expect(screen.getByTestId("local-founder-route")).toBeVisible();
    expect(screen.getByTestId("local-founder-mode-critique")).toBeVisible();
    expect(screen.getByTestId("local-founder-mode-discover")).toBeVisible();
    expect(screen.getByTestId("local-founder-mode-operate")).toBeVisible();
    expect(screen.queryByTestId("cofounder-workspace")).not.toBeInTheDocument();
    expect(write).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    click("local-founder-exit");
    expect(screen.getByTestId("audience-gate")).toBeVisible();
  });
});
