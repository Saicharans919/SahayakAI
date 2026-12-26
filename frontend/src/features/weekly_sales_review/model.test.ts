import { describe, expect, test } from "vitest";
import { acceptsWeekCountDraft, acceptsWeekEndDraft, reviewWeeklySales, type WeeklySalesDraft } from "./model";

const base: WeeklySalesDraft = {
  locale: "en", earlierEnd: "2028-02-29", laterEnd: "2028-03-07", earlierCount: "12", laterCount: "9",
  earlierComplete: true, laterComplete: true, sameMetric: true,
};
const run = (changes: Partial<WeeklySalesDraft>) => reviewWeeklySales({ ...base, ...changes });

describe("explicit, full, comparable seven-day periods", () => {
  test("subtracts only confirmed completed counts and resolves a leap day across months", () => {
    expect(run({})).toEqual({
      status: "reviewed",
      earlier: { start: "2028-02-23", end: "2028-02-29", count: 12 },
      later: { start: "2028-03-01", end: "2028-03-07", count: 9 },
      change: "lower", delta: -3,
    });
  });
  test.each([
    [{ earlierEnd: "2000-02-29", laterEnd: "2000-03-07" }, "2000-02-23", "2000-03-01"],
    [{ earlierEnd: "2025-12-29", laterEnd: "2026-01-05" }, "2025-12-23", "2025-12-30"],
    [{ earlierEnd: "0001-01-07", laterEnd: "0001-01-14" }, "0001-01-01", "0001-01-08"],
    [{ earlierEnd: "9999-12-24", laterEnd: "9999-12-31" }, "9999-12-18", "9999-12-25"],
    [{ earlierEnd: "2028-02-29", laterEnd: "2028-04-30" }, "2028-02-23", "2028-04-24"],
  ] as const)("uses civil days without today/timezone assumptions (%j)", (patch, earlier, later) => {
    expect(run(patch)).toMatchObject({ status: "reviewed", earlier: { start: earlier }, later: { start: later } });
  });
  test.each(["1900-02-29", "2100-02-29", "2028-04-31", "0000-12-31", "10000-01-01", "0001-01-06", "2028-2-29", "29-02-2028", "2028-02-29T00:00", "2028-02-29\n", "२०२८-०२-२९"])(
    "rejects ambiguous/invalid date %s", earlierEnd => expect(run({ earlierEnd })).toEqual({ status: "invalid", field: "earlierEnd" }),
  );
  test("does not compare overlapping or reversed ranges or coerce a blank period", () => {
    expect(run({ laterEnd: "2028-03-06" })).toEqual({ status: "overlap", field: "laterEnd" });
    expect(run({ laterEnd: "2028-02-29" })).toEqual({ status: "overlap", field: "laterEnd" });
    expect(run({ laterEnd: "2028-02-28" })).toEqual({ status: "reversed", field: "laterEnd" });
    expect(run({ laterEnd: "" })).toEqual({ status: "missing", field: "laterEnd" });
  });
  test.each(["earlierComplete", "laterComplete", "sameMetric"] as const)("withholds any arithmetic until %s is explicit", field => {
    expect(run({ [field]: false })).toEqual({ status: "unconfirmed", field });
    expect(run({ [field]: "true" } as unknown as Partial<WeeklySalesDraft>)).toEqual({ status: "unconfirmed", field });
  });
  test("explicit zero is a known count, without inferring revenue, rates, or forecasts", () => {
    expect(run({ earlierCount: "0", laterCount: "0" })).toMatchObject({ status: "reviewed", delta: 0, change: "unchanged" });
    expect(run({ earlierCount: "000000", laterCount: "999999" })).toMatchObject({ status: "reviewed", delta: 999999, change: "higher" });
    expect(run({ earlierCount: "", laterCount: "0" })).toEqual({ status: "missing", field: "earlierCount" });
    expect(run({ earlierCount: "12", laterCount: "" })).toEqual({ status: "missing", field: "laterCount" });
  });
  test.each([
    ["te", "౧౨", "౯"], ["hi", "१२", "९"], ["en", "12", "9"], ["hi", "12", "९"],
  ] as const)("supports exact counts in independent %s numeral conventions", (locale, earlierCount, laterCount) => {
    expect(run({ locale, earlierCount, laterCount })).toMatchObject({ status: "reviewed", change: "lower", delta: -3 });
  });
  test.each(["12.0", "-1", "1,000", " 0", "?", "1e2", "1/2", "١٢", "1२", "१२३४५६७", "0000000", "0123\n"])(
    "never sanitizes %s into a count", count => expect(run({ locale: "hi", laterCount: count })).toEqual({ status: "invalid", field: "laterCount" }),
  );
  test("draft acceptance handles partial date but cannot approve it or store contact text", () => {
    expect(acceptsWeekEndDraft("2028-02-")).toBe(true);
    expect(acceptsWeekEndDraft("2028-02-29 extra text")).toBe(false);
    expect(acceptsWeekCountDraft("", "en")).toBe(true);
    expect(acceptsWeekCountDraft("1000000", "en")).toBe(false);
    expect(run({ earlierEnd: "2028-02-" })).toEqual({ status: "invalid", field: "earlierEnd" });
    expect(run({ laterCount: "0" })).toMatchObject({ status: "reviewed", later: { count: 0 } });
  });
});
