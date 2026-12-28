import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  apiClient,
  type DecisionReceiptBuildResponse,
  type VentureCaseResponse,
  type VentureQuoteResponse,
} from "../../api/client";
import OwnerVentureCasesPanel from "./OwnerVentureCasesPanel";
import { emptyScenario, matchesReview, parseRupeesToPaise, reviewScenario } from "./receiptReview";
import { VentureEvidence } from "./VentureEvidence";

const repair: VentureCaseResponse = {
  id: "case-a", venture_id: "repair", label: "Kurnool repair", entry_mode: "challenge_idea",
  status: "active", case_revision: 2, business_category: "tailoring",
  confirmed_facts: { founder_skill: "Sewing" }, withdrawn_dependencies: [],
  created_at: "2026-12-27T00:00:00Z", updated_at: "2026-12-28T00:00:00Z",
};
const shop: VentureCaseResponse = {
  ...repair, id: "case-b", venture_id: "shop", label: "Tile shop", entry_mode: "existing_operator",
};
const quote: VentureQuoteResponse = {
  id: "row-a", venture_id: "repair", quote_code: "q-a", label: "Fabric roll", amount_paise: 12500,
  required: true, status: "active", effective_status: "active", issued_on: "2026-12-27",
  created_at: "2026-12-27T00:00:00Z",
};
const result: DecisionReceiptBuildResponse = {
  saved: false,
  dependency_pin: {
    case_revision: 2, active_quote_ids: [], withdrawn_or_expired_quote_ids: [],
    evaluated_rule_codes: [], as_of: "2026-12-28",
  },
  receipt: {
    schema_version: "decision_receipt.v1", verdict: "needs_more_facts", language_code: "en",
    approval_required: true, summary: "Original advice", cheapest_safe_next_step: "Ask a buyer",
    assumptions_labeled_as_examples: ["Example cost only"],
    missing_facts: [{ key: "demand", question: "Who would buy?", why_it_matters: "Avoid excess stock" }],
    calculations: [{ label: "Cloth cost", amount_paise: 12500, display_value: "₹125", engine_source: "blueprint_cash" }],
  },
};
const CHECKED_SUMMARY = "Some required details are missing. We cannot decide to spend yet.";
const CHECKED_NEXT = "Check the missing details below before making a decision.";

const by = (id: string) => screen.getByTestId("venture-" + id);
const build = () => fireEvent.click(by("build-receipt-btn"));
const change = (name: string, value: string) => fireEvent.change(by("scenario-" + name), { target: { value } });
const openMath = () => fireEvent.click(screen.getByRole("button", { name: /Extra cost check/ }));
function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function setup() {
  vi.spyOn(apiClient, "listVentureCases").mockResolvedValue({ cases: [repair, shop] });
  const quotes = vi.spyOn(apiClient, "listVentureQuotes").mockResolvedValue({ quotes: [] });
  const request = vi.spyOn(apiClient, "buildVentureDecisionReceipt").mockResolvedValue(result);
  return { quotes, request };
}
function panel(token = "owner-a", hidden = false) {
  return <OwnerVentureCasesPanel token={token} hideAmounts={hidden} locale="en" />;
}
async function ready() {
  await waitFor(() => expect(by("build-receipt-btn")).toBeEnabled());
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Reviewed inputs and receipt scope", () => {
  it("keeps native digits, Indian grouping and day zero exact", () => {
    expect(parseRupeesToPaise("१,०२,५००.०५")).toBe(10250005);
    expect(parseRupeesToPaise("౧,౨౩౪.౫")).toBe(123450);
    for (const raw of ["5,00", "1,,000", "1,2,3", "12,3.23", "40.005", "9e6", "90071992547409.92"]) {
      expect(parseRupeesToPaise(raw)).toBeNull();
    }
    expect(reviewScenario({ ...emptyScenario, opening: "0", outflowDay: "0", outflow: "125.05" }))
      .toMatchObject({ scenario: { dated_cash: { opening_cash_paise: 0, events: [{ day_index: 0, amount_paise: 12505 }] } } });
  });

  it("does not truncate, clamp or silently skip incomplete scenarios", () => {
    for (const outflowDay of ["", "367", "-1", "1.6", "1e2"]) {
      expect(reviewScenario({ ...emptyScenario, opening: "1000", outflow: "300", outflowDay })).toEqual({ error: "invalidDay" });
    }
    const draft = { ...emptyScenario, quantity: "२२", coverage: "२.५", minimum: "12", price: "200" };
    expect(reviewScenario(draft)).toMatchObject({ scenario: { moq_purchase: {
      required_quantity: "22", coverage_per_pack: "2.5", moq_packs: 12, price_per_pack_paise: 20000,
    } } });
    for (const invalid of [{ minimum: "1.5" }, { coverage: "0" }, { quantity: "-1" }, { price: "" }]) {
      expect(reviewScenario({ ...draft, ...invalid })).toEqual({ error: "invalidPack" });
    }
  });

  it("matches quote codes or row IDs only within the active case and date", () => {
    const withQuote = { ...result, dependency_pin: { ...result.dependency_pin, active_quote_ids: ["q-a"] } };
    expect(matchesReview(withQuote, repair, [quote], "en")).toBe(true);
    expect(matchesReview(withQuote, shop, [quote], "en")).toBe(false);
    expect(matchesReview(withQuote, repair, [quote], "te")).toBe(false);
    expect(matchesReview(withQuote, repair, [{ ...quote, expires_on: "2026-12-27" }], "en")).toBe(false);
    const retired = { ...quote, status: "withdrawn" as const, effective_status: "withdrawn" as const };
    expect(matchesReview(withQuote, repair, [retired], "en")).toBe(false);
    expect(matchesReview({ ...result, dependency_pin: { ...result.dependency_pin,
      withdrawn_or_expired_quote_ids: [retired.id] } }, repair, [retired], "en")).toBe(true);
  });

  it("requests policy checks only on choice and separates assumptions from missing facts", async () => {
    const { request } = setup();
    render(panel());
    await ready();
    build();
    expect(await screen.findByTestId("venture-decision-receipt")).toHaveTextContent(CHECKED_SUMMARY);
    expect(by("decision-receipt")).toHaveTextContent("2026-12-28");
    expect(by("decision-receipt")).toHaveTextContent("Example cost only");
    expect(by("receipt-missing")).toHaveTextContent("Avoid excess stock");
    expect(request.mock.calls[0][1].include_category_rules).toBe(false);
    fireEvent.click(by("policy-checks"));
    expect(screen.queryByTestId("venture-decision-receipt")).toBeNull();
    expect(screen.queryByText(CHECKED_NEXT)).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
    build();
    expect(await screen.findByText(/No sources came back/)).toBeVisible();
    expect(request.mock.calls[1][1].include_category_rules).toBe(true);
    openMath();
    change("outflow-amount", "500");
    build();
    expect(by("cases-error")).toHaveTextContent("Enter opening cash");
    expect(request).toHaveBeenCalledTimes(2);
    change("opening-cash", "౮౦౦");
    change("outflow-day", "0");
    build();
    await screen.findByTestId("venture-decision-receipt");
    expect(request.mock.calls[2][1].scenario?.dated_cash?.events?.[0].day_index).toBe(0);
    change("opening-cash", "700");
    expect(by("receipt-stale")).toBeVisible();
    expect(screen.queryByText("Cloth cost")).toBeNull();
    expect(screen.queryByText(CHECKED_NEXT)).toBeNull();
    expect(by("preserved-facts")).toHaveTextContent("Sewing");
  });

  it("discards a late read after an edit and rejects a mismatched case revision", async () => {
    const { request } = setup();
    const late = pending<DecisionReceiptBuildResponse>();
    request.mockReturnValueOnce(late.promise);
    render(panel());
    await ready();
    openMath();
    change("opening-cash", "100");
    build();
    change("opening-cash", "10");
    expect(request.mock.calls[0][3]?.aborted).toBe(true);
    await act(async () => late.resolve(result));
    expect(screen.queryByTestId("venture-decision-receipt")).toBeNull();
    request.mockResolvedValueOnce({ ...result, dependency_pin: { ...result.dependency_pin, case_revision: 3 } });
    build();
    expect(await screen.findByTestId("venture-receipt-stale")).toBeVisible();
    expect(screen.queryByText(CHECKED_NEXT)).toBeNull();
  });

  it("refreshes the same case after a quote withdrawal and withholds the outdated amount", async () => {
    const { quotes, request } = setup();
    quotes.mockResolvedValueOnce({ quotes: [quote] }).mockResolvedValueOnce({
      quotes: [{ ...quote, status: "withdrawn", effective_status: "withdrawn" }],
    });
    request.mockResolvedValue({ ...result, dependency_pin: {
      ...result.dependency_pin, active_quote_ids: [quote.quote_code],
    } });
    render(panel());
    await ready();
    build();
    await screen.findByTestId("venture-decision-receipt");
    fireEvent.click(screen.getByRole("button", { name: /Refresh saved plans/ }));
    await ready();
    expect(quotes).toHaveBeenCalledTimes(2);
    expect(by("quote-row-q-a")).toHaveTextContent("Withdrawn");
    expect(screen.queryByTestId("venture-decision-receipt")).toBeNull();
    build();
    expect(await screen.findByTestId("venture-receipt-stale")).toHaveTextContent("Refresh the case");
    expect(screen.queryByText("Cloth cost")).toBeNull();
    expect(by("preserved-facts")).toHaveTextContent("Sewing");
  });

  it("syncs case revision after withdrawing a quote so an immediate rebuild matches, while rejecting stale revisions", async () => {
    const { quotes, request } = setup();
    const withdrawnQuote: VentureQuoteResponse = {
      ...quote, status: "withdrawn", effective_status: "withdrawn",
    };
    quotes.mockResolvedValueOnce({ quotes: [quote] });
    const withdrawSpy = vi.spyOn(apiClient, "withdrawVentureQuote").mockResolvedValue(withdrawnQuote);
    const getCaseSpy = vi.spyOn(apiClient, "getVentureCase").mockResolvedValue({
      ...repair, case_revision: 3,
    });
    request
      .mockResolvedValueOnce({
        ...result,
        dependency_pin: { ...result.dependency_pin, case_revision: 2, active_quote_ids: [quote.quote_code] },
      })
      .mockResolvedValueOnce({
        ...result,
        dependency_pin: { ...result.dependency_pin, case_revision: 3, withdrawn_or_expired_quote_ids: [quote.quote_code] },
      })
      .mockResolvedValueOnce({
        ...result,
        dependency_pin: { ...result.dependency_pin, case_revision: 2, withdrawn_or_expired_quote_ids: [quote.quote_code] },
      });

    render(panel());
    await ready();
    build();
    expect(await screen.findByTestId("venture-decision-receipt")).toBeVisible();

    fireEvent.click(by("quote-withdraw-q-a"));
    await waitFor(() => expect(withdrawSpy).toHaveBeenCalledOnce());
    await waitFor(() => expect(getCaseSpy).toHaveBeenCalledWith("repair", "owner-a", expect.any(AbortSignal)));
    expect(screen.queryByTestId("venture-decision-receipt")).toBeNull();
    expect(by("quote-row-q-a")).toHaveTextContent("Withdrawn");

    // Rebuilding immediately with the synced revision 3 succeeds.
    build();
    expect(await screen.findByTestId("venture-decision-receipt")).toHaveTextContent("Version 3");

    // A mismatched revision (2 instead of 3) is still rejected fail-closed.
    build();
    expect(await screen.findByTestId("venture-receipt-stale")).toHaveTextContent("Refresh the case");
    expect(screen.queryByTestId("venture-decision-receipt")).toBeNull();
  });

  it("ignores late quotes from a different venture and clears drafts on a case switch", async () => {
    const { quotes } = setup();
    const late = pending<{ quotes: VentureQuoteResponse[] }>();
    quotes.mockReturnValueOnce(late.promise);
    render(panel());
    await screen.findByTestId("venture-case-selected");
    openMath();
    change("opening-cash", "400");
    fireEvent.click(by("case-item-shop"));
    await ready();
    await act(async () => late.resolve({ quotes: [quote] }));
    expect(screen.queryByText("Fabric roll")).toBeNull();
    openMath();
    expect(by("scenario-opening-cash")).toHaveValue("");
  });

  it("unmounts private reviews on hide, owner change and case switch even if transport ignores abort", async () => {
    const { request } = setup();
    const view = render(panel());
    await ready();
    for (const switchScope of [
      () => fireEvent.click(by("case-item-shop")),
      () => view.rerender(panel("owner-b")),
      () => view.rerender(panel("owner-b", true)),
    ]) {
      const late = pending<DecisionReceiptBuildResponse>();
      request.mockReturnValueOnce(late.promise);
      build();
      switchScope();
      await act(async () => late.resolve(result));
      expect(screen.queryByTestId("venture-decision-receipt")).toBeNull();
      if (!screen.queryByTestId("venture-cases-panel-hidden")) await ready();
    }
  });
});

it.each([
  ["en", "Verified source", "Not verified.", "Outdated or paused", "Details missing"],
  ["te", "నిర్ధారించిన ఆధారం", "ఇంకా నిర్ధారించలేదు.", "గడువు ముగిసింది", "కొన్ని వివరాలు కావాలి"],
  ["hi", "सत्यापित स्रोत", "पुष्टि नहीं हुई है।", "पुरानी या रोकी", "कुछ जानकारी बाकी"],
] as const)("qualifies source status independently of the provenance bit in %s", (language, verified, lead, stale, missing) => {
  const source = {
    status: "verified" as const, provenance_verified: true, rule_or_source_code: "TEST_INTERNAL_ONLY",
    title: "Fixture", source_url: "https://office.example.org/check?draft=private", effective_from: "2026-12-20",
  };
  const { container } = render(<VentureEvidence requested result={{ ...result, receipt: {
    ...result.receipt, language_code: language, evidence_citations: [
      source, { ...source, status: "stale_or_paused" }, { ...source, status: "missing_facts" },
      { ...source, provenance_verified: false }, { ...source, source_url: "javascript:alert(1)" },
      { ...source, effective_from: "2027-01-01" },
    ],
  } }} />);
  expect(screen.getAllByText(verified)).toHaveLength(1);
  expect(container).toHaveTextContent(lead);
  expect(container).toHaveTextContent(stale);
  expect(container).toHaveTextContent(missing);
  expect(container).toHaveTextContent("office.example.org");
  expect(container.textContent).not.toMatch(/TEST_INTERNAL_ONLY|private|javascript:|stale_or_paused/u);
  expect(screen.queryByRole("link")).toBeNull();
});
