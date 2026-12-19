import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { apiClient, type BootstrapConfigResponse } from "../api/client";
import { App } from "../App";
import { getTranslations, LANGUAGE_META } from "../i18n";

describe("Multi-Domain Routing (A21), Feature Flag Isolation (A22), 5 Languages & /qa", () => {
  it("hides Beta languages (kn, ta, ml) by default and exposes them when ENABLE_BETA_LANGUAGES=true", () => {
    const { unmount } = render(<App initialLanguage="te" />);
    const defaultSelect = screen.getByTestId("lang-select") as HTMLSelectElement;
    const defaultValues = Array.from(defaultSelect.options).map((o) => o.value);
    expect(defaultValues).toEqual(["te", "hi", "en"]);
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
    const select = screen.getByTestId("lang-select");
    fireEvent.change(select, { target: { value: "hi" } });
    expect(screen.getByTestId("simple-card-f01")).toHaveTextContent("शुरुआत");

    fireEvent.change(select, { target: { value: "kn" } });
    expect(screen.getByTestId("simple-card-f01")).toHaveTextContent("ಪ್ರಾರಂಭ");

    fireEvent.change(select, { target: { value: "ta" } });
    expect(screen.getByTestId("simple-card-f01")).toHaveTextContent("தொடக்கம்");

    fireEvent.change(select, { target: { value: "ml" } });
    expect(screen.getByTestId("simple-card-f01")).toHaveTextContent("തുടക്കം");
  });

  it("maintains strict i18n key parity across all 6 languages and translates inner F01/F04 flows", () => {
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
    fireEvent.change(screen.getByTestId("lang-select"), { target: { value: "hi" } });
    fireEvent.click(screen.getByTestId("simple-card-f01").querySelector("button")!);
    expect(screen.getByTestId("f01-domain-heading")).toHaveTextContent("व्यापार श्रेणी");
    fireEvent.click(screen.getByTestId("back-home-btn"));

    fireEvent.change(screen.getByTestId("lang-select"), { target: { value: "kn" } });
    fireEvent.click(screen.getByTestId("simple-card-f04").querySelector("button")!);
    expect(screen.getByTestId("f04-compiler-heading")).toHaveTextContent("ಮಾರಾಟ / ಖರ್ಚು ಬರೆಯಿರಿ");
  });

  it("A21: Tailoring domain hides FSSAI & tiffin terminology across F02 and F05", () => {
    render(<App initialLanguage="te" />);
    fireEvent.click(screen.getByTestId("simple-card-f01").querySelector("button")!);
    fireEvent.click(screen.getByTestId("domain-pack-tailoring"));
    fireEvent.click(screen.getByTestId("entry-mode-already-running"));
    fireEvent.click(screen.getByTestId("back-home-btn"));

    fireEvent.click(screen.getByTestId("simple-card-f02").querySelector("button")!);
    expect(screen.getByTestId("f02-compliance-card")).not.toHaveTextContent(/FSSAI/i);
    expect(screen.getByTestId("f02-compliance-card")).toHaveTextContent(/PM_VISHWAKARMA_2023/i);
    fireEvent.click(screen.getByTestId("back-home-btn"));

    fireEvent.click(screen.getByTestId("simple-card-f05").querySelector("button")!);
    expect(screen.queryByTestId("scheme-FSSAI_REG_2026")).not.toBeInTheDocument();
    expect(screen.getByTestId("scheme-PM_VISHWAKARMA_2023")).toBeInTheDocument();
  });

  it("A22: Feature Flag isolation hides Udhaar, Storefront, Teach-Back & Doc OCR cleanly", () => {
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

    fireEvent.click(screen.getByTestId("simple-card-f03").querySelector("button")!);
    expect(screen.queryByTestId("teach-back-card")).not.toBeInTheDocument();
    expect(screen.getByTestId("f03-actual-profit")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("back-home-btn"));

    fireEvent.click(screen.getByTestId("simple-card-f04").querySelector("button")!);
    expect(screen.queryByTestId("udhaar-tracker-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("toggle-storefront-preview")).not.toBeInTheDocument();
    expect(screen.queryByTestId("compiler-save-offline")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("back-home-btn"));

    fireEvent.click(screen.getByTestId("simple-card-f05").querySelector("button")!);
    expect(screen.queryByTestId("doc-sandbox-card")).not.toBeInTheDocument();
  });

  it("strictly gates /qa Inspector on bootstrap.qa_enabled === true", async () => {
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

    vi.spyOn(apiClient, "getBootstrap").mockResolvedValueOnce({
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

    render(<App initialPath="/qa" />);
    expect(await screen.findByTestId("qa-inspector-view")).toBeInTheDocument();
    expect(screen.getByTestId("qa-reset-lakshmi")).toBeInTheDocument();
    expect(screen.getByTestId("qa-reset-anitha")).toBeInTheDocument();
    expect(screen.getByTestId("qa-reset-ramesh")).toBeInTheDocument();
    expect(screen.getByTestId("qa-select-asrModel")).toBeInTheDocument();
    expect(screen.getByTestId("qa-copy-bug-report")).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});
