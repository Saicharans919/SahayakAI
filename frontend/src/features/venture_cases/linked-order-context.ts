import type { components } from "../../api/schema";
import type { VentureCaseResponse } from "../../api/client";
import { linkedMaterialLine, type LinkedMaterialLine } from "../f04_operate/material-line-review";
import { validTestLedgerProjection } from "../order_ledger/test-recovery";

type Choice=components["schemas"]["VentureOrderChoice"];
type Detail=components["schemas"]["VentureLinkedOrderDetail"];
export type LinkedOrderContext=Readonly<{detail:Detail;lines:readonly LinkedMaterialLine[]}>;

/** Admit only the exact current selected case and already linked order.
 * A fresh version/status/date must be reselected; no substitution. */
export function admitLinkedOrderContext(raw:unknown, venture:VentureCaseResponse, choice:Choice):LinkedOrderContext|null {
  if(!raw||typeof raw!=="object")return null;
  const d=raw as Detail,o=d.order;
  if(d.venture_id!==venture.venture_id||d.case_revision!==venture.case_revision||!o||
    o.order_id!==choice.order_id||o.order_version!==choice.order_version||o.order_status!==choice.order_status||
    o.customer_label!==choice.customer_label||o.scheduled_for!==choice.scheduled_for||
    o.linked_case_revision!==choice.linked_case_revision||typeof o.linked_case_revision!=="number"||
    !Array.isArray(d.material_lines)||d.material_lines.length>500)return null;
  if(d.ledger_basis==="legacy_payment_fields_held"||d.ledger_basis==="projection_held"){
    return d.projection===null&&d.material_lines.length===0?{detail:d,lines:[]}:null;
  }
  if(d.ledger_basis!=="event_ledger"||!validTestLedgerProjection(d.projection,choice.order_id))return null;
  if((d.projection.handover_completed||o.order_status!=="confirmed")&&d.material_lines.length>0)return null;
  const lines=d.material_lines.map(line=>line&&linkedMaterialLine(o,line));
  if(lines.some(x=>!x)||new Set(lines.map(x=>x?.index)).size!==lines.length)return null;
  return {detail:d,lines:lines as LinkedMaterialLine[]};
}
export function linkedOrderNext(c:LinkedOrderContext):"reviewLedger"|"reviewCancelled"|"reviewHandover"|"reviewCredit"|"reviewSettled"{
  if(!c.detail.projection)return "reviewLedger";
  if(["cancelled","refunded"].includes(c.detail.order.order_status))return "reviewCancelled";
  if(!c.detail.projection.handover_completed)return "reviewHandover";
  return c.detail.projection.outstanding_credit_paise>0?"reviewCredit":"reviewSettled";
}
