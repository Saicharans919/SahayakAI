import { describe, expect, test } from "vitest";
import { numberLimits, type NumberDraft } from "../../i18n/localNumbers.ts";
import { cashCloseFields, checkCashClose, type CashCloseInput } from "./cash-close-model.ts";

const amount = (text: string, locale: NumberDraft["locale"] = "en"): NumberDraft => ({ text, locale });
const example = (counted = "150"): CashCloseInput => ({
  opening: amount("100"), received: amount("80"), paid: amount("20"), counted: amount(counted),
});

describe("physical cash check", () => {
  test.each([
    ["150", "short", -1000, "recount_cash"],
    ["170", "excess", 1000, "recount_cash"],
    ["160", "exact", 0, "check_cash_only"],
  ] as const)("calculates 100 + 80 − 20 vs %s using exact paise", (counted, status, differencePaise, nextCheck) => {
    expect(checkCashClose(example(counted))).toEqual({
      status, field: null, expectedPaise: 16000, differencePaise, nextCheck,
    });
  });

  test("explicit zero is a real amount, including at a zero expected balance", () => {
    const zero = { opening: amount("0"), received: amount("0.0"), paid: amount("0.00"), counted: amount("0") };
    expect(checkCashClose(zero)).toEqual({
      status: "exact", field: null, expectedPaise: 0, differencePaise: 0, nextCheck: "check_cash_only",
    });
    expect(checkCashClose({ ...zero, counted: amount("0.01") })).toEqual({
      status: "excess", field: null, expectedPaise: 0, differencePaise: 1, nextCheck: "recount_cash",
    });
  });

  test("handles authored digit scripts and single paise without float conversion", () => {
    expect(checkCashClose({
      opening: amount("౦.౧౦", "te"), received: amount("०.२०", "hi"), paid: amount("0.29"), counted: amount("0.00"),
    })).toEqual({ status: "short", field: null, expectedPaise: 1, differencePaise: -1, nextCheck: "recount_cash" });
  });

  test.each(cashCloseFields)("%s blank, absent or undefined remains missing rather than zero", field => {
    const expected = { status: "missing", field, expectedPaise: null, differencePaise: null, nextCheck: "enter_amount" };
    const omitted = { ...example() };
    delete omitted[field];
    expect(checkCashClose(omitted)).toEqual(expected);
    expect(checkCashClose({ ...example(), [field]: undefined })).toEqual(expected);
    expect(checkCashClose({ ...example(), [field]: amount("") })).toEqual(expected);
  });

  test("one stable first issue, and no comparison when opening/receiving/paying/counting is incomplete", () => {
    expect(checkCashClose({})).toMatchObject({ status: "missing", field: "opening", nextCheck: "enter_amount" });
    expect(checkCashClose({ ...example(), paid: amount("0"), received: amount(" "), counted: amount("") })).toEqual({
      status: "invalid", field: "received", expectedPaise: null, differencePaise: null, nextCheck: "check_amount",
    });
  });

  test.each([
    amount(" "), amount(" 0"), amount("-1"), amount("+0"), amount("₹0"), amount("1,000"),
    amount(".50"), amount("1."), amount("1.001"), amount("1e3"), amount("1 2"),
    amount("౧0.00", "te"), amount("१२३", "te"), amount("1".repeat(33)),
    amount("900719925474099.99"), amount("1000000"),
    { text: "0", locale: "unknown" }, { text: 0, locale: "en" }, 0, NaN, Infinity, null,
  ])("malformed or unsafe counted amount remains invalid: %j", value => {
    expect(checkCashClose({ ...example(), counted: value as NumberDraft })).toEqual({
      status: "invalid", field: "counted", expectedPaise: null, differencePaise: null, nextCheck: "check_amount",
    });
  });

  test("independently known paid above available cash is inconsistent, not a short or negative balance", () => {
    expect(checkCashClose({ ...example("0"), paid: amount("180.01") })).toEqual({
      status: "inconsistent", field: "paid", expectedPaise: null, differencePaise: null, nextCheck: "check_cash_paid",
    });
  });

  test("two maximum fields can be added exactly, without accepting an over-limit input", () => {
    const max = amount("999999.99");
    expect(checkCashClose({ opening: max, received: max, paid: amount("0"), counted: max })).toEqual({
      status: "short", field: null, expectedPaise: numberLimits.maxPaise * 2,
      differencePaise: -numberLimits.maxPaise, nextCheck: "recount_cash",
    });
    expect(checkCashClose({ ...example(), opening: amount("1000000.00") })).toMatchObject({
      status: "invalid", field: "opening", expectedPaise: null, differencePaise: null,
    });
  });

  test("reads only the four declared fields; never samples dates, effects or other cash buckets", () => {
    const source = Object.freeze(Object.defineProperties(Object.fromEntries(
      Object.entries(example()).map(([key, value]) => [key, Object.freeze(value)]),
    ), {
      credit: { get() { throw Error("credit is excluded"); } },
      digital: { get() { throw Error("digital is excluded"); } },
      date: { get() { throw Error("there is no date"); } },
      save: { get() { throw Error("there is no write"); } },
    }));
    const first = checkCashClose(source);
    expect(checkCashClose(source)).toEqual(first);
    expect(source.opening).toEqual(amount("100"));
    expect(Object.keys(first).sort()).toEqual(["differencePaise", "expectedPaise", "field", "nextCheck", "status"]);
  });

  test("an inherited field is missing and an accessor field is invalid without executing it", () => {
    const { opening: _unused, ...rest } = example();
    const inherited = Object.assign(Object.create({ opening: amount("100") }), rest);
    expect(checkCashClose(inherited)).toMatchObject({ status: "missing", field: "opening" });
    const accessor = Object.defineProperty({ ...example() }, "opening", { get() { throw Error("must not read"); } });
    expect(checkCashClose(accessor)).toMatchObject({ status: "invalid", field: "opening" });
  });
});
