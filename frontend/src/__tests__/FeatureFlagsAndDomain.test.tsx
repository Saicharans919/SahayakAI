import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { apiClient, type BootstrapConfigResponse } from "../api/client";
import { App } from "../App";
import { getTranslations, LANGUAGE_META } from "../i18n";

describe("Multi-Domain Routing (A21), Feature Flag Isolation (A22), 5 Languages & /qa", () => {
  it("hides Beta languages (kn, ta, ml) by default and exposes them when ENABLE_BETA_LANGUAGES=true", () => {
    const { unmount } = render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("lang-pill"));
    expect(screen.queryByTestId("lang-option-kn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lang-option-ta")).not.toBeInTheDocument();
    expect(screen.queryByTestId("lang-option-ml")).not.toBeInTheDocument();
    unmount();

    render(
      <App
        initialLanguage="te"
        initialSliceFlags={{ ENABLE_BETA_LANGUAGES: true }}
      />,
    );
    fireEvent.click(screen.getByTestId("lang-pill"));
    fireEvent.click(screen.getByTestId("lang-option-hi"));
    expect(screen.getByTestId("nav-cofounder")).toHaveTextContent("सह-संस्थापक");

    fireEvent.click(screen.getByTestId("lang-pill"));
    fireEvent.click(screen.getByTestId("lang-option-kn"));
    expect(document.documentElement.getAttribute("lang")).toBe("kn");

    fireEvent.click(screen.getByTestId("lang-pill"));
    fireEvent.click(screen.getByTestId("lang-option-ta"));
    expect(document.documentElement.getAttribute("lang")).toBe("ta");

    fireEvent.click(screen.getByTestId("lang-pill"));
    fireEvent.click(screen.getByTestId("lang-option-ml"));
    expect(document.documentElement.getAttribute("lang")).toBe("ml");
  });

  it("preserves the selected business tab across language changes", async () => {
    render(<App initialLanguage="en" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
    await screen.findByTestId("f04-flow");
    fireEvent.click(screen.getByTestId("lang-pill"));
    fireEvent.click(screen.getByTestId("lang-option-hi"));
    expect(await screen.findByTestId("biz-tab-ledger")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("biz-tab-plan")).toHaveAttribute("aria-selected", "false");
    expect(await screen.findByTestId("f04-flow")).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("hi");
  });

  it("maintains strict i18n key parity across all 6 languages and translates inner F01/F04 flows", async () => {
    const baseKeys = Object.keys(getTranslations("en").flows.f04).sort();
    for (const meta of LANGUAGE_META) {
      const bundle = getTranslations(meta.short);
      expect(Object.keys(bundle.flows.f01).sort()).toEqual(
        Object.keys(getTranslations("en").flows.f01).sort(),
      );
      expect(Object.keys(bundle.flows.f04).sort()).toEqual(baseKeys);
    }

    render(
      <App
        initialLanguage="te"
        initialSliceFlags={{ ENABLE_BETA_LANGUAGES: true }}
      />,
    );
    fireEvent.click(screen.getByTestId("lang-pill"));
    fireEvent.click(screen.getByTestId("lang-option-hi"));
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
    expect(await screen.findByTestId("f01-domain-heading")).toHaveTextContent("व्यापार श्रेणी");
    fireEvent.click(screen.getByTestId("nav-cofounder"));

    fireEvent.click(screen.getByTestId("lang-pill"));
    fireEvent.click(screen.getByTestId("lang-option-kn"));
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
    expect(await screen.findByTestId("f04-flow")).toHaveTextContent("ದೈನಂದಿನ ಕೆಲಸ");
  });

  it("A21: Tailoring domain hides FSSAI & tiffin terminology across F02 and F05 and keeps checks paper-only", async () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-manual-edit-plan"));
    fireEvent.click(await screen.findByTestId("domain-pack-tailoring"));
    fireEvent.click(screen.getByTestId("entry-mode-already-running"));

    expect(screen.getByTestId("f02-compliance-card")).not.toHaveTextContent(/FSSAI/i);
    // A domain choice never authorizes a permission, paid trial, or named scheme.
    expect(screen.getByTestId("f02-compliance-card")).not.toHaveTextContent("PM_VISHWAKARMA_2023");
    expect(screen.getByTestId("f02-compliance-card")).not.toHaveTextContent(/విశ్వకర్మ|Vishwakarma/i);
    expect(screen.getByTestId("f02-paper-not-checked")).toHaveTextContent("అనుమతులు ఇక్కడ పరిశీలించలేదు");
    expect(screen.getByTestId("f02-paper-not-checked")).toHaveTextContent("చెల్లింపు ఆర్డర్లు మొదలు కావు");
    expect(screen.getByTestId("f02-paper-choose")).toBeVisible();

    fireEvent.click(await screen.findByTestId("biz-tab-schemes"));
    await screen.findByTestId("f05-scheme-preparation");
    expect(screen.queryByTestId("scheme-FSSAI_REG_2026")).not.toBeInTheDocument();
    expect(screen.queryByTestId("scheme-PM_VISHWAKARMA_2023")).not.toBeInTheDocument();
    expect(screen.queryAllByTestId(/^scheme-/)).toHaveLength(0);
    expect(screen.getByTestId("f05-scheme-preparation")).not.toHaveTextContent(/విశ్వకర్మ|Vishwakarma/i);
    expect(screen.getByTestId("f05-scheme-not-checked")).toHaveTextContent("మీ పని చేసే చోటుకు ఇప్పటి ప్రభుత్వ నియమాలు ఇంకా చూడలేదు");
    expect(screen.getByTestId("f05-scheme-not-checked")).toHaveTextContent("ఏ అనుమతి కావాలి, మీకు ఏ పథకం వస్తుందో ఇప్పుడే చెప్పలేం");
    expect(screen.getByTestId("f05-scheme-question")).toBeVisible();

    // Official browsing is a separate namespace and starts with no matched cards.
    const sources = screen.getByTestId("official-source-topic-directory");
    expect(sources).toBeVisible();
    expect(sources).toHaveTextContent("మీకు ఈ పథకాలు వస్తాయని కాదు");
    expect(screen.queryAllByTestId(/^official-source-card-/)).toHaveLength(0);
    expect(screen.queryByTestId("regional-food-link")).not.toBeInTheDocument();
    expect(screen.getByTestId("f05-flow")).not.toHaveTextContent(/FSSAI|tiffin|టిఫిన్|Vishwakarma|విశ్వకర్మ/i);

    // The founder can explicitly browse neutral registration/training references.
    // This neither infers an activity-specific programme nor creates a scheme result.
    fireEvent.click(screen.getByTestId("official-source-topic-micro"));
    expect(screen.getByTestId("official-source-card-udyam")).toBeVisible();
    expect(screen.getByTestId("official-source-card-esdp")).toBeVisible();
    expect(screen.queryByTestId("official-source-card-vending")).not.toBeInTheDocument();
    expect(screen.queryByTestId("official-source-card-svanidhi")).not.toBeInTheDocument();
    expect(screen.queryByTestId("regional-food-link")).not.toBeInTheDocument();
    expect(screen.getByTestId("f05-flow")).not.toHaveTextContent(/FSSAI|tiffin|టిఫిన్|Vishwakarma|విశ్వకర్మ/i);
    expect(screen.queryAllByTestId(/^scheme-/)).toHaveLength(0);
    expect(screen.getByTestId("f05-scheme-not-checked")).toHaveTextContent("ఏ అనుమతి కావాలి, మీకు ఏ పథకం వస్తుందో ఇప్పుడే చెప్పలేం");
  });

  it("A22: Feature Flag isolation hides Udhaar, Storefront, Teach-Back & Offline Sync cleanly", async () => {
    render(
      <App
        initialLanguage="te"
        initialSliceFlags={{
          ENABLE_UDHAAR: false,
          ENABLE_STOREFRONT: false,
          ENABLE_DOC_OCR: false,
          ENABLE_TEACH_BACK: false,
          ENABLE_OFFLINE_SYNC: false,
        }}
      />,
    );

    fireEvent.click(screen.getByTestId("nav-business"));
    fireEvent.click(await screen.findByTestId("biz-tab-profit"));
    expect(await screen.findByTestId("f03-guest-note")).toBeInTheDocument();
    expect(screen.queryByTestId("f03-actual-profit")).not.toBeInTheDocument();
    expect(screen.queryByTestId("teach-back-card")).not.toBeInTheDocument();

    fireEvent.click(await screen.findByTestId("biz-tab-ledger"));
    expect(await screen.findByTestId("f04-flow")).toBeInTheDocument();
    expect(screen.queryByTestId("udhaar-tracker-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("toggle-storefront-preview")).not.toBeInTheDocument();
    expect(screen.queryByTestId("compiler-save-offline")).not.toBeInTheDocument();
  });

  it("ordinary build keeps /qa Inspector hidden even when bootstrap.qa_enabled is true", async () => {
    const spy = vi.spyOn(apiClient, "getBootstrap").mockResolvedValueOnce({
      app_env: "production",
      qa_enabled: false,
      slices: {},
      domains_enabled: {},
      domain_packs: [],
      supported_languages: [],
      arena_catalog: { asr: [], llm: [], tts: [], vlm: [] },
      active_models: {},
    } as unknown as BootstrapConfigResponse);

    const { unmount } = render(<App initialPath="/qa" />);
    expect(screen.queryByTestId("qa-inspector-view")).not.toBeInTheDocument();
    await waitFor(() => expect(spy).toHaveBeenCalled());
    expect(screen.queryByTestId("qa-inspector-view")).not.toBeInTheDocument();
    unmount();

    // Bootstrap is cached by module. The server-true arm must use a fresh
    // module graph rather than treating an old server-false read as current.
    vi.resetModules();
    const { apiClient: freshClient } = await import("../api/client");
    const freshBootstrap = vi.spyOn(freshClient, "getBootstrap").mockResolvedValueOnce({
      app_env: "development",
      qa_enabled: true,
      slices: {
        ENABLE_UDHAAR: true,
        ENABLE_STOREFRONT: true,
        ENABLE_DOC_OCR: true,
        ENABLE_TEACH_BACK: true,
        ENABLE_OFFLINE_SYNC: true,
      },
      domains_enabled: {},
      domain_packs: [],
      supported_languages: [],
      arena_catalog: { asr: [], llm: [], tts: [], vlm: [] },
      active_models: {},
    } as unknown as BootstrapConfigResponse);

    const { App: FreshApp } = await import("../App");
    render(<FreshApp initialPath="/qa" />);
    await waitFor(() => expect(freshBootstrap).toHaveBeenCalled());
    expect(screen.queryByTestId("qa-inspector-view")).not.toBeInTheDocument();
    expect(screen.queryByTestId("qa-reset-lakshmi")).not.toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
