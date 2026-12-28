import { afterEach, describe, expect, it, vi } from "vitest";

import {
  apiClient,
  ApiError,
  clearActiveArenaHeaders,
  setActiveArenaHeaders,
} from "../api/client";
import {
  assertRequestAllowed,
  formatApiError,
  isRequestAllowed,
  PolicyBlockedError,
} from "../api/requestPolicy";

describe("Request Policy & Live Gemini Header Guard (M1)", () => {
  afterEach(() => {
    clearActiveArenaHeaders();
    vi.restoreAllMocks();
  });

  it("does NOT send default X-*-Model: mock headers on normal founder requests", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await apiClient.getHealth();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]?.[1]?.cache).toBe("no-store");
    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers["X-ASR-Model"]).toBeUndefined();
    expect(headers["X-LLM-Model"]).toBeUndefined();
    expect(headers["X-TTS-Model"]).toBeUndefined();
    expect(headers["X-VLM-Model"]).toBeUndefined();
  });

  it("only attaches X-*-Model headers when explicitly overridden from /qa", async () => {
    setActiveArenaHeaders({
      asrModel: "sarvam:saaras-v4-codemix",
      llmModel: "default",
      ttsModel: "default",
      vlmModel: "mock",
    });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "ok" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    await apiClient.getHealth();
    const headers = fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(headers["X-ASR-Model"]).toBe("sarvam:saaras-v4-codemix");
    expect(headers["X-VLM-Model"]).toBe("mock");
    expect(headers["X-LLM-Model"]).toBeUndefined();
    expect(headers["X-TTS-Model"]).toBeUndefined();
  });

  it("blocks real writes in Practice mode, when locked, and when guest", () => {
    expect(isRequestAllowed("write_ledger", { phase: "authenticated", practiceMode: false })).toBe(
      true,
    );
    expect(isRequestAllowed("write_ledger", { phase: "authenticated", practiceMode: true })).toBe(
      false,
    );
    expect(isRequestAllowed("write_profile", { phase: "authenticated", practiceMode: true })).toBe(
      false,
    );
    expect(isRequestAllowed("write_sync", { phase: "authenticated", practiceMode: true })).toBe(
      false,
    );
    expect(isRequestAllowed("read", { phase: "locked", practiceMode: false })).toBe(false);
    expect(isRequestAllowed("auth", { phase: "locked", practiceMode: false })).toBe(true);
    expect(isRequestAllowed("write_ledger", { phase: "guest", practiceMode: false })).toBe(false);

    expect(() =>
      assertRequestAllowed("write_ledger", { phase: "authenticated", practiceMode: true }),
    ).toThrow(PolicyBlockedError);
  });

  it("never caches the private business PDF request", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("fixture PDF", { status: 200, headers: { "Content-Type": "application/pdf" } })
    );
    // Response.blob() may use Node/Undici's realm rather than JSDOM's Blob
    // constructor. Verify the actual PDF payload instead of constructor identity.
    const pdf = await apiClient.downloadBusinessPackPdf("synthetic-token");
    expect(pdf.type).toBe("application/pdf");
    expect(pdf.size).toBe(11);
    // JSDOM Blob exposes FileReader instead of the native async text method.
    const content = typeof pdf.text === "function" ? await pdf.text() :
      await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(pdf);
      });
    expect(content).toBe("fixture PDF");
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(fetchSpy.mock.calls[0]?.[1]).toMatchObject({
      cache: "no-store",
      headers: { Authorization: "Bearer synthetic-token" },
    });
  });

  it("formats localized error messages cleanly for te, hi, and en", () => {
    const err401 = new ApiError("Unauthorized", 401);
    expect(formatApiError(err401, "en")).toContain("sign in");
    expect(formatApiError(err401, "hi")).toContain("साइन इन");
    expect(formatApiError(err401, "te")).toContain("సైన్ ఇన్");
  });
});
