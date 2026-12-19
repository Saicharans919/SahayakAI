import type { CoFounderSchemeMatch, DomainPackConfig } from "../api/client";

export const COFOUNDER_STORAGE_KEY = "sahayak_cofounder_state";

export interface ApprovedBusinessPlan {
  businessCategory: DomainPackConfig["business_category"];
  offeringName: string;
  unitLabel: string;
  startupCostInr: number;
  totalSavingsInr: number;
  householdReserveInr: number;
  businessLimitInr: number;
  expectedDailyProfitMinInr: number;
  expectedDailyProfitMaxInr: number;
  firstThreeSteps: string[];
  schemes: CoFounderSchemeMatch[];
  approvedAt: string;
}

export interface ApprovedProfitCheck {
  id: string;
  scenarioName: string;
  sellingPriceInr: number;
  unitCostInr: number;
  unitsPerDay: number;
  actualProfitInr: number;
  cashOnHandInr: number;
  hourlyEarningsInr: number | null;
  shockedPlus20ProfitInr: number;
  explanation: string;
  approvedAt: string;
}

export interface ApprovedLedgerEntry {
  id: string;
  actionType: "sale" | "expense" | "advance" | "udhaar_sale" | "owner_draw" | "order_cancel";
  localizedActionLabel: string;
  amountInr: number;
  item: string;
  note: string;
  persistedRemotely: boolean;
  approvedAt: string;
}

export interface CoFounderSavedState {
  approvedPlan: ApprovedBusinessPlan | null;
  profitChecks: ApprovedProfitCheck[];
  entries: ApprovedLedgerEntry[];
  checkedSchemes: CoFounderSchemeMatch[];
}

export const EMPTY_COFOUNDER_STATE: CoFounderSavedState = {
  approvedPlan: null,
  profitChecks: [],
  entries: [],
  checkedSchemes: [],
};

export function loadCoFounderState(): CoFounderSavedState {
  if (typeof window === "undefined") return EMPTY_COFOUNDER_STATE;
  try {
    const raw = window.localStorage.getItem(COFOUNDER_STORAGE_KEY);
    if (!raw) return EMPTY_COFOUNDER_STATE;
    const parsed = JSON.parse(raw) as Partial<CoFounderSavedState>;
    return {
      approvedPlan: parsed.approvedPlan ?? null,
      profitChecks: Array.isArray(parsed.profitChecks) ? parsed.profitChecks : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      checkedSchemes: Array.isArray(parsed.checkedSchemes) ? parsed.checkedSchemes : [],
    };
  } catch {
    return EMPTY_COFOUNDER_STATE;
  }
}

export function saveCoFounderState(state: CoFounderSavedState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(COFOUNDER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}
