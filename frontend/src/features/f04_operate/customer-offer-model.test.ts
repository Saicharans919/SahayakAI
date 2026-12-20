import { expect, test } from "vitest";
import { numberLimits, type NumberDraft } from "../../i18n/localNumbers.ts";
import {
  checkOfferLabel, offerFields, offerLabelLimits, reviewCustomerOffer, type OfferDraft, type OfferField,
} from "./customer-offer-model.ts";

const number = (text: string, locale: NumberDraft["locale"] = "en"): NumberDraft => ({ text, locale });
const example = (patch: Partial<OfferDraft> = {}): OfferDraft => ({
  item: "Fictional handbound notebook", quantity: number("12"), unit: "piece",
  unitPrice: number("19.95"), validThrough: "2028-02-29", ...patch,
});

test("12 × ₹19.95 returns only one exact immutable reviewed offer, not an order", () => {
  const result = reviewCustomerOffer(example());
  expect(result).toStrictEqual({
    status: "complete",
    item: "Fictional handbound notebook",
    quantity: 12,
    unit: "piece",
    unitPricePaise: 1995,
    totalPaise: 23940,
    validThrough: "2028-02-29",
  });
  expect(Object.isFrozen(result)).toBe(true);
});

test("a later draft change cannot mutate the reviewed snapshot or produce its own result", () => {
  const quantity: { text: string; locale: NumberDraft["locale"] } = { text: "12", locale: "en" };
  const draft = { ...example(), quantity };
  const before = reviewCustomerOffer(draft);
  draft.item = "Edited fictional repair";
  draft.quantity.text = "2";
  expect(before).toMatchObject({ item: "Fictional handbound notebook", quantity: 12, totalPaise: 23940 });
  expect(reviewCustomerOffer(draft)).toMatchObject({ item: "Edited fictional repair", quantity: 2, totalPaise: 3990 });
});

test.each([
  { item: "  తాటి చాప  ", unit: "ఒక్కటి", quantity: number("౧౨", "te"), unitPrice: number("౧౯.౯౫", "te") },
  { item: "सिलाई की छोटी मरम्मत", unit: "काम", quantity: number("१२", "hi"), unitPrice: number("१९.९५", "hi") },
  { item: "Bicycle repair service", unit: "visit", quantity: number("12", "hi"), unitPrice: number("19.95", "te") },
])("plain active-language labels keep exact authored text and use the shared numeric parser", patch => {
  expect(reviewCustomerOffer(example(patch))).toStrictEqual({
    status: "complete", item: patch.item, quantity: 12, unit: patch.unit,
    unitPricePaise: 1995, totalPaise: 23940, validThrough: "2028-02-29",
  });
});

test.each([
  ["item", { item: " " }],
  ["quantity", { quantity: number("") }],
  ["unit", { unit: "" }],
  ["unitPrice", { unitPrice: number("") }],
  ["validThrough", { validThrough: "" }],
] as const)("a missing %s never produces partial math or echoes draft content", (field, value) => {
  const out = reviewCustomerOffer(example(value));
  expect(out).toStrictEqual({ status: "missing", field });
  expect(Object.isFrozen(out)).toBe(true);
});

test("zero is explicitly valid for unit price and never valid for quantity", () => {
  expect(reviewCustomerOffer(example({ unitPrice: number("०", "hi") })))
    .toMatchObject({ status: "complete", quantity: 12, unitPricePaise: 0, totalPaise: 0 });
  expect(reviewCustomerOffer(example({ quantity: number("0") })))
    .toStrictEqual({ status: "invalid", field: "quantity" });
  expect(reviewCustomerOffer(example({ unitPrice: number("0"), validThrough: "" })))
    .toStrictEqual({ status: "missing", field: "validThrough" });
});

test.each(["-1", "1.5", "501", "1e2", "12 ", "1,2", "९2", "2️⃣", "9".repeat(40)])(
  "rejects an invalid/non-whole quantity without rounding: %s", token => {
    expect(reviewCustomerOffer(example({ quantity: number(token, "hi") })))
      .toStrictEqual({ status: "invalid", field: "quantity" });
  },
);

test.each(["-0", "-1", "19.951", "19.", "₹19.95", "1,000", "19.९५", "19.95 ", "1000000.00", "9".repeat(40)])(
  "rejects an invalid/overflowing price without truncating or rounding: %s", token => {
    expect(reviewCustomerOffer(example({ unitPrice: number(token, "hi") })))
      .toStrictEqual({ status: "invalid", field: "unitPrice" });
  },
);

test("maximum admitted factors multiply exactly in integer paise, including a one-paise difference", () => {
  expect(reviewCustomerOffer(example({ quantity: number("500"), unitPrice: number("999999.99") })))
    .toMatchObject({ status: "complete", quantity: numberLimits.maxQuantity,
      unitPricePaise: numberLimits.maxPaise, totalPaise: 49_999_999_500 });
  expect(reviewCustomerOffer(example({ quantity: number("500"), unitPrice: number("0.01") })))
    .toMatchObject({ status: "complete", totalPaise: 500 });
});

test.each(["0000-01-01", "1900-02-29", "2027-02-29", "2028-02-30", "2028-04-31",
  "2028-00-01", "2028-13-01", "2028-01-00", "2028-01-32", "2028-1-09",
  "29/02/2028", "२०२८-०२-२९", "2028-02-29T00:00:00Z", "2028-02-29 ", "2028-02-29\n", " "])(
  "rejects a noncanonical/impossible calendar date without exposing a preview: %s", validThrough => {
    expect(reviewCustomerOffer(example({ validThrough })))
      .toStrictEqual({ status: "invalid", field: "validThrough" });
  },
);

test.each(["0001-01-01", "2000-02-29", "1999-05-31", "2028-02-29", "9999-12-31"])(
  "retains the typed Gregorian date %s with no time-zone, current-day, or expiry inference", validThrough => {
    expect(reviewCustomerOffer(example({ validThrough }))).toMatchObject({ status: "complete", validThrough });
  },
);

test.each([
  "fixture@example.invalid", "buyer＠sample", "https://example.invalid",
  "contact: example", "mobile: add later", "+00 (123) 456-7890",
  "१२३.४५६.७८९०", "1234 5678 9012", "ABCDE1234F",
  "A B C D E-1 2 3 4-F", "API key: sample", "Bearer fixture",
  "item\u202ename", "item\u0000name", "item\nname", "item\u2028name",
])("rejects an obvious identifier, contact, credential, or control string without echoing it", value => {
  expect(checkOfferLabel("item", value)).toBe("invalid");
  expect(checkOfferLabel("unit", value)).toBe("invalid");
  expect(reviewCustomerOffer(example({ item: value }))).toStrictEqual({ status: "invalid", field: "item" });
  expect(reviewCustomerOffer(example({ unit: value }))).toStrictEqual({ status: "invalid", field: "unit" });
});

test.each([
  "Customer: Sample Person",
  "Name: Sample Person",
  "ID: TEST-0001",
  "చిరునామా: ఊహా వీధి",
  "కస్టమర్ పేరు: నమూనా వ్యక్తి",
  "पता: काल्पनिक गली",
  "  Buyer ID = TEST-0001",
  "Name：Sample Person",
  "పేరు: ఉదాహరణ",
  "ग्राहक का नाम = नमूना",
])("rejects only explicit labeled personal fields, never echoing the contents: %s", text => {
  expect(checkOfferLabel("item", text)).toBe("invalid");
  expect(reviewCustomerOffer(example({ item: text, unitPrice: number("0") })))
    .toStrictEqual({ status: "invalid", field: "item" });
});

test.each(["Name:", "ID = ", "పేరు:", "पता:"])("a complete label prefix %s is rejected before keeping a value", text => {
  expect(checkOfferLabel("unit", text)).toBe("invalid");
  expect(reviewCustomerOffer(example({ unit: text }))).toStrictEqual({ status: "invalid", field: "unit" });
});

test.each([
  "Phone case fitting", "Name tag engraving", "ID-card holder", "Customer service: touch-up",
  "కస్టమర్ కార్డ్ హోల్డర్", "नाम की पट्टी बनाना",
])("a benign product or service label still produces the exact reviewed offer: %s", item => {
  expect(checkOfferLabel("item", item)).toBe("valid");
  expect(reviewCustomerOffer(example({ item })))
    .toMatchObject({ status: "complete", item, unitPricePaise: 1995, totalPaise: 23940 });
});

test.each(["पता: काल्पनिक गली", "ID: TEST-0001", "ఐడీ: నమూనా"])(
  "the same anchored label protection rejects a complete short unit value: %s", unit => {
    expect(unit.length).toBeLessThanOrEqual(offerLabelLimits.unit);
    expect(checkOfferLabel("unit", unit)).toBe("invalid");
    expect(reviewCustomerOffer(example({ unit }))).toStrictEqual({ status: "invalid", field: "unit" });
  },
);

test.each(["Phone case fitting", "Name tag engraving", "ID-card holder"])(
  "a harmless unlabelled phrase isn't rejected as a unit: %s", unit => {
    expect(checkOfferLabel("unit", unit)).toBe("valid");
    expect(reviewCustomerOffer(example({ unit }))).toMatchObject({ status: "complete", unit, totalPaise: 23940 });
  },
);

test.each([
  ["item", "Bicycle fitting; Customer: Sample Person"],
  ["item", "చాప అమరిక; కస్టమర్ పేరు: నమూనా వ్యక్తి"],
  ["item", "सिलाई सेवा; पता: काल्पनिक गली"],
  ["unit", "pc; Customer: Sample"],
  ["unit", "ముక్క; పేరు: నమూనా"],
  ["unit", "पीस; पता: नमूना"],
  ["item", "Fitting； Name： Sample Person"],
  ["unit", "unit; join; ID = TEST-1"],
] as const)("rejects the explicit personal label in a later %s segment without raw text or totals: %s", (field, value) => {
  expect(value.length).toBeLessThanOrEqual(offerLabelLimits[field]);
  expect(checkOfferLabel(field, value)).toBe("invalid");
  expect(reviewCustomerOffer(example({ [field]: value }))).toStrictEqual({ status: "invalid", field });
});

test.each([
  ["item", "Bicycle fitting; customer service: touch-up"],
  ["item", "Name tag engraving; ID-card holder"],
  ["item", "కప్పు; పేరు ఫలకం"],
  ["item", "सिलाई; नाम की पट्टी"],
  ["unit", "visit; touch-up"],
  ["unit", "piece; holder"],
] as const)("preserves ordinary text in an authored %s with multiple segments: %s", (field, value) => {
  expect(checkOfferLabel(field, value)).toBe("valid");
  expect(reviewCustomerOffer(example({ [field]: value })))
    .toMatchObject({ status: "complete", [field]: value, totalPaise: 23940, validThrough: "2028-02-29" });
});

test.each([
  ["item", "Bicycle fitting, Customer: Sample Person"],
  ["item", "చాప అమరిక, కస్టమర్ పేరు: నమూనా వ్యక్తి"],
  ["item", "सिलाई सेवा, पता: काल्पनिक गली"],
  ["unit", "pc, Customer: Sample"],
  ["unit", "ముక్క, పేరు: నమూనా"],
  ["unit", "पीस, पता: नमूना"],
  ["item", "Fitting， Name： Sample Person"],
  ["unit", "piece， ID=TEST-1"],
] as const)("rejects explicit personal labels in comma-separated %s text without echo or partial totals: %s", (field, value) => {
  expect(value.length).toBeLessThanOrEqual(offerLabelLimits[field]);
  expect(checkOfferLabel(field, value)).toBe("invalid");
  expect(reviewCustomerOffer(example({ [field]: value }))).toStrictEqual({ status: "invalid", field });
});

test.each([
  ["item", "Bicycle fitting, customer service: touch-up"],
  ["item", "Name tag engraving， ID-card holder"],
  ["item", "కప్పు, పేరు ఫలకం"],
  ["item", "सिलाई, नाम की पट्टी"],
  ["unit", "per visit, short"],
  ["unit", "piece， single"],
] as const)("ordinary comma-separated %s text remains exact in the reviewed offer: %s", (field, value) => {
  expect(checkOfferLabel(field, value)).toBe("valid");
  expect(reviewCustomerOffer(example({ [field]: value }))).toMatchObject({
    status: "complete", [field]: value, unitPricePaise: 1995, totalPaise: 23940, validThrough: "2028-02-29",
  });
});

test("short label bounds are explicit; never truncate or silently reformat authored item/unit", () => {
  expect(checkOfferLabel("item", "")).toBe("missing");
  expect(checkOfferLabel("unit", "  ")).toBe("missing");
  expect(checkOfferLabel("item", "a".repeat(offerLabelLimits.item))).toBe("valid");
  expect(checkOfferLabel("unit", "a".repeat(offerLabelLimits.unit))).toBe("valid");
  expect(checkOfferLabel("item", "a".repeat(offerLabelLimits.item + 1))).toBe("invalid");
  expect(checkOfferLabel("unit", "a".repeat(offerLabelLimits.unit + 1))).toBe("invalid");
  expect(checkOfferLabel("item", "Phone stand, 12 cm")).toBe("valid");
  expect(checkOfferLabel("unit", "per 6-pack")).toBe("valid");
  expect(reviewCustomerOffer(example({ item: "  leaf trays  ", unit: "  pack  " })))
    .toMatchObject({ status: "complete", item: "  leaf trays  ", unit: "  pack  " });
});

test("only own explicit data can complete a review; inherited values and accessors never supply them", () => {
  const d = example();
  let invoked = 0;
  const getter = () => { invoked++; return "Untrusted"; };
  const inherited = Object.create(d) as OfferDraft;
  const received = example({ quantity: Object.create(number("12")) });
  const accessors = Object.defineProperty({ ...d }, "unit", { get: getter });
  const nested = example({ unitPrice: Object.defineProperty({ locale: "en" }, "text", { get: getter }) as NumberDraft });
  expect(reviewCustomerOffer(inherited)).toStrictEqual({ status: "missing", field: "item" });
  expect(reviewCustomerOffer(received)).toStrictEqual({ status: "invalid", field: "quantity" });
  expect(reviewCustomerOffer(accessors)).toStrictEqual({ status: "invalid", field: "unit" });
  expect(reviewCustomerOffer(nested)).toStrictEqual({ status: "invalid", field: "unitPrice" });
  const extra = Object.defineProperty({ ...d }, "neglected", { get: getter });
  const projected = reviewCustomerOffer(extra);
  expect(projected).toMatchObject({ status: "complete" });
  expect(projected).not.toHaveProperty("neglected");
  expect(invoked).toBe(0);
});

test("rejects malformed boundary values and reports the first missing field in a stable order", () => {
  expect(offerFields).toStrictEqual(["item", "quantity", "unit", "unitPrice", "validThrough"] satisfies OfferField[]);
  expect(reviewCustomerOffer(null as unknown as OfferDraft)).toStrictEqual({ status: "invalid", field: "item" });
  expect(reviewCustomerOffer({} as OfferDraft)).toStrictEqual({ status: "missing", field: "item" });
  expect(reviewCustomerOffer(example({ unitPrice: { text: "19.95", locale: "xx" } as unknown as NumberDraft })))
    .toStrictEqual({ status: "invalid", field: "unitPrice" });
  expect(reviewCustomerOffer(example({ quantity: number(""), unit: "", unitPrice: number(""), validThrough: "" })))
    .toStrictEqual({ status: "missing", field: "quantity" });
});
