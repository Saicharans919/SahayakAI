import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ApiError } from "../api/client";
import { formatApiError } from "../api/requestPolicy";
import { EntryReceipt } from "../features/entries/EntryReceipt";
import { getTranslations, LANGUAGE_META } from "../i18n";
import { humanizeActionType, humanizeEvidenceTier, humanizePolicyOutcome } from "../i18n/humanize";
import { getMissingVoiceNotice } from "../voice/audioController";

describe("Founder-facing decision and receipt wording", () => {
  it.each(LANGUAGE_META)("keeps advice and labels within the known contract in $short", ({ short: lang }) => {
    const t = getTranslations(lang);
    const f = t.flows.f02;
    expect(humanizePolicyOutcome("applicable", lang)).toBe(f.outcomeApplicable);
    expect(humanizePolicyOutcome("not_applicable", lang)).toBe(f.outcomeNotApplicable);
    expect(humanizePolicyOutcome("missing_facts", lang)).toBe(f.outcomeMissing);
    expect(humanizePolicyOutcome("stale_or_paused", lang)).toBe(f.outcomePaused);
    for (const raw of ["ineligible", "not eligible yet", "unexpected_new_rule", null]) {
      expect(humanizePolicyOutcome(raw, lang)).toBe(f.outcomeUnknown);
      expect(humanizePolicyOutcome(raw, lang)).not.toBe(f.outcomeApplicable);
    }
    expect(humanizeEvidenceTier("emerging", lang)).toBe(f.tierEmerging);
    expect(humanizeEvidenceTier("not_validated", lang)).toBe(f.outcomeUnknown);
    expect(humanizeActionType("udhaar_sale", lang)).toBe(t.entries.typeUdhaar);
    expect(humanizeActionType("unrecognized_wire_code", lang)).toBe(t.founderHelp.entryLabel);
    expect(getMissingVoiceNotice(lang)).toBe(t.founderHelp.missingVoice);
    expect(getMissingVoiceNotice(lang)).not.toMatch(/Gemini|TTS|Indic OS/i);
  });

  it.each(["en","hi","te"] as const)("does not present protocol errors as advice in %s", (lang) => {
    const bad = new ApiError("API /v1/private failed with HTTP 418", 418, "NEW_STATUS",
      "వివరాలు /v1/private HTTP 418", "विवरण /v1/private HTTP 418");
    expect(formatApiError(bad, lang)).toBe(getTranslations(lang).founderHelp.apiIssue);
    const unknownLocalizedCode = new ApiError("unknown", 400, "UNREVIEWED_CODE",
      "ప్రైవేట్ సమాచారం", "निजी जानकारी");
    expect(formatApiError(unknownLocalizedCode, lang)).toBe(getTranslations(lang).founderHelp.apiIssue);
    const validation = new ApiError("raw_validation", 422, "SOME_VALIDATION",
      "వివరాలు /v1/private 422", "विवरण /v1/private 422");
    expect(formatApiError(validation, lang)).not.toMatch(/private|422|raw_validation/);
    expect(bad.status).toBe(418);
    expect(bad.code).toBe("NEW_STATUS");
  });

  it("discloses the full receipt reference only on request, and drops it altogether when amounts are hidden", () => {
    const id = "adabf378-8347-4d88-8ecd-c593ef86236c";
    const props = {
      receipt: { operationId:"op", transactionId:id, actionType:"expense" as const,
        status:"committed" as const, amountInr:"120.00", item:"", note:"", practiceMode:false,
        recordedAt:"2026-12-01T10:00:00Z" },
      t:getTranslations("en"), language:"en" as const, silentMode:true, onNewEntry:()=>{},
    };
    const view = render(<EntryReceipt {...props} hideAmounts={false} />);
    const full = screen.getByTestId("entry-receipt-txnid");
    const disclosure = full.closest("details")!;
    expect(disclosure.open).toBe(false);
    const summary = disclosure.querySelector("summary")!;
    expect(summary.textContent).toContain(id.slice(-8));
    expect(summary.textContent).not.toContain(id);
    fireEvent.click(summary);
    expect(disclosure.open).toBe(true);
    expect(full.textContent).toBe(id);
    view.rerender(<EntryReceipt {...props} hideAmounts />);
    expect(screen.queryByTestId("entry-receipt-txnid")).toBeNull();
    expect(screen.getByTestId("entry-receipt")).not.toHaveTextContent(id.slice(-8));
  });
});
