import { describe, expect, test } from "vitest";
import { acceptsRepeatMonthDraft, acceptsRepeatNumberDraft, reviewRepeatCustomers, type RepeatDraft } from "./model";

const fixture: RepeatDraft = { locale: "en", month: "2028-02", days: "14", firstBuyers: "12", repeatBuyers: "3", complete: true };
const run = (changes: Partial<RepeatDraft>) => reviewRepeatCustomers({ ...fixture, ...changes });

describe("repeat buyers within one explicitly defined opportunity", () => {
  test("keeps numerator and denominator as owner's counts, no rate, inferred purchase, or timestamp", () => {
    expect(run({})).toEqual({ status: "reviewed", month: "2028-02", days: 14, firstBuyers: 12, repeatBuyers: 3 });
    expect(run({ month: "0001-01" })).toMatchObject({ status: "reviewed", month: "0001-01" });
    expect(run({ month: "9999-12", days: "90", firstBuyers: "500", repeatBuyers: "500" })).toEqual({
      status: "reviewed", month: "9999-12", days: 90, firstBuyers: 500, repeatBuyers: 500,
    });
  });
  test.each(["0000-01", "10000-01", "2028-00", "2028-13", "2028-2", "02/2028", "2028-02-29", " 2028-02", "२०२८-०२", "2028-02\n"])(
    "rejects undefined or ambiguous authored month %s", month => expect(run({ month })).toEqual({ status: "invalid", field: "month" }),
  );
  test.each(["0", "91", "14.0", "a", "0000"])("requires a bounded positive follow-up duration (%s)", days =>
    expect(run({ days })).toEqual({ status: "invalid", field: "days" }),
  );
  test.each(["month", "days", "firstBuyers", "repeatBuyers"] as const)("unknown %s is not zero and cannot produce a result", field =>
    expect(run({ [field]: "" })).toEqual({ status: "missing", field }),
  );
  test("blocks a partial time window and never treats zero eligible as a result", () => {
    expect(run({ complete: false })).toEqual({ status: "unconfirmed", field: "complete" });
    expect(run({ complete: 1 } as unknown as Partial<RepeatDraft>)).toEqual({ status: "unconfirmed", field: "complete" });
    expect(run({ firstBuyers: "0", repeatBuyers: "0" })).toEqual({ status: "noEligible", field: "firstBuyers" });
    expect(run({ firstBuyers: "0", repeatBuyers: "1" })).toEqual({ status: "tooManyRepeats", field: "repeatBuyers" });
    expect(run({ firstBuyers: "12", repeatBuyers: "0" })).toMatchObject({ status: "reviewed", firstBuyers: 12, repeatBuyers: 0 });
  });
  test.each([
    ["te", "౧౪", "౧౨", "౩"],
    ["hi", "१४", "१२", "३"],
    ["hi", "14", "12", "३"],
  ] as const)("reads exact %s buyer counts without requiring native typing", (locale, days, firstBuyers, repeatBuyers) => {
    expect(run({ locale, days, firstBuyers, repeatBuyers })).toMatchObject({ status: "reviewed", days: 14, firstBuyers: 12, repeatBuyers: 3 });
  });
  test.each(["13", "499"])("withholds repeats above the cohort count (%s)", repeatBuyers =>
    expect(run({ repeatBuyers })).toEqual({ status: "tooManyRepeats", field: "repeatBuyers" }),
  );
  test.each(["-1", "7.0", "1e1", " 0", "first", "501", "1२", "0123"])("rejects malformed count %s", repeatBuyers =>
    expect(run({ locale: "hi", repeatBuyers })).toEqual({ status: "invalid", field: "repeatBuyers" }),
  );
  test("native explicit zeros do not alias unknowns, and input fields don't accept pasted customer text", () => {
    expect(run({ locale: "te", repeatBuyers: "౦" })).toMatchObject({ status: "reviewed", repeatBuyers: 0 });
    expect(run({ locale: "hi", repeatBuyers: "०" })).toMatchObject({ status: "reviewed", repeatBuyers: 0 });
    expect(acceptsRepeatMonthDraft("2028-")).toBe(true);
    expect(acceptsRepeatMonthDraft("2028-02 sample@example.invalid")).toBe(false);
    expect(acceptsRepeatNumberDraft("1234567890")).toBe(false);
  });
});
