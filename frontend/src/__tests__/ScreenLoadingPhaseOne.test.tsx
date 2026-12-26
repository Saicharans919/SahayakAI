import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ScreenLoading, StartupRecovery, startupLanguage } from "../components/ScreenLoading";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("chooses only a phase-one browser language; skips inactive and unsupported preferences", () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["kn-IN", "fr-FR", "HI-IN"]);
  expect(startupLanguage()).toBe("hi");
});

it("uses Telugu when every browser preference is unsupported or inactive", () => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["ta-IN", "ml-IN", "kn-IN"]);
  expect(startupLanguage()).toBe("te");
});

it.each(["kn", "ta", "ml"] as const)("startup fallback and recovery never activate draft language %s", language => {
  const view = render(<ScreenLoading language={language} />);
  expect(screen.getByRole("status")).toHaveAttribute("lang", "te");
  view.rerender(<StartupRecovery language={language} />);
  expect(screen.getByRole("alert")).toHaveAttribute("lang", "te");
  expect(screen.getByRole("button")).toBeVisible();
});
