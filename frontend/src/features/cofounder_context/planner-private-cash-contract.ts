/** Closed synthetic cash preview request. The existing scheduler computes the
 * result; this private diagnostic grants no real-money, write or model authority. */
import {admitCashRequest,cashEventLabel,type PlannerCashRequest} from "./planner-dated-cash";
import type {PlannerCaseRef} from "./planner-ui-contract";
export const PRIVATE_CASH_PATH="/v1/finance/scenario-estimate";
export const PRIVATE_CASH_HEADERS=Object.freeze(["X-Sahayak-Cash-Case-Id","X-Sahayak-Cash-Snapshot-Id","X-Sahayak-Cash-Revision","X-Sahayak-Cash-As-Of","X-Sahayak-Cash-Turn-Id","X-Sahayak-Cash-Confirmed"] as const);
export function privateCashHeaders(ref:PlannerCaseRef,turnId:string):Readonly<Record<string,string>>{
 return Object.freeze({[PRIVATE_CASH_HEADERS[0]]:ref.case_id,[PRIVATE_CASH_HEADERS[1]]:ref.snapshot_id,[PRIVATE_CASH_HEADERS[2]]:String(ref.revision),[PRIVATE_CASH_HEADERS[3]]:ref.as_of,[PRIVATE_CASH_HEADERS[4]]:turnId,[PRIVATE_CASH_HEADERS[5]]:"true"});
}
export function admitPrivateCashRequest(raw:unknown,sanitize:(s:string)=>string):raw is PlannerCashRequest{
 if(!admitCashRequest(raw,sanitize,"hi"))return false;
 const d=raw.dated_cash;if(d.opening_cash_paise!==200000||d.events.length!==2)return false;
 const a=d.events[0],b=d.events[1];
 return !!a&&!!b&&a.day_index===1&&a.kind==="outflow"&&a.amount_paise===180000&&a.sequence===0&&a.label===cashEventLabel("hi","outflow",0)&&b.day_index===2&&b.kind==="outflow"&&b.amount_paise===70000&&b.sequence===1&&b.label===cashEventLabel("hi","outflow",1);
}
