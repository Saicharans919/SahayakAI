import { numberLimits } from "../../i18n/localNumbers";

export type ReceiptRelation = "already_reflected" | "new_excluded" | "total_received_to_date" | "unknown";
type KnownRelation = Exclude<ReceiptRelation,"unknown">;
export type ReceiptBasis = Readonly<{ kind: "current_recorded_debt" }>;
export type ReceiptRowBasis = Readonly<{ id: string; original: number | null; settled: number | null; due: number | null }>;
export type ReceiptHold = "unknown_basis" | "check_record" | "enter_amount" | "below_recorded" | "above_bound";
export type ReceiptProjection =
  | Readonly<{ kind:"hold"; reason:ReceiptHold }>
  | Readonly<{ kind:"conditional"; relation:KnownRelation; statedPaise:number; additionalPaise:number; remainingPaise:number }>;

type Source = {row:ReceiptRowBasis; id:string; original:number; settled:number; due:number; current:()=>boolean; retired:boolean};
const issued = new WeakMap<ReceiptBasis,Source>();
const paise = (n:unknown):n is number => typeof n==="number" && Number.isSafeInteger(n) && n>=0 && n<=numberLimits.maxPaise;
const hold = (reason:ReceiptHold):ReceiptProjection => ({kind:"hold",reason});
const alive = (current:()=>boolean) => { try {return current()===true;} catch {return false;} };

/** Server supplied original/settled/due on one selected row from this read. No
 * date-of-last-settlement, receipt IDs, customer name, account ID or cash account
 * is carried. current must bind the exact owner, read, view and selected row. */
export function issueReceiptBasis(row:ReceiptRowBasis, current:()=>boolean):ReceiptBasis|null {
  if (!row || typeof current!=="function" || !alive(current) || typeof row.id!=="string"
      || !/^[a-zA-Z0-9_-]{1,80}$/u.test(row.id) || !paise(row.original) || !paise(row.settled)
      || !paise(row.due) || row.original-row.settled!==row.due) return null;
  const basis=Object.freeze({kind:"current_recorded_debt" as const});
  issued.set(basis,{row,id:row.id,original:row.original,settled:row.settled,due:row.due,current,retired:false});
  return basis;
}

/** A founder's statement is evidence to compare, not a payment or a ledger entry.
 * "Total" means all receipts to date for this one recorded sale, not today's
 * combined receipts, and not a second subtraction of the already recorded total. */
export function projectReceipt(basis:ReceiptBasis|null, answer:Readonly<{
  basis:ReceiptBasis|null;relation:ReceiptRelation;amountPaise:number|null
}>):ReceiptProjection {
  if (!basis || answer?.basis!==basis) return hold("check_record");
  const source=issued.get(basis);
  if (!source || source.retired) return hold("check_record");
  const {row,id,original,settled,due,current}=source;
  if (!alive(current) || row.id!==id || row.original!==original || row.settled!==settled || row.due!==due){
    source.retired=true; return hold("check_record");
  }
  const {relation,amountPaise:p}=answer;
  if (relation!=="already_reflected" && relation!=="new_excluded" && relation!=="total_received_to_date")
    return hold("unknown_basis");
  if (!paise(p)) return hold("enter_amount");
  let additional=0;
  if (relation==="already_reflected") {
    if(p>settled) return hold("above_bound");
  } else if (relation==="total_received_to_date") {
    if(p<settled) return hold("below_recorded");
    if(p>original) return hold("above_bound");
    additional=p-settled;
  } else {
    if(p>due) return hold("above_bound");
    additional=p;
  }
  return {kind:"conditional",relation,statedPaise:p,additionalPaise:additional,remainingPaise:due-additional};
}
