import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import { contextualBuyerInquiry } from "../features/founder_local_journey/buyer-inquiry-copy";
import { reportedBuyerPriceCopy } from "../features/founder_local_journey/customer-check-copy";
import { skillOptions } from "../features/founder_local_journey/focused-guide-copy";

const id = (name: string) => `local-founder-${name}`;
const get = (name: string) => screen.getByTestId(id(name));
const find = (name: string) => screen.queryByTestId(id(name));
const click = (name: string) => fireEvent.click(get(name));
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const cases = [
  ["en", "Lunch-box meal service (pre-orders)", "Homemade snacks for sale", "before spending"],
  ["te", "ఆర్డర్ ప్రకారం భోజనం బాక్సులు అందించే వ్యాపారం", "ఇంట్లో చేసిన చిరుతిళ్ల అమ్మకం", "ఖర్చు చేయకుండా"],
  ["hi", "पहले से बुक किए जाने वाले लंच बॉक्स का कारोबार", "घर के बने नाश्ते की बिक्री", "बिना खर्च किए"],
] as const;

test.each(cases.flatMap(([locale, meals, snacks, warning]) => [
  [locale, 0, meals, warning], [locale, 1, snacks, warning],
] as const))("%s option %i describes a business, then reviews the matching buyer question before spending", (locale, option, offer, warning) => {
  const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
  const storage = vi.spyOn(Storage.prototype, "setItem");
  const owner = vi.fn(); const records = vi.fn();
  render(<FounderLocalJourney initialLocale={locale} adultConfirmed presentation="focused" onExit={vi.fn()} onOpenOwnerTask={owner} onOpenRecords={records}/>);
  click("mode-discover"); click("skill-cook");
  expect(get(`skill-idea-${option}`)).toHaveTextContent(offer);
  expect(get(`skill-idea-${option}`).closest("section")).toHaveTextContent(warning);
  click(`skill-idea-${option}`);
  expect(get("offer")).toHaveValue(offer);
  expect(find("quantity")).toBeNull(); expect(find("businessCash")).toBeNull();
  click("buyer-open"); click("buyer-unknown"); click("buyer-review");
  const query = contextualBuyerInquiry(locale, { skill: "cook", option });
  expect(get("buyer-result")).toHaveTextContent(query.question);
  expect(get("buyer-change-criterion")).toHaveTextContent(query.criterion);
  expect(get("buyer-result")).toHaveAttribute("data-source-status", "notDemandEvidence");
  expect(find("quantity")).toBeNull(); expect(find("businessCash")).toBeNull();
  expect(fetch).not.toHaveBeenCalled(); expect(storage).not.toHaveBeenCalled();
  expect(owner).not.toHaveBeenCalled(); expect(records).not.toHaveBeenCalled();
});

test.each(["en", "te", "hi"] as const)("%s options for other named skills still remain two distinct labels", locale => {
  for (const skill of ["sew", "repair", "teach", "sell"] as const) {
    const offers = skillOptions(locale, skill, "");
    expect(offers).toHaveLength(2); expect(offers[0]).not.toBe(offers[1]);
  }
  expect(skillOptions(locale, "other", "Mujhe silai nahi aati")).toEqual([]);
});

test("Telugu broken-item inquiry asks how the difficulty is handled, not how a broken item is used", () => {
  expect(contextualBuyerInquiry("te", {skill:"repair", option:0}).question).toContain("ఇప్పుడెలా ఆ సమస్యను ఎదుర్కొంటున్నారు?");
});

test("Hindi reports an exact quoted price, not a correct or verified price", () => {
  expect(reportedBuyerPriceCopy.hi.open).toBe("उन्होंने ठीक-ठीक रकम बताई");
  expect(reportedBuyerPriceCopy.hi.boundary).toContain("बिक्री, मिली रकम या खर्च करने की अनुमति नहीं");
});
