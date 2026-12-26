import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ErrorBoundary } from "../components/ErrorBoundary";

function Boom(): never {
  throw new Error("Simulated render crash");
}

describe("ErrorBoundary", () => {
  it("catches render crashes and displays recovery fallback instead of blank screen", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      window.localStorage.setItem("sahayak_lang", "te");
      render(
        <ErrorBoundary>
          <Boom />
        </ErrorBoundary>,
      );
      expect(screen.getByTestId("error-boundary-fallback")).toBeInTheDocument();
      expect(screen.getByTestId("error-boundary-reload-btn")).toBeInTheDocument();
      expect(screen.queryByTestId("error-boundary-reset-btn")).not.toBeInTheDocument();
      expect(errSpy).toHaveBeenCalledWith("SahayakAI screen could not open");
    } finally {
      window.localStorage.removeItem("sahayak_lang");
      errSpy.mockRestore();
    }
  });
});
