import type { AreaType, CoFounderSchemeMatch, CoFounderTurnResponse, CoFounderWorkflowStage, DomainPackConfig } from "../api/client";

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
  businessTitle?: string;
  scenarioName: string;
  sellingPriceInr: number;
  unitCostInr: number;
  unitsPerDay: number;
  actualProfitInr: number;
  cashOnHandInr?: number;
  hourlyEarningsInr?: number | null;
  shockedPlus20ProfitInr?: number;
  explanation?: string;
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
  pincode: string | null;
  state: string | null;
  areaType: AreaType | null;
  currentStage: CoFounderWorkflowStage;
  completedStages: CoFounderWorkflowStage[];
  approvedPlan: ApprovedBusinessPlan | null;
  profitChecks: ApprovedProfitCheck[];
  entries: ApprovedLedgerEntry[];
  checkedSchemes: CoFounderSchemeMatch[];
}

export const EMPTY_COFOUNDER_STATE: CoFounderSavedState = {
  pincode: null,
  state: null,
  areaType: null,
  currentStage: "S1_IDEA_SETUP",
  completedStages: [],
  approvedPlan: null,
  profitChecks: [],
  entries: [],
  checkedSchemes: [],
};

export const COFOUNDER_STAGES: readonly CoFounderWorkflowStage[] = [
  "S1_IDEA_SETUP", "S2_PRICING_FEES", "S3_GET_CUSTOMERS", "S4_PAPERWORK_OFFICE", "S5_DAILY_RUN",
];
export function validStage(value: unknown): value is CoFounderWorkflowStage {
  return typeof value === "string" && COFOUNDER_STAGES.some((stage) => stage === value);
}
export function validPin(value: unknown): value is string {
  return typeof value === "string" && /^[1-9][0-9]{5}$/.test(value);
}
export function validArea(value: unknown): value is AreaType {
  return value === "metro" || value === "rural_aspirational";
}

const CURATED_METRO_PINS: ReadonlySet<string> = new Set([
  "500020", "500081", "500037", "500060", "110001", "400001",
]);

export function mergeCoFounderTurnContext(prev: CoFounderSavedState, res: CoFounderTurnResponse): CoFounderSavedState {
  // A cancelled utterance must not persist a PIN or a new inferred location.
  if (res.intent === "cancel") return prev;
  const office = res.proposal?.office_locator;
  const pin = validPin(res.resolved_pincode) ? res.resolved_pincode
    : validPin(office?.pincode) ? office.pincode : null;
  const curatedOffice = office?.source === "curated_verified" && office.pincode === pin;
  const changedPin = pin !== null && pin !== prev.pincode;
  // "metro" is the required wire default, even when nothing resolved. Only
  // curated routing confirms metro; a state or prefix match alone doesn't.
  const area = curatedOffice && validArea(office.area_type) ? office.area_type
    : res.resolved_area_type === "rural_aspirational" ? "rural_aspirational"
    : res.resolved_area_type === "metro" && pin !== null && CURATED_METRO_PINS.has(pin) ? "metro"
    : prev.areaType;
  const resolvedState = res.resolved_state?.trim().slice(0, 80) || null;
  return {
    ...prev,
    pincode: pin ?? prev.pincode,
    state: resolvedState ?? (changedPin ? null : prev.state),
    areaType: area,
    currentStage: validStage(res.workflow_stage) ? res.workflow_stage : prev.currentStage,
    completedStages: Array.isArray(res.completed_stages) ? [...new Set(res.completed_stages.filter(validStage))] : prev.completedStages,
  };
}

// Existing unscoped state is read only in the existing guest context, never
// silently imported into a signed-in founder's account.
function storageKey(owner?: string | null): string {
  return owner ? COFOUNDER_STORAGE_KEY + ":" + encodeURIComponent(owner) : COFOUNDER_STORAGE_KEY;
}
export function loadCoFounderState(owner?: string | null): CoFounderSavedState {
  if (typeof window === "undefined") return EMPTY_COFOUNDER_STATE;
  try {
    const raw = window.localStorage.getItem(storageKey(owner));
    if (!raw) return EMPTY_COFOUNDER_STATE;
    const parsed = JSON.parse(raw) as Partial<CoFounderSavedState>;
    return {
      pincode: validPin(parsed.pincode) ? parsed.pincode : null,
      state: typeof parsed.state === "string" ? parsed.state.trim().slice(0, 80) || null : null,
      areaType: validArea(parsed.areaType) ? parsed.areaType : null,
      currentStage: validStage(parsed.currentStage) ? parsed.currentStage : "S1_IDEA_SETUP",
      completedStages: Array.isArray(parsed.completedStages) ? [...new Set(parsed.completedStages.filter(validStage))] : [],
      approvedPlan: parsed.approvedPlan ?? null,
      profitChecks: Array.isArray(parsed.profitChecks) ? parsed.profitChecks : [],
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      checkedSchemes: Array.isArray(parsed.checkedSchemes) ? parsed.checkedSchemes : [],
    };
  } catch {
    return EMPTY_COFOUNDER_STATE;
  }
}

export function saveCoFounderState(state: CoFounderSavedState, owner?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(owner), JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

