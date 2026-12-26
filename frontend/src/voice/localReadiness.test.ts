import { describe, expect, it, vi } from "vitest";
import {
  checkLocalAsrReadiness,
  type LocalAsrContext,
  type QueryLocalAsrAvailability,
} from "./localReadiness";

const context = (overrides: Partial<LocalAsrContext> = {}): LocalAsrContext => ({
  audience: "adult",
  consent: "granted",
  policy: "allowed",
  locale: "te-IN",
  signal: new AbortController().signal,
  ...overrides,
});

describe("local ASR availability only", () => {
  it.each(["te-IN", "hi-IN", "en-IN"])("requests exactly one local command locale (%s)", async (locale) => {
    const query = vi.fn<QueryLocalAsrAvailability>().mockResolvedValue("available");
    await expect(checkLocalAsrReadiness(context({ locale }), query))
      .resolves.toEqual({ mode: "local-candidate", locale });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith({
      langs: [locale], processLocally: true, quality: "command",
    });
  });

  const gates = [
    ["audience", { audience: "child" }],
    ["audience", { audience: "unknown" }],
    ["consent", { consent: "not-granted" }],
    ["consent", { consent: "revoked" }],
    ["policy", { policy: "denied" }],
    ["policy", { policy: "unknown" }],
    ["unsupported-locale", { locale: "te" }],
    ["unsupported-locale", { locale: "te-in" }],
    ["unsupported-locale", { locale: "te-IN,hi-IN" }],
    ["unsupported-locale", { locale: "en-US" }],
  ] as const;
  it.each(gates)("does not query with gate %s (%j)", async (reason, overrides) => {
    const query = vi.fn<QueryLocalAsrAvailability>().mockResolvedValue("available");
    await expect(checkLocalAsrReadiness(context(overrides), query))
      .resolves.toEqual({ mode: "tap", reason });
    expect(query).not.toHaveBeenCalled();
  });

  it("does not query with a previously cancelled session", async () => {
    const query = vi.fn<QueryLocalAsrAvailability>().mockResolvedValue("available");
    const session = new AbortController();
    session.abort();
    await expect(checkLocalAsrReadiness(context({ signal: session.signal }), query))
      .resolves.toEqual({ mode: "tap", reason: "cancelled" });
    expect(query).not.toHaveBeenCalled();
  });

  it("does not look for another provider if the local method is absent", async () => {
    await expect(checkLocalAsrReadiness(context())).resolves.toEqual({ mode: "tap", reason: "no-query" });
  });

  it.each(["downloadable", "downloading", "unavailable"])("keeps tap for %s without retrying", async (reason) => {
    const query = vi.fn<QueryLocalAsrAvailability>().mockResolvedValue(reason);
    await expect(checkLocalAsrReadiness(context(), query)).resolves.toEqual({ mode: "tap", reason });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it.each(["denied", "Available", true, null, undefined, { status: "available" }])("rejects unexpected status %j", async (status) => {
    const query = vi.fn<QueryLocalAsrAvailability>().mockResolvedValue(status);
    await expect(checkLocalAsrReadiness(context(), query))
      .resolves.toEqual({ mode: "tap", reason: "unknown-status" });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it.each(["throw", "reject"])("stays manual if the local probe fails (%s)", async (kind) => {
    const query = vi.fn<QueryLocalAsrAvailability>().mockImplementation(() => {
      if (kind === "throw") throw new Error("Platform error detail");
      return Promise.reject(new DOMException("Policy denial detail", "NotAllowedError"));
    });
    await expect(checkLocalAsrReadiness(context(), query))
      .resolves.toEqual({ mode: "tap", reason: "query-failed" });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("falls back immediately on revocation and ignores an available result arriving late", async () => {
    const session = new AbortController();
    let complete!: (status: unknown) => void;
    const probe = new Promise((resolve) => { complete = resolve; });
    const query = vi.fn<QueryLocalAsrAvailability>().mockReturnValue(probe);
    const pending = checkLocalAsrReadiness(context({ signal: session.signal }), query);
    session.abort();
    await expect(pending).resolves.toEqual({ mode: "tap", reason: "cancelled" });
    complete("available");
    await expect(pending).resolves.toEqual({ mode: "tap", reason: "cancelled" });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("falls back if the availability query hangs, and clears the timer and abort listener", async () => {
    vi.useFakeTimers();
    const session = new AbortController();
    const listener = vi.spyOn(session.signal, "removeEventListener");
    try {
      const query = vi.fn<QueryLocalAsrAvailability>().mockReturnValue(new Promise(() => {}));
      const pending = checkLocalAsrReadiness(context({ signal: session.signal }), query);
      await vi.advanceTimersByTimeAsync(2_000);
      await expect(pending).resolves.toEqual({ mode: "tap", reason: "timeout" });
      expect(query).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
      expect(listener).toHaveBeenCalledWith("abort", expect.any(Function));
    } finally {
      listener.mockRestore();
      vi.useRealTimers();
    }
  });

  it("clears a scheduled timeout on successful completion or cancellation", async () => {
    vi.useFakeTimers();
    try {
      const available = vi.fn<QueryLocalAsrAvailability>().mockResolvedValue("available");
      await checkLocalAsrReadiness(context(), available);
      expect(vi.getTimerCount()).toBe(0);
      const session = new AbortController();
      const stalled = vi.fn<QueryLocalAsrAvailability>().mockReturnValue(new Promise(() => {}));
      const pending = checkLocalAsrReadiness(context({ signal: session.signal }), stalled);
      session.abort();
      await expect(pending).resolves.toEqual({ mode: "tap", reason: "cancelled" });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("honors revoke after availability resolves but before its result is consumed", async () => {
    const session = new AbortController();
    const query = vi.fn<QueryLocalAsrAvailability>().mockImplementation(() => {
      const result = Promise.resolve("available");
      queueMicrotask(() => session.abort());
      return result;
    });
    await expect(checkLocalAsrReadiness(context({ signal: session.signal }), query))
      .resolves.toEqual({ mode: "tap", reason: "cancelled" });
  });
});
