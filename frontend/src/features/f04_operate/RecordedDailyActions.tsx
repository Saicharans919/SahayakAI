import pack from "./recorded-action-contract.v1.json";
import {recordedActionHasBasis} from "../../api/client";
import type {DailyActionItem} from "../../api/client";
import {recordedCivilDay} from "./recorded-operation-date";
import {recordedActionCopy as c} from "./recorded-action-copy";
type Lang="en"|"te"|"hi";
const triggerKeys=pack.triggers as Readonly<Record<string,readonly string[]>>;
const readings=pack.text as Readonly<Record<string,Readonly<Record<Lang,string>>>>;
function titleFor(r:DailyActionItem,l:Lang){
 if(!recordedActionHasBasis(r)||r.status==="replaced"||!r.trigger_event||!Object.hasOwn(triggerKeys,r.trigger_event))return null;
 const code=triggerKeys[r.trigger_event]?.[r.rank-1], expected=code&&readings[code]?.[l];
 const got=r["title_"+l as "title_te"|"title_hi"|"title_en"];
 // A marked response supplies provenance, not authorization to display arbitrary prose.
 // Only registered neutral wording for this exact trigger/rank/language can be rendered.
 return typeof expected==="string"&&got===expected?expected:null;
}
export function RecordedDailyActions({rows,day,language}:{rows:readonly DailyActionItem[];day:string;language:Lang}){
 const ix=language==="en"?0:language==="te"?1:2,t=(k:keyof typeof c)=>c[k][ix];
 const seen=new Map<string,number>(),ranks=new Map<string,number>();
 for(const r of rows){if(r&&typeof r.id==="string"){seen.set(r.id,(seen.get(r.id)??0)+1);const k=r.action_date+":"+r.rank;ranks.set(k,(ranks.get(k)??0)+1);}}
 const valid=rows.filter(r=>r&&typeof r.id==="string"&&/^[\w-]{1,80}$/u.test(r.id)&&seen.get(r.id)===1&&r.action_date===day&&!!recordedCivilDay(r.action_date)
  &&Number.isInteger(r.rank)&&r.rank>=1&&r.rank<=3&&ranks.get(r.action_date+":"+r.rank)===1&&["pending","done","replaced"].includes(r.status));
 return <><p data-testid="recorded-action-request-day">{t("requested")}: <time dateTime={day}>{day}</time></p><p data-testid="recorded-action-basis" className="text-sm text-inkMuted">{t("basis")}</p>
 {valid.length<rows.length&&<p role="status" data-testid="recorded-action-hold">{t("bad")}</p>}
 <ul className="space-y-2.5 text-sm">{valid.map(r=>{const title=titleFor(r,language);return <li key={r.id} data-testid="recorded-action" data-source={title?"verified_trigger_and_rank":"verify_original"} data-status={r.status} className="rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-3 font-semibold text-ink">
 <p className="text-sm text-inkMuted">{t("recorded")}: <time dateTime={r.action_date}>{r.action_date}</time> · {t("rank")}: {r.rank} · {t(r.status)}</p>
 <p data-testid="recorded-action-text">{title??t("verify")}</p></li>})}</ul></>;
}
