import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { App } from "../App";

const FORBIDDEN_HOME_JARGON = [
  /Action Compiler/i,
  /Founder Context/i,
  /Deterministic Engine/i,
  /Evidence-to-Action/i,
  /Plan Repair/i,
  /Provenance/i,
  /\bRLS\b/i,
  /Atomic Commit/i,
  /Feature Flags/i,
  /QA Inspector/i,
  /Live DB Session/i,
];

describe("SahayakAI Mobile-First Civic UI Shell", () => {
  it("renders calm Telugu Home screen with Money Summary, 2x2+3 cards, Next Step, Bottom Nav, and zero jargon/bloat", () => {
    render(<App initialLanguage="te" />);
    expect(screen.getByTestId("simple-card-f01")).toHaveTextContent("ప్రారంభం");
    expect(screen.getByTestId("simple-card-f02")).toHaveTextContent("డిమాండ్ పరీక్ష");
    expect(screen.getByTestId("simple-card-f03")).toHaveTextContent("డబ్బు రక్షణ");
    expect(screen.getByTestId("simple-card-f04")).toHaveTextContent("రోజువారీ పని");
    expect(screen.getByTestId("simple-card-bill")).toHaveTextContent("బిల్లు చదవండి");
    expect(screen.getByTestId("simple-card-f05")).toHaveTextContent("ప్రభుత్వ పథకాలు");
    expect(screen.getByTestId("simple-card-connect")).toHaveTextContent("స్థానిక సహాయం");

    expect(screen.getByTestId("home-money-summary")).toBeInTheDocument();
    expect(screen.getByTestId("home-business-budget")).toHaveTextContent("₹4,000");
    expect(screen.getByTestId("home-savings-shield")).toHaveTextContent("₹6,000");
    expect(screen.getByTestId("todays-next-steps")).toBeInTheDocument();
    expect(screen.getByTestId("bottom-nav")).toBeInTheDocument();
    expect(screen.getByTestId("nav-speak")).toBeInTheDocument();
    // Persistent Privacy/Display drawers MUST NOT be bolted onto Home bottom
    expect(screen.queryByTestId("privacy-toggle-lock")).not.toBeInTheDocument();
    expect(screen.queryByTestId("practice-toggle")).not.toBeInTheDocument();
    expect(screen.queryByTestId("open-qa-inspector")).not.toBeInTheDocument();

    const bodyText = document.body.textContent ?? "";
    for (const pattern of FORBIDDEN_HOME_JARGON) {
      expect(bodyText).not.toMatch(pattern);
    }
  });

  it("opens big-button Language Bottom Sheet, switches languages, binds html[lang], and toggles ₹100 practice banner inside Settings", () => {
    render(<App initialLanguage="te" />);
    expect(document.documentElement.getAttribute("lang")).toBe("te");

    fireEvent.click(screen.getByTestId("lang-pill"));
    expect(screen.getByTestId("language-bottom-sheet")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("lang-option-en"));
    expect(document.documentElement.getAttribute("lang")).toBe("en");
    expect(screen.getByTestId("simple-card-f01")).toHaveTextContent("Start");

    const englishHomeText = document.body.textContent ?? "";
    for (const pattern of FORBIDDEN_HOME_JARGON) {
      expect(englishHomeText).not.toMatch(pattern);
    }

    fireEvent.click(screen.getByTestId("nav-more"));
    fireEvent.click(screen.getByTestId("practice-toggle"));
    expect(screen.getByTestId("practice-banner")).toBeInTheDocument();
  });

  it("opens UPI-style MoneySafetyModal with en-IN formatting and updates amount via numeric keypad", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("open-money-safety"));
    expect(screen.getByTestId("money-safety-amount")).toHaveTextContent("₹1,500");

    fireEvent.click(screen.getByRole("button", { name: "తుడువు" }));
    fireEvent.click(screen.getByRole("button", { name: "అంకె 6" }));
    fireEvent.click(screen.getByRole("button", { name: "అంకె 0" }));
    fireEvent.click(screen.getByRole("button", { name: "అంకె 0" }));
    expect(screen.getByTestId("money-safety-amount")).toHaveTextContent("₹600");
  });
});
