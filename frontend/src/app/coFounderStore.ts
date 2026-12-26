import type { AreaType, CoFounderSchemeMatch, CoFounderTurnResponse, CoFounderWorkflowStage, DomainPackConfig } from "../api/client";

import { identifierFreeText, safeOfflineText } from "../offline/privacy";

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

// These milestones describe specific, explicitly approved actions for this venture,
// not whole stages inferred from a conversation or a practice exercise.
export type MilestoneSource = "device" | "remote";
type MilestoneEvidence = Partial<Record<"S1_IDEA_SETUP" | "S2_PRICING_FEES" | "S3_GET_CUSTOMERS", MilestoneSource>>;
export interface CoFounderSavedState {
  milestoneEvidence?: MilestoneEvidence;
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
    : changedPin ? null : prev.areaType;
  const resolvedState = identifierFreeText(res.resolved_state, 80).trim() || null;
  return {
    ...prev,
    pincode: pin ?? prev.pincode,
    state: resolvedState ?? (changedPin ? null : prev.state),
    areaType: area,
    currentStage: validStage(res.workflow_stage) ? res.workflow_stage : prev.currentStage,
    // /turn (including the non-stream fallback) can return inferred stages.
    // Only an approval receipt writes completion; a later preview never resets it.
    completedStages: prev.completedStages,
  };
}

function evidenceFrom(value: MilestoneEvidence | undefined): MilestoneEvidence {
  const out: MilestoneEvidence = {};
  for (const key of ["S1_IDEA_SETUP", "S2_PRICING_FEES", "S3_GET_CUSTOMERS"] as const) {
    const source = value?.[key];
    if (source === "remote" || source === "device") out[key] = source;
  }
  return out;
}
function withEvidence(state: CoFounderSavedState, evidence: MilestoneEvidence): CoFounderSavedState {
  return { ...state, milestoneEvidence: evidence, completedStages: COFOUNDER_STAGES.filter(s => Object.hasOwn(evidence, s)) };
}
export function approveVenture(state: CoFounderSavedState, plan: ApprovedBusinessPlan, source: MilestoneSource, practice: boolean): CoFounderSavedState {
  const sameVenture = state.approvedPlan?.offeringName === plan.offeringName && state.approvedPlan.businessCategory === plan.businessCategory;
  const evidence = sameVenture ? evidenceFrom(state.milestoneEvidence) : {};
  if (!practice) evidence.S1_IDEA_SETUP = evidence.S1_IDEA_SETUP === "remote" ? "remote" : source;
  return withEvidence({ ...state, approvedPlan: plan, checkedSchemes: plan.schemes.length ? plan.schemes : sameVenture ? state.checkedSchemes : [] }, evidence);
}
export function approvePricing(state: CoFounderSavedState, check: ApprovedProfitCheck, source: MilestoneSource, ventureAtApproval: string | null, practice: boolean): CoFounderSavedState {
  const evidence = evidenceFrom(state.milestoneEvidence);
  if (!practice && (state.approvedPlan?.approvedAt ?? null) === ventureAtApproval && evidence.S2_PRICING_FEES !== "remote") evidence.S2_PRICING_FEES = source;
  return withEvidence({...state, profitChecks: [check, ...state.profitChecks.filter(p => p.id !== check.id)].slice(0, 12)}, evidence);
}
export function approveLedgerRow(state: CoFounderSavedState, entry: ApprovedLedgerEntry, ventureAtApproval: string | null, practice: boolean): CoFounderSavedState {
  const evidence = evidenceFrom(state.milestoneEvidence);
  const next = { ...state, entries: [entry, ...state.entries.filter(e => e.id !== entry.id)].slice(0, 25) };
  // Never attribute a late receipt to a newly selected venture.
  if (!practice && (state.approvedPlan?.approvedAt ?? null) === ventureAtApproval && (entry.actionType === "sale" || entry.actionType === "udhaar_sale")) {
    if (evidence.S3_GET_CUSTOMERS !== "remote") evidence.S3_GET_CUSTOMERS = entry.persistedRemotely ? "remote" : "device";
  }
  return withEvidence(next, evidence);
}

// Existing unscoped state is read only in the existing guest context, never
// silently imported into a signed-in founder's account.
function storageKey(owner?: string | null): string {
  return owner ? COFOUNDER_STORAGE_KEY + ":" + encodeURIComponent(owner) : COFOUNDER_STORAGE_KEY;
}
function finite(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function cleanSchemes(items: CoFounderSchemeMatch[] | undefined): CoFounderSchemeMatch[] {
  return (Array.isArray(items) ? items : []).slice(0, 30).filter(row => row && typeof row === "object")
    .map(row => ({
      rule_code: identifierFreeText(row.rule_code, 70), scheme_name: identifierFreeText(row.scheme_name, 120),
      outcome: row.outcome, source_url: safeReference(row.source_url),
      summary: identifierFreeText(row.summary, 500), next_step: identifierFreeText(row.next_step, 300),
      matched_tier: identifierFreeText(row.matched_tier, 80) || null,
    }));
}

function safeReference(value: unknown): string {
  try {
    const raw = identifierFreeText(value);
    if (!raw) return "";
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password) return "";
    return url.origin + url.pathname;
  } catch { return ""; }
}

/** Durable portfolio state is not a conversation log or a store for arbitrary API payloads. */
function cleanState(parsed: Partial<CoFounderSavedState>): CoFounderSavedState {
  const plan = parsed.approvedPlan;
  return {
    pincode: validPin(parsed.pincode) ? parsed.pincode : null,
    state: identifierFreeText(parsed.state, 80).trim() || null,
    areaType: validArea(parsed.areaType) ? parsed.areaType : null,
    currentStage: validStage(parsed.currentStage) ? parsed.currentStage : "S1_IDEA_SETUP",
    // Older snapshots kept preview-derived stages without evidence. Do not migrate those ticks.
    ...(parsed.milestoneEvidence ? {milestoneEvidence: evidenceFrom(parsed.milestoneEvidence)} : {}),
    completedStages: COFOUNDER_STAGES.filter(stage => Object.hasOwn(evidenceFrom(parsed.milestoneEvidence), stage)),
    approvedPlan: plan && {
      businessCategory: plan.businessCategory,
      offeringName: safeOfflineText(plan.offeringName, 120), unitLabel: safeOfflineText(plan.unitLabel, 60),
      startupCostInr: finite(plan.startupCostInr), totalSavingsInr: finite(plan.totalSavingsInr),
      householdReserveInr: finite(plan.householdReserveInr), businessLimitInr: finite(plan.businessLimitInr),
      expectedDailyProfitMinInr: finite(plan.expectedDailyProfitMinInr),
      expectedDailyProfitMaxInr: finite(plan.expectedDailyProfitMaxInr),
      firstThreeSteps: Array.isArray(plan.firstThreeSteps) ? plan.firstThreeSteps.slice(0, 3).map(value => identifierFreeText(value, 400)) : [],
      schemes: cleanSchemes(plan.schemes), approvedAt: plan.approvedAt,
    } || null,
    profitChecks: (Array.isArray(parsed.profitChecks) ? parsed.profitChecks : []).slice(0, 100)
      .filter(row => row && typeof row === "object")
      .map(row => ({
        id: row.id, businessTitle: safeOfflineText(row.businessTitle, 120),
        scenarioName: safeOfflineText(row.scenarioName, 120), sellingPriceInr: finite(row.sellingPriceInr),
        unitCostInr: finite(row.unitCostInr), unitsPerDay: finite(row.unitsPerDay), actualProfitInr: finite(row.actualProfitInr),
        cashOnHandInr: row.cashOnHandInr, hourlyEarningsInr: row.hourlyEarningsInr,
        shockedPlus20ProfitInr: row.shockedPlus20ProfitInr, approvedAt: row.approvedAt,
      })),
    entries: (Array.isArray(parsed.entries) ? parsed.entries : []).slice(0, 200)
      .filter(row => row && typeof row === "object")
      .map(row => ({
        id: row.id, actionType: row.actionType, localizedActionLabel: safeOfflineText(row.localizedActionLabel, 70),
        amountInr: finite(row.amountInr), item: safeOfflineText(row.item, 100),
        note: "", persistedRemotely: row.persistedRemotely === true, approvedAt: row.approvedAt,
      })),
    checkedSchemes: cleanSchemes(parsed.checkedSchemes),
  };
}

function durableState(parsed: Partial<CoFounderSavedState>, owner?: string | null): CoFounderSavedState {
  const clean = cleanState(parsed);
  // Practice can remember its scoped area preference, never sample finances,
  // approvals or progress. The current exercise lives in React state only.
  return owner?.startsWith("@practice:")
    ? {...EMPTY_COFOUNDER_STATE, pincode:clean.pincode, state:clean.state, areaType:clean.areaType}
    : clean;
}
export function loadCoFounderState(owner?: string | null): CoFounderSavedState {
  if (typeof window === "undefined") return EMPTY_COFOUNDER_STATE;
  try {
    const raw = window.localStorage.getItem(storageKey(owner));
    if (!raw) return EMPTY_COFOUNDER_STATE;
    const parsed = JSON.parse(raw) as Partial<CoFounderSavedState>;
    return durableState(parsed, owner);
  } catch {
    return EMPTY_COFOUNDER_STATE;
  }
}

export function saveCoFounderState(state: CoFounderSavedState, owner?: string | null): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey(owner), JSON.stringify(durableState(state, owner)));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}

