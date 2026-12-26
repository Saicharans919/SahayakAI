import { authoredText } from "./model.ts";

export const founderDecisionContract = "founder-decision-v1" as const;

export const decisionLimits = { idea: 160, buyer: 80, sell: 80, operate: 80, delivery: 80, procure: 80, channel: 60,
  skill: 100, substitute: 100 } as const;
type TextField = keyof typeof decisionLimits;
export type DecisionMode = "critique" | "discover";
export type Capacity = "unknown" | "notReady" | "ready";
export type DecisionInput = Readonly<Partial<Record<TextField, string>> & { mode: DecisionMode; capacity: Capacity; jurisdictions?: DecisionJurisdictions }>;
const textFields = Object.keys(decisionLimits) as TextField[];
const contactLabel = /(?:^|[;|,]\s*)(?:customer(?: name)?|phone|email|address|id|aadhaar|pan|కస్టమర్ పేరు|చిరునామా|फोन|पता|ग्राहक का नाम)\s*[:=]/iu;

// ASCII letters delimit the PAN-shaped token; native letters do not hide it.
const taxIdShape = /(?<![A-Z\p{Nd}])[A-Z]{5}[\p{Nd}]{4}[A-Z](?![A-Z\p{Nd}])/iu;

export function decisionText(field: TextField, value: string) {
  if (typeof value !== "string") return { ok: false } as const;
  const privateProbe = value.normalize("NFKC");
  if (contactLabel.test(privateProbe) || taxIdShape.test(privateProbe)) return { ok: false } as const;
  const check = authoredText(value, decisionLimits[field]);
  return check.ok ? check : { ok: false } as const;
}

const factRoles = {
  localCosts: "procure",
  localSubstitute: "sell",
  serviceArea: "delivery",
  merchantOnboarding: "channel",
  applicableRule: "operate",
} as const;
type Fact = keyof typeof factRoles;
export type EvidenceFact = Fact;
export type ScopeRole = (typeof factRoles)[Fact];
export type DecisionJurisdictions = Readonly<Partial<Record<ScopeRole, string>>>;
export type Scope = Readonly<{ role: ScopeRole; place: string; jurisdiction: string; channel: string; subject: string }>;
export type ReviewedDecisionFact = Readonly<{
  fact: Fact; scope: Scope; sourceRef: string; sourceVersion: string; ruleVersion?: string;
  supersedes?: readonly Readonly<{ sourceRef: string; sourceVersion: string }>[];
  observationDay: string; checkedDay: string; validThrough: string;
  status: "reviewed" | "withdrawn";
  // Comparison uses a catalog-owned code; this flow never renders an amount or legal assertion.
  observationCode: string;
  finding: "supports" | "blocks";
}>;
type FactStatus = "missing" | "matched" | "blocked" | "stale" | "wrongScope" | "conflict";
type FactResult = Readonly<{ status: FactStatus; sourceRef?: string; sourceVersion?: string; ruleVersion?: string; observed?: string }>;
export type DecisionEvidenceSnapshot = Readonly<{ asOf: string; records: readonly ReviewedDecisionFact[] }>;
type Observations = Readonly<Record<TextField, string> & { capacity: Capacity; jurisdictions: DecisionJurisdictions }>;

const options = ["oneTask", "showOnePart", "sketchOneOffer"] as const;
export type OptionKey = typeof options[number];
const nextSteps = ["observeNeed", "askForTools", "compareSubstitute", "checkPlace", "checkLocalQuote", "checkChannel", "smallDryRun", "smallerOrPause"] as const;
export type NextStep = typeof nextSteps[number];
export type Stance = "verifiedBlocker" | "evidenceConflict" | "statedCapacity" | "needsCheck" | "boundedTrial";
export type DecisionReview =
  | Readonly<{ status: "needsInput"; field: TextField | "choice"; reason: "missing" | "invalid" }>
  | Readonly<{ status: "ready"; mode: "critique"; observations: Observations; next: NextStep; stance: Stance; blocker?: Fact; facts: Readonly<Record<Fact, FactResult>> }>
  | Readonly<{ status: "ready"; mode: "discover"; observations: Observations; next: NextStep;
      options: readonly [OptionKey, OptionKey]; proposal: "checkedHypothesis" | "offlineFallback" }>;

function civilDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value) || value.startsWith("0000-")) return false;
  const [year, month, day] = value.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= lengths[month - 1]!;
}
const ref = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z][A-Za-z0-9_-]{0,63}$/u.test(value);

function sameScope(a: Scope, b: Scope) {
  return a.role === b.role && a.place === b.place && a.jurisdiction === b.jurisdiction &&
    a.channel === b.channel && a.subject === b.subject;
}

function resolveFact(fact: Fact, obs: Observations, snapshot?: DecisionEvidenceSnapshot): FactResult {
  const role = factRoles[fact];
  // A platform is not itself a place: onboarding must name its selling area separately.
  const place = role === "channel" ? obs.sell : obs[role];
  const jurisdiction = obs.jurisdictions[role];
  if (!snapshot || !civilDay(snapshot.asOf) || !place || !jurisdiction || !obs.channel || !obs.idea) return { status: "missing" };
  const scope: Scope = { role, place, jurisdiction, channel: obs.channel, subject: obs.idea };
  const forFact = snapshot.records.filter(entry => entry?.fact === fact);
  if (!forFact.length) return { status: "missing" };
  const scoped = forFact.filter(entry => entry.scope && sameScope(entry.scope, scope));
  if (!scoped.length) return { status: "wrongScope" };
  const identified = scoped.filter(entry => (entry.status === "reviewed" || entry.status === "withdrawn") &&
    ref(entry.sourceRef) && ref(entry.sourceVersion) && (fact !== "applicableRule" || ref(entry.ruleVersion)) &&
    civilDay(entry.observationDay) && civilDay(entry.checkedDay) && civilDay(entry.validThrough) &&
    entry.observationDay <= entry.checkedDay && entry.checkedDay <= snapshot.asOf && entry.checkedDay <= entry.validThrough);
  // Historic revisions don't come back if a known current replacement expires or is withdrawn.
  const valid = identified.filter(entry => entry.status === "reviewed" && (entry.finding === "supports" || entry.finding === "blocks") &&
    ref(entry.observationCode) && snapshot.asOf <= entry.validThrough &&
    !identified.some(other =>
      (other.status === "withdrawn" && other.sourceRef === entry.sourceRef && other.sourceVersion === entry.sourceVersion) ||
      other.supersedes?.some(prior => prior.sourceRef === entry.sourceRef && prior.sourceVersion === entry.sourceVersion)));
  if (!valid.length) return { status: "stale" };
  if (new Set(valid.map(entry => entry.finding + ":" + entry.observationCode)).size !== 1) return { status: "conflict" };
  const latest = [...valid].sort((a, b) => (a.observationDay < b.observationDay ? 1 : a.observationDay > b.observationDay ? -1 :
    a.sourceRef < b.sourceRef ? -1 : a.sourceRef > b.sourceRef ? 1 : 0))[0]!;
  return { status: latest.finding === "blocks" ? "blocked" : "matched", sourceRef: latest.sourceRef, sourceVersion: latest.sourceVersion, ruleVersion: latest.ruleVersion, observed: latest.observationDay };
}

// Current app passes neither argument. A later server-owned evidence adapter may
// supply a reviewed catalog snapshot (never user- or model-supplied). Proposed
// model output is only an ordered pair of option IDs, never prose or facts.
export type HypothesisRequest = Pick<Observations, "skill" | "buyer" | "capacity">;
export type HypothesisProposal = readonly [OptionKey, OptionKey];
export function validHypotheses(request: HypothesisRequest, output: unknown): HypothesisProposal | null {
  const allowed: readonly OptionKey[] = request.capacity === "ready" ? options : ["showOnePart", "sketchOneOffer"];
  if (!Array.isArray(output) || output.length !== 2 || Object.keys(output).length !== 2) return null;
  const [a, b] = output;
  const accepts = (value: unknown): value is OptionKey =>
    typeof value === "string" && allowed.some(option => option === value);
  return accepts(a) && accepts(b) && a !== b ? [a, b] : null;
}

export function reviewFounderDecision(input: DecisionInput, proposal?: unknown, snapshot?: DecisionEvidenceSnapshot): DecisionReview {
  if (!input || (input.mode !== "critique" && input.mode !== "discover") ||
    !["unknown", "notReady", "ready"].includes(input.capacity)) return { status: "needsInput", field: "choice", reason: "invalid" };
  const values = {} as Record<TextField, string>;
  for (const field of textFields) {
    const accepted = decisionText(field, input[field] ?? "");
    if (!accepted.ok) return { status: "needsInput", field, reason: "invalid" };
    values[field] = accepted.value;
  }
  const jurisdictions: Partial<Record<ScopeRole, string>> = {};
  for (const role of Object.values(factRoles)) {
    const value = input.jurisdictions?.[role];
    if (typeof value !== "string") continue;
    const accepted = decisionText("sell", value);
    if (accepted.ok && accepted.value) jurisdictions[role] = accepted.value;
  }
  const obs = { ...values, capacity: input.capacity, jurisdictions };
  const required = input.mode === "critique" ? "idea" : "skill";
  if (!obs[required]) return { status: "needsInput", field: required, reason: "missing" };

  if (input.mode === "discover") {
    const exactPair = validHypotheses(obs, proposal);
    const fallback: [OptionKey, OptionKey] = obs.capacity === "ready"
      ? obs.buyer ? ["oneTask", "showOnePart"] : ["sketchOneOffer", "showOnePart"]
      : ["showOnePart", "sketchOneOffer"];
    return { status: "ready", mode: "discover", observations: obs,
      next: !obs.buyer ? "observeNeed" : obs.capacity !== "ready" ? "askForTools" : "smallDryRun",
      options: exactPair ?? fallback, proposal: exactPair ? "checkedHypothesis" : "offlineFallback" };
  }
  const facts = {
    localCosts: resolveFact("localCosts", obs, snapshot),
    localSubstitute: resolveFact("localSubstitute", obs, snapshot),
    serviceArea: resolveFact("serviceArea", obs, snapshot),
    merchantOnboarding: resolveFact("merchantOnboarding", obs, snapshot),
    applicableRule: resolveFact("applicableRule", obs, snapshot),
  };
  const hardChecks = ["applicableRule", "serviceArea", "merchantOnboarding", "localCosts"] as const;
  const blocker = hardChecks.find(fact => facts[fact].status === "blocked");
  const conflict = hardChecks.find(fact => facts[fact].status === "conflict");
  const novelCompetition = !!obs.substitute || facts.localSubstitute.status === "matched";
  const next: NextStep = blocker || conflict || obs.capacity === "notReady" ? "smallerOrPause"
    : !obs.buyer ? "observeNeed"
    : !obs.sell || !obs.operate || (obs.sell !== obs.operate && !obs.delivery) ? "checkPlace"
    : novelCompetition ? "compareSubstitute"
    : obs.channel && (facts.serviceArea.status !== "matched" || facts.merchantOnboarding.status !== "matched") ? "checkChannel"
    : facts.localCosts.status !== "matched" ? "checkLocalQuote"
    : obs.capacity !== "ready" ? "askForTools" : "smallDryRun";
  const stance: Stance = blocker ? "verifiedBlocker" : conflict ? "evidenceConflict" : obs.capacity === "notReady" ? "statedCapacity"
    : next === "smallDryRun" ? "boundedTrial" : "needsCheck";
  return { status: "ready", mode: "critique", observations: obs, next, stance, blocker: blocker ?? conflict, facts };
}