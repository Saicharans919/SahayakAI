import type { CanvasLocale } from "../founder_canvas/model";
import { receiptVersion, type JourneyState } from "./model";
import { safeCaseText } from "./case-packet";
import type { VentureCaseCreateRequest, VentureCaseResponse } from "../../api/client";

export type PlanFields = Readonly<{
  label: string;
  authoredText: string;
  workPlace: string;
  sellPlace: string;
  channel: string;
  founderSkill: string;
}>;
export type AuthTestPlanEnvelope = Readonly<{
  id: string;
  locale: CanvasLocale;
  entryMode: VentureCaseCreateRequest["entry_mode"];
  fields: PlanFields;
}>;
const issued = new WeakSet<AuthTestPlanEnvelope>();
const modeMap = { critique:"challenge_idea", discover:"discover_skill", operate:"existing_operator" } as const;
const testText = (value: string): string => {
  const text = value.trim().normalize("NFC");
  return !text ? "" : text.startsWith("Test ") ? text : "Test " + text;
};
function testPlace(place: { state: string; label?: string }): string {
  return place.state === "founderStated" ? testText(place.label ?? "") : "";
}

/** Only the exact, explicitly chosen practice receipt may offer a new TEST plan.
 * Never copy financial figures, quantities, handover, payment, evidence, buyer
 * findings, quote IDs, source/delivery scope, or a practice decision as fact. */
export function issueAuthTestPlanHandoff(state: JourneyState, locale: CanvasLocale): AuthTestPlanEnvelope | null {
  const r = state.receipt, p = state.plan?.packet;
  if (state.stage !== "receipt" || state.audience !== "adultPractice" || state.amountsHidden ||
      !r || !p || !r.chosen || r.kind !== "practiceOnly" || r.version !== receiptVersion ||
      r.planned !== state.plan || r.caseRevision !== state.revision || r.outcomeRevision !== state.outcomeRevision ||
      r.mode !== state.mode || p.caseRevision !== state.revision || p.intent !== state.mode ||
      p.purpose !== "privatePracticeOnly" || p.confirmation !== "founderReviewedHere" || p.evidence !== "noneAdmitted") return null;
  const skill = safeCaseText("skill",state.fields.skill);
  const channel = p.sellingChannel?.state === "founderStated" ?
    testText(p.sellingChannel.channel === "direct" ? "Direct sales" : "Marketplace") : "";
  const fields = Object.freeze({ label:testText(p.offer), authoredText:testText(p.offer),
    workPlace:testPlace(p.places.work), sellPlace:testPlace(p.places.sell), channel,
    founderSkill:skill.ok ? testText(skill.value) : "" });
  const envelope = Object.freeze({ id:crypto.randomUUID(), locale, entryMode:modeMap[p.intent], fields });
  issued.add(envelope);
  return envelope;
}

export function takeAuthTestPlanHandoff(envelope: AuthTestPlanEnvelope): boolean {
  if (!issued.has(envelope)) return false;
  issued.delete(envelope);
  return true;
}

// Match the existing server's narrow TEST text boundary; no truncation, guessed
// facts or generic blobs. Users can visibly edit/remove invalid optional text.
export function validPlanText(value: string): boolean {
  if (!value.startsWith("Test ") || value.trim()!==value || value.normalize("NFC") !== value ||
      Array.from(value.slice(5)).length < 1 || Array.from(value.slice(5)).length > 72 ||
      /\p{Nd}{7,}|https?\.|www\./iu.test(value)) return false;
  let previous: "te"|"hi"|null = null;
  for (const char of value.slice(5)) {
    const n = char.codePointAt(0)!;
    const script = n >= 0x0c00 && n <= 0x0c7f ? "te" : n >= 0x0900 && n <= 0x097f ? "hi" : null;
    if (/\p{M}/u.test(char)) {
      if (!script || previous !== script) return false;
    } else if (/[\p{L}\p{N}_ .-]/u.test(char)) {
      previous = /\p{L}/u.test(char) ? script : null;
    } else return false;
  }
  return true;
}

export function planBody(entryMode:AuthTestPlanEnvelope["entryMode"], fields:PlanFields): VentureCaseCreateRequest|null {
  const {label,authoredText,workPlace,sellPlace,channel,founderSkill}=fields;
  if (!validPlanText(label) || !validPlanText(authoredText) ||
      [workPlace,sellPlace,channel,founderSkill].some(v=>v!==""&&!validPlanText(v))) return null;
  return Object.freeze({label,entry_mode:entryMode,business_category:"custom",authored_text:authoredText,
    work_place:workPlace||null,sell_place:sellPlace||null,channel:channel||null,
    confirmed_facts:Object.freeze(founderSkill?{founder_skill:founderSkill}:{})});
}

export function exactPlanReadback(body:VentureCaseCreateRequest, record:VentureCaseResponse):boolean {
  if (!record || typeof record.venture_id!=="string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u.test(record.venture_id) ||
      record.status!=="active" || record.case_revision!==1 ||
      record.label!==body.label || record.entry_mode!==body.entry_mode || record.business_category!==body.business_category ||
      (record.authored_text??null)!==(body.authored_text??null) || (record.work_place??null)!==(body.work_place??null) ||
      (record.sell_place??null)!==(body.sell_place??null) || (record.channel??null)!==(body.channel??null) ||
      (record.withdrawn_dependencies?.length??0)!==0) return false;
  const actual = record.confirmed_facts??{}, expected = body.confirmed_facts??{};
  return Object.keys(actual).length===Object.keys(expected).length &&
    Object.keys(expected).every(k=>Object.hasOwn(actual,k)&&actual[k]===expected[k]);
}

export function locatePlanReadback(body:VentureCaseCreateRequest, records:readonly VentureCaseResponse[]):
  {state:"absent"}|{state:"exact";id:string}|{state:"conflict"} {
  const matching = records.filter(r=>r.label===body.label);
  return !matching.length?{state:"absent"}:matching.length===1&&exactPlanReadback(body,matching[0])?
    {state:"exact",id:matching[0].venture_id}:{state:"conflict"};
}
