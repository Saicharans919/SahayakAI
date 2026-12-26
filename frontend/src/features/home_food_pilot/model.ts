import { exactNumber } from "../../i18n/localNumbers.ts";
import { safeOfflineText } from "../../offline/privacy.ts";

export const foodPilotLocales = ["en", "te", "hi"] as const;
export type FoodLocale = (typeof foodPilotLocales)[number];
export const supportedRegions = ["andhra", "telangana"] as const;
export type FoodRegion = "" | "outside" | (typeof supportedRegions)[number];
export const foodChannels = ["direct", "swiggy", "zomato"] as const;
export type FoodChannel = "" | (typeof foodChannels)[number];
export const evidenceFields = ["interest", "home", "foodRules", "handover", "buyerCoverage", "merchantOnboarding"] as const;
export type FoodEvidenceField = (typeof evidenceFields)[number];
export type EvidenceStatus = "" | "confirmedByFounder" | "notConfirmed";
export const economicsFields = ["portions", "batchCost", "sellingCost", "price"] as const;
export type EconomicsField = (typeof economicsFields)[number];
export type FoodPilotDraft = Readonly<{
  locale: FoodLocale;
  region: FoodRegion;
  area: string;
  menu: string;
  channel: FoodChannel;
} & Record<FoodEvidenceField, EvidenceStatus> & Record<EconomicsField, string>>;
export type FoodNext =
  | "chooseRegion" | "outside" | "addArea" | "addMenu" | "checkInterest" | "checkHome"
  | "chooseChannel" | "checkFoodRules" | "checkHandover" | "checkBuyerCoverage" | "checkMerchantOnboarding"
  | "checkEconomics" | "reviseEconomics" | "preparePaidPilot";
type Economics =
  | Readonly<{ status: "notScoped" }>
  | Readonly<{ status: "missing" | "invalid"; field: EconomicsField }>
  | Readonly<{ status: "known"; minimumCostPaise: number; proposedPricePaise: number; differencePaise: number; roundedUp: boolean }>;
export type FoodPilotReview = Readonly<{ next: FoodNext; economics: Economics }>;

const freshAnswers = {
  interest: "", home: "", foodRules: "", handover: "", buyerCoverage: "", merchantOnboarding: "",
  portions: "", batchCost: "", sellingCost: "", price: "",
} as const;
export const newFoodPilot = (locale: FoodLocale): FoodPilotDraft => ({
  locale, region: "", area: "", menu: "", channel: "", ...freshAnswers,
});
const safeLabel = /^[\p{L}\p{M} ,.()'-]+$/u;
const contactLabel = /(?:^|[,.])\s*(?:customer|buyer|name|id|address|phone|contact|api key|password|పేరు|చిరునామా|ఫోన్|పిన్|नाम|पता|फ़ोन|फोन|आईडी|पिन)\s*:/iu;

// Public area words/dish names only. No customer list, precise address, IDs,
// contacts, URLs, notes, or documents are imported or stored by this tool.
export function foodLabelStatus(raw: unknown): "valid" | "missing" | "invalid" {
  if (typeof raw !== "string" || raw.length > 64) return "invalid";
  if (raw.trim() === "" && /^[ ]*$/u.test(raw)) return "missing";
  const probe = raw.normalize("NFKC");
  if (!safeLabel.test(raw) || !/\p{L}/u.test(raw) || contactLabel.test(probe) ||
      safeOfflineText(raw, 64) === "") return "invalid";
  return "valid";
}

export type FoodEdit = Partial<Omit<FoodPilotDraft, "locale">>;
export function updateFoodPilot(draft: FoodPilotDraft, patch: FoodEdit): FoodPilotDraft {
  const regionChanged = patch.region !== undefined && draft.region !== patch.region;
  const scopeChanged = regionChanged ||
    (patch.area !== undefined && draft.area !== patch.area) || (patch.menu !== undefined && draft.menu !== patch.menu);
  if (scopeChanged) {
    return { ...draft, ...patch, ...freshAnswers, channel: "", area: patch.area ?? (regionChanged ? "" : draft.area) };
  }
  if (patch.channel !== undefined && draft.channel !== patch.channel) {
    return { ...draft, ...patch, foodRules: "", handover: "", buyerCoverage: "", merchantOnboarding: "", sellingCost: "", price: "" };
  }
  return { ...draft, ...patch };
}

const isInScope = (region: unknown): region is (typeof supportedRegions)[number] =>
  supportedRegions.some(value => value === region);
const scoped = (draft: FoodPilotDraft) =>
  isInScope(draft.region) && foodLabelStatus(draft.area) === "valid" && foodLabelStatus(draft.menu) === "valid";
const validChannel = (channel: unknown) => foodChannels.some(value => channel === value);
const checked = (value: unknown) => value === "confirmedByFounder";

function calculate(draft: FoodPilotDraft): Economics {
  if (!scoped(draft) || !validChannel(draft.channel)) return { status: "notScoped" };
  const amounts = [] as number[];
  for (const field of economicsFields) {
    const parsed = exactNumber({ text: draft[field], locale: draft.locale }, field === "portions" ? "quantity" : "rupees");
    if (parsed.status !== "ok") return { status: parsed.status, field };
    amounts.push(parsed.value);
  }
  const [portions, batchCost, sellingCost, price] = amounts.map(BigInt);
  const roundedUp = batchCost % portions !== 0n;
  const minimumCostPaise = (batchCost + portions - 1n) / portions + sellingCost;
  return { status: "known", minimumCostPaise: Number(minimumCostPaise), proposedPricePaise: Number(price),
    differencePaise: Number(price - minimumCostPaise), roundedUp };
}

/** Advice about planning only. Every locality/permission/coverage check is self-reported. */
export function reviewFoodPilot(draft: FoodPilotDraft): FoodPilotReview {
  if (!draft || !foodPilotLocales.includes(draft.locale)) return { next: "chooseRegion", economics: { status: "notScoped" } };
  const economics = calculate(draft);
  const show = (next: FoodNext): FoodPilotReview => ({ next, economics });
  if (!isInScope(draft.region)) return show(draft.region === "outside" ? "outside" : "chooseRegion");
  if (foodLabelStatus(draft.area) !== "valid") return show("addArea");
  if (foodLabelStatus(draft.menu) !== "valid") return show("addMenu");
  if (!checked(draft.interest)) return show("checkInterest");
  if (!checked(draft.home)) return show("checkHome");
  if (!validChannel(draft.channel)) return show("chooseChannel");
  if (!checked(draft.foodRules)) return show("checkFoodRules");
  if (draft.channel === "direct") {
    if (!checked(draft.handover)) return show("checkHandover");
  } else {
    if (!checked(draft.buyerCoverage)) return show("checkBuyerCoverage");
    if (!checked(draft.merchantOnboarding)) return show("checkMerchantOnboarding");
  }
  if (economics.status !== "known") return show("checkEconomics");
  if (economics.differencePaise <= 0) return show("reviseEconomics");
  return show("preparePaidPilot");
}
