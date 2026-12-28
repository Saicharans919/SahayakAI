import {issueReceiptBasis,projectReceipt,type ReceiptBasis,type ReceiptRelation} from "./receiptReconciliation";
import {receiptBasisCopy as basisCopy} from "./receipt-basis-copy";
import {recordedSchedule} from "./recorded-operation-date";
import {useEffect,useLayoutEffect,useMemo,useRef,useState} from "react";
import {ApiError,apiClient} from "../../api/client";
import type {Language} from "../../i18n";
import {pickLocalized} from "../../i18n/localize";
import {exactNumber,formatPaise} from "../../i18n/localNumbers";
type DecisionWords=Record<"source"|"settled"|"bad"|"no_receipt"|"partial"|"full"|"above"|"unknownResult"|"select"|"plan",string>;
export type ReceiptDecisionMode={current:()=>boolean;words:DecisionWords};
const serverBalanceHold=(e:unknown)=>e instanceof ApiError&&e.status===409&&e.code==="UDHAAR_BALANCE_REVIEW_REQUIRED";
export const debtCopy = {
  unconfirmed:{ en: "We can’t confirm whether that entry was saved. Check the latest credit and payment records. This screen won’t submit it again.", te: "ఈ లెక్క సేవ్ అయిందో తెలియలేదు. బాకీ, చెల్లింపు లెక్కలు మళ్లీ చూడండి. ఇక్కడ మళ్లీ నమోదు చేయం.", hi: "पक्का नहीं हुआ कि एंट्री सेव हुई। उधार और भुगतान की एंट्री देखें। यह स्क्रीन दोबारा नहीं भेजेगी।" },
  checkBalance:{ en: "Check the credit and payment records. The balance is unknown until they match.", te: "బాకీ, చెల్లింపు లెక్కలు సరిపోవాలి. అప్పటివరకు ఎంత రావాలో తెలియదు.", hi: "उधार और भुगतान की एंट्री मिलनी चाहिए। तब तक बाकी रकम पता नहीं।" },
  loading: { en: "Loading recorded balances.", te: "బాకీ లెక్కలు చూస్తున్నాం.", hi: "बाकी पैसे का हिसाब देख रहे हैं।" },
  unavailable: { en: "Recorded balances are unavailable. The amount due is unknown.", te: "బాకీ లెక్క చూడలేకపోయాం. ఎంత రావాలో తెలియదు.", hi: "दर्ज हिसाब नहीं देख पाए। कितने बाकी हैं, पता नहीं।" },
  empty: { en: "No records with an amount due were returned.", te: "డబ్బు రావాల్సిన లెక్క ఏదీ కనిపించలేదు.", hi: "बाकी पैसे वाला कोई रिकॉर्ड नहीं मिला।" },
  skipped: { en: "Some records had no clear balance or record identity. They cannot be used here.", te: "కొన్ని లెక్కల్లో మొత్తం లేదా ఎంట్రీ నంబర్ స్పష్టంగా లేదు. వాటిని వాడలేం.", hi: "कुछ रिकॉर्ड में रकम या रेफ़रेंस साफ़ नहीं है। उनका इस्तेमाल नहीं कर सकते।" },
  masked: { en: "Debt and receipt details are hidden.", te: "బాకీ, చెల్లింపు లెక్కలు కనిపించకుండా ఉన్నాయి.", hi: "उधार और भुगतान का हिसाब छिपा है।" },
  practice: { en: "Practice only. There is no business debt record for this visitor.", te: "ఇది సాధన మాత్రమే. నిజమైన బాకీ లెక్క కాదు.", hi: "यह अभ्यास है, कारोबार का असली उधार नहीं।" },
  refresh: { en: "Refresh recorded balances", te: "రావాల్సిన డబ్బు మళ్లీ చూడండి", hi: "बाकी पैसे फिर देखें" },
  choose: { en: "Choose one recorded debt", te: "ఏ బాకీ లెక్క?", hi: "कौन सी उधार एंट्री?" },
  chooseBlank: { en: "Choose a record", te: "ఒక లెక్క ఎంచుకోండి", hi: "एक एंट्री चुनें" },
  record: { en: "Record", te: "లెక్క", hi: "एंट्री" },
  recorded: { en: "Last recorded due", te: "చివరి లెక్కలో రావాల్సిన డబ్బు", hi: "पिछली एंट्री में बाकी पैसे" },
  mode: { en: "What actually came in for this debt?", te: "ఈ బాకీ నుంచి నిజంగా ఎంత డబ్బు వచ్చింది?", hi: "इस उधार के सच में कितने पैसे मिले?" },
  unanswered: { en: "Choose an answer", te: "జవాబు ఎంచుకోండి", hi: "जवाब चुनें" },
  unknown: { en: "I don't know yet", te: "ఇంకా తెలియదు", hi: "अभी पता नहीं" },
  none: { en: "I received nothing for it", te: "ఏ డబ్బూ రాలేదు", hi: "कुछ नहीं मिला" },
  received: { en: "I received a specific amount", te: "కొంత డబ్బు వచ్చింది", hi: "कुछ पैसे मिले" },
  amount: { en: "Amount you received (₹)", te: "నిజంగా వచ్చిన డబ్బు (₹)", hi: "सच में मिले पैसे (₹)" },
  review: { en: "Review privately", te: "ఈ లెక్క మీకోసం చూసుకోండి", hi: "यह हिसाब अपने लिए देखें" },
  missing: { en: "Choose what came in or enter the amount you received.", te: "డబ్బు వచ్చిందా లేదా చెప్పండి. వస్తే ఎంత వచ్చిందో రాయండి.", hi: "बताएँ पैसे मिले या नहीं। मिले तो कितने, लिखें।" },
  unknownResult: { en: "What came in is unknown. Check whether you received money for this record before calculating what remains.", te: "ఎంత వచ్చిందో తెలియదు. ఎంత రావాలో చూసే ముందు చెల్లింపు లెక్క తెలుసుకోండి.", hi: "कितने मिले, पता नहीं। बचे पैसे निकालने से पहले भुगतान जाँचें।" },
  invalid: { en: "Enter an exact amount greater than zero. If nothing came in, choose that instead.", te: "వచ్చిన మొత్తాన్ని సున్నా కంటే ఎక్కువగా రాయండి. ఏమీ రాకపోతే ఆ జవాబు ఎంచుకోండి.", hi: "मिली हुई रकम शून्य से ज़्यादा लिखें। कुछ नहीं मिला तो वह विकल्प चुनें।" },
  above: { en: "That amount is more than this recorded balance. Check which debt it belongs to. No remainder was calculated.", te: "ఈ మొత్తం పాత బాకీ కన్నా ఎక్కువ. ఏ బాకీకి వచ్చిందో చూడండి. మిగిలిన మొత్తం లెక్కించలేదు.", hi: "रकम पुराने बकाये से ज़्यादा है। देखें किस उधार की है। बाकी की रकम नहीं निकाली।" },
  used: { en: "Receipt amount you stated", te: "మీరు రాసిన చెల్లింపు మొత్తం", hi: "आपने लिखी भुगतान रकम" },
  remaining: { en: "Would remain if this amount applies to this record", te: "ఈ లెక్కకే ఈ డబ్బు వచ్చి ఉంటే ఇంకా రావాల్సింది", hi: "अगर यह भुगतान इसी एंट्री का है तो बाकी रकम" },
  caution: { en: "Only enter money already received for this debt that isn't reflected in the recorded balance. Don't include a promise to pay.", te: "ఈ బాకీకి నిజంగా వచ్చిన, పాత లెక్కలో ఇంకా కలపని డబ్బే రాయండి. ఇస్తామన్న మాట రాయొద్దు.", hi: "इस उधार का सच में मिला और पुराने हिसाब में अभी न जोड़ा गया पैसा ही लिखें। देने का वादा नहीं।" },
  privateOnly: { en: "Private check only. No payment, balance change or record was made.", te: "మీరు లెక్క చూసుకోవడం మాత్రమే. డబ్బు పంపలేదు, బాకీ మారలేదు, ఏదీ సేవ్ చేయలేదు.", hi: "सिर्फ़ आपका हिसाब है। पैसे नहीं भेजे, बकाया नहीं बदला, कुछ दर्ज नहीं किया।" },
} as const;

type DebtRow = {
  original: number | null;
  settled: number | null;
  compatible: boolean;
  id: string;
  label: string;
  asOf: string | null;
  due: number | null;
  order: number;
};
const udhaarActionCopy = {
  recordHeading: { en: "Add credit given", te: "కొత్త బాకీ నమోదు చేయండి", hi: "नया उधार दर्ज करें" },
  customerLabel: { en: "Customer name / label", te: "కస్టమర్ పేరు", hi: "ग्राहक का नाम" },
  creditAmount: { en: "Credit amount (₹)", te: "బాకీ మొత్తం (₹)", hi: "उधार रकम (₹)" },
  noteLabel: { en: "Note (optional)", te: "గమనిక (ఐచ్ఛికం)", hi: "नोट (वैकल्पिक)" },
  recordBtn: { en: "Save credit entry", te: "బాకీ సేవ్ చేయండి", hi: "उधार सेव करें" },
  settleHeading: { en: "Record payment received", te: "వచ్చిన డబ్బు నమోదు చేయండి", hi: "मिली रकम दर्ज करें" },
  settleAmount: { en: "Payment received (₹)", te: "అందిన మొత్తం (₹)", hi: "मिली रकम (₹)" },
  settleBtn: { en: "Save payment", te: "చెల్లింపు సేవ్ చేయండి", hi: "भुगतान सेव करें" },
  saved: { en: "Saved to your ledger.", te: "మీ లెడ్జర్‌లో సేవ్ అయింది.", hi: "आपके खाते में सेव हो गया।" },
  saveError: { en: "Could not save right now. Check the amount and try again.", te: "ఇప్పుడు సేవ్ చేయలేకపోయాము. మొత్తాన్ని చూసి మళ్లీ ప్రయత్నించండి.", hi: "अभी सेव नहीं हो सका। रकम जाँचकर फिर कोशिश करें।" },
  badAmount: { en: "Enter a positive amount (up to 2 decimals).", te: "సున్నా కంటే ఎక్కువ సరైన మొత్తం ఇవ్వండి.", hi: "शून्य से ज़्यादा सही रकम भरें।" },
  badName: { en: "Enter a customer label.", te: "కస్టమర్ పేరు రాయండి.", hi: "ग्राहक का नाम लिखें।" },
} as const;
function makeUdhaarOpId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}
const noDebtRows: DebtRow[] = [];
function recordedDebts(input: unknown): { rows: DebtRow[]; skipped: boolean } | null {
  if (!input || typeof input !== "object" || !("entries" in input) || !Array.isArray(input.entries)) return null;
  const ids = new Map<string, number>();
  for (const row of input.entries) {
    if (row && typeof row === "object" && typeof row.txn_id === "string") {
      ids.set(row.txn_id, (ids.get(row.txn_id) ?? 0) + 1);
    }
  }
  const rows: DebtRow[] = [];
  const wire = /^[0-9]+(?:\.[0-9]{1,2})?$/u;
  for (const row of input.entries) {
    if (!row || typeof row !== "object" || typeof row.txn_id !== "string" ||
        !/^[a-zA-Z0-9_-]{1,80}$/u.test(row.txn_id) || ids.get(row.txn_id) !== 1 ||
        typeof row.customer_label !== "string" || !row.customer_label.trim() ||
        row.customer_label.length > 160 || /[\p{Cc}\p{Cf}]/u.test(row.customer_label)) continue;
    const amount = typeof row.outstanding_inr === "string" && wire.test(row.outstanding_inr)
      ? exactNumber({ text: row.outstanding_inr, locale: "en" }, "rupees") : null;
    const parse=(v:unknown)=>{if(typeof v!=="string"||!wire.test(v))return null;const a=exactNumber({text:v,locale:"en"},"rupees");return a.status==="ok"?a.value:null;};
    const original=parse(row.original_amount_inr),settled=parse(row.settled_amount_inr);
    // The live wire decoder verifies these mandatory fields. Retain a defensive
    // hold if an inconsistent row is ever passed directly into this component.
    const flagged = row.needs_review !== undefined && row.needs_review !== false;
    const discrepancy = row.over_settled_discrepancy_inr !== undefined && parse(row.over_settled_discrepancy_inr) !== 0;
    const compatible=!flagged&&!discrepancy&&original!==null&&original>0&&settled!==null&&settled<=original&&amount?.status==="ok"&&original-settled===amount.value;
    rows.push({
      original,
      settled,
      compatible,
      id: row.txn_id,
      label: row.customer_label.trim(),
      asOf: recordedSchedule(row.created_at)?.slice(0, 10) ?? null,
      due: amount?.status === "ok" ? amount.value : null,
      order: rows.length + 1,
    });
  }
  return { rows, skipped: rows.length !== input.entries.length || rows.some(row => row.due === null) };
}

type DebtMode = "" | "unknown" | "none" | "received";
type DebtDraft = {
  scope: object;
  selected: string;
  adopted?: boolean;
  basis:ReceiptBasis|null;relation:ReceiptRelation|""; selectionGeneration:object|null;
  mode: DebtMode;
  amount: string;
  result: { issue: "missing" | "unknownResult" | "invalid" | "above"|"below_recorded"|"check_record"|"unknown_basis" } | { stated: number; additional:number;remaining:number;relation:ReceiptRelation } | null;
};

export function PrivateReceiptCheck({
  token,
  language,
  decision,
  allowWrite = false,
}: {
  token: string;
  language: Language;
  decision?: ReceiptDecisionMode;
  allowWrite?: boolean;
}) {
  const text = (key: keyof typeof debtCopy) => pickLocalized(language, debtCopy[key]);
  const ut = (key: keyof typeof udhaarActionCopy) => pickLocalized(language, udhaarActionCopy[key]);
  const bt=(k:keyof typeof basisCopy)=>basisCopy[k][language==="en"?0:language==="te"?1:2];
  const authority=decision?.current,words=decision?.words;
  const heldLease=useRef<object|null>(null);
  const [newCustomer, setNewCustomer] = useState("");
  const [newAmount, setNewAmount] = useState("");
  const [newNote, setNewNote] = useState("");
  const [settleAmount, setSettleAmount] = useState("");
  const currentSettleAmount = useRef("");
  const writeLock=useRef<object|null>(null), entryGeneration=useRef(0),formVersion=entryGeneration.current;
  const [unconfirmedTokens,setUnconfirmedTokens]=useState<ReadonlySet<string>>(()=>new Set());
  // A request outlives a permission/identity change. A returning owner cannot submit again until a known outcome.
  const pendingByToken=useRef(new Map<string,object>());
  const uncertain=unconfirmedTokens.has(token);
  const settleGeneration=useRef(0),settleVersion=settleGeneration.current;
  const [actionBusy, setActionBusy] = useState(false);
  const [actionStatus, setActionStatus] = useState<{ kind: "ok" | "err"; message: string } | null>(null);
  const reads=useRef<{lease:object;task:Promise<ReturnType<typeof recordedDebts>>}|null>(null);
  const money = (paise: number) => formatPaise(paise, language);
  const [revision, setRevision] = useState<object>(() => ({}));
  const scope=useMemo(()=>({}),[token,language,allowWrite,Boolean(authority)]);
  const lease = useMemo(() => ({}), [scope, revision]);
  const live = useRef<object | null>(null);
  const selectedGen=useRef<object|null>(null);
  const current = useRef<DebtDraft | null>(null);
  const [read, setRead] = useState<{ lease: object; data: ReturnType<typeof recordedDebts>; needsReview?: boolean }>();
  const currentRead = read?.lease === lease ? read : null;
  const rows = currentRead?.data?.rows ?? noDebtRows;
  const open = rows.filter(row => row.compatible && row.due !== null && row.due > 0);
  const unresolved = rows.some(row=>!row.compatible);
  const canWrite=Boolean(allowWrite && !authority && currentRead?.data && !currentRead.needsReview && !uncertain);
  const blank = useMemo<DebtDraft>(() => ({
    scope: {}, selected: "", mode: "", amount: "", result: null,basis:null,relation:"",selectionGeneration:null,
  }), [lease, rows]);
  const [issued, setIssued] = useState<DebtDraft | null>(null);
  const draft = issued?.scope === blank.scope ? issued : blank;

  useLayoutEffect(()=>{writeLock.current=null;heldLease.current=null;entryGeneration.current++;
    if(pendingByToken.current.has(token))setUnconfirmedTokens(prior=>prior.has(token)?prior:new Set([...prior,token]));
    setNewCustomer("");setNewAmount("");setNewNote("");setSettleAmount("");currentSettleAmount.current="";
    setActionBusy(false);setActionStatus(null);
    return ()=>{writeLock.current=null;entryGeneration.current++;};
  },[scope]);
  useLayoutEffect(() => {
    live.current = lease;
    return () => { if (live.current === lease) live.current = null; };
  }, [lease]);
  useLayoutEffect(() => {
    current.current = blank;
    return () => { current.current = null; selectedGen.current=null; };
  }, [blank]);
  useEffect(() => {
    if (live.current !== lease || (authority&&!authority())) return;
    let accepted = true;
    void (async () => {
      try {
        const prior=reads.current;
        const task=authority&&prior?.lease===lease?prior.task:apiClient.getUdhaarSummary(token).then(recordedDebts);
        if(authority)reads.current={lease,task};
        const data=await task;
        if (accepted && live.current === lease && (!authority||authority())) setRead({ lease, data });
      } catch (error) {
        if (accepted && live.current === lease && (!authority||authority())) {const needsReview=serverBalanceHold(error);if(needsReview)heldLease.current=lease;setRead({ lease, data: null,needsReview });}
      }
    })();
    return () => { accepted = false; };
  }, [token, lease]);

  const selected = open.find(row => row.id === draft.selected);
  const currentDraft = () => live.current === lease && current.current === draft && (!authority||authority()) && current.current === draft;
  function change(fields: Partial<Omit<DebtDraft, "scope">>) {
    if (!currentDraft()) return;
    const next = { ...draft, result: null, adopted:false, ...fields };
    current.current = next;
    setIssued(next);
  }

  function choose(id:string) {
    if(!currentDraft()||writeLock.current)return;
    const row=open.find(x=>x.id===id);
    if(id&&!row)return;
    const gen={};selectedGen.current=gen;
    const basis=row?issueReceiptBasis(row,()=>selectedGen.current===gen&&live.current===lease&&(!authority||authority())):null;
    currentSettleAmount.current = ""; setSettleAmount("");
    change({selected:id,basis,selectionGeneration:gen,relation:"",mode:"",amount:""});
  }
  useEffect(()=>{
    if(import.meta.env.VITE_RENDER_READ_ONLY_STAGING!=="true"||authority)return;
    const changed=()=>{if(live.current!==lease||writeLock.current)return;entryGeneration.current++;live.current=null;current.current=null;selectedGen.current=null;setRevision({});};
    window.addEventListener("sahayak:fictional-ledger-changed",changed);
    return ()=>window.removeEventListener("sahayak:fictional-ledger-changed",changed);
  },[authority,lease]);
  function refresh() {
    if (!currentDraft()||writeLock.current) return;
    entryGeneration.current++;setNewCustomer("");setNewAmount("");setNewNote("");
    live.current = null;
    current.current = null;selectedGen.current=null;
    currentSettleAmount.current = ""; setSettleAmount("");
    setRevision({});
  }

  function review() {
    if (!currentDraft() || !selected || selected.due === null) return;
    if (!draft.mode) return change({ result: { issue: "missing" } });
    if (draft.mode === "unknown") return change({ result: { issue: "unknownResult" } });
    if(draft.selectionGeneration!==selectedGen.current)return;
    const relation=draft.mode==="none"?"new_excluded":draft.relation||"unknown";
    if(relation==="unknown")return change({result:{issue:"unknown_basis"}});
    if(draft.mode==="received"&&!draft.amount)return change({result:{issue:"missing"}});
    const entered=draft.mode==="none"?{status:"ok",value:0}:exactNumber({text:draft.amount,locale:language},"rupees");
    if(entered.status!=="ok"||entered.value===null||(entered.value===0&&relation!=="total_received_to_date"&&draft.mode!=="none"))return change({result:{issue:"invalid"}});
    const projected=projectReceipt(draft.basis,{basis:draft.basis,relation,amountPaise:entered.value});
    if(projected.kind==="hold")return change({result:{issue:projected.reason==="above_bound"?"above":projected.reason==="enter_amount"?"invalid":projected.reason}});
    change({result:{stated:projected.statedPaise,additional:projected.additionalPaise,remaining:projected.remainingPaise,relation:projected.relation}});

  }

  function saveFailure(error:unknown,request:object) {
    if(pendingByToken.current.get(token)!==request)return;
    pendingByToken.current.delete(token);
    if(live.current!==lease){setUnconfirmedTokens(prior=>prior.has(token)?prior:new Set([...prior,token]));return;}
    heldLease.current=lease;entryGeneration.current++;currentSettleAmount.current="";setSettleAmount("");
    setNewCustomer("");setNewAmount("");setNewNote("");setActionStatus(null);
    if(serverBalanceHold(error)){setRead({lease,data:null,needsReview:true});return;}
    // No client receipt can prove whether a timed-out write landed. Keep this visit read-only, even after a refreshed read.
    setUnconfirmedTokens(prior=>new Set([...prior,token]));setRead({lease,data:null});
  }
  function editEntry(field:"customer"|"amount"|"note",value:string) {
    if(!currentDraft()||!canWrite||heldLease.current===lease||writeLock.current||entryGeneration.current!==formVersion)return;
    if((field==="customer"?newCustomer:field==="amount"?newAmount:newNote)===value)return;
    entryGeneration.current++;setActionStatus(null);
    if(field==="customer")setNewCustomer(value);else if(field==="amount")setNewAmount(value);else setNewNote(value);
  }
  function finishCurrentWrite(request:object) {
    if(pendingByToken.current.get(token)!==request)return false;
    pendingByToken.current.delete(token);
    if(live.current!==lease||writeLock.current!==request){
      // Do not revive the previous owner’s draft or apply a late reply to another owner’s screen.
      setUnconfirmedTokens(prior=>prior.has(token)?prior:new Set([...prior,token]));return false;
    }
    writeLock.current=null;setActionBusy(false);return true;
  }
  async function submitRecordUdhaar() {
    if (!canWrite || writeLock.current || actionBusy || entryGeneration.current!==formVersion || !currentDraft() || heldLease.current===lease || unresolved || currentRead?.data?.skipped) return;
    const customer = newCustomer.trim();
    const amt = newAmount.trim();
    if (!customer) {
      setActionStatus({ kind: "err", message: ut("badName") });
      return;
    }
    if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(amt) || Number(amt) <= 0) {
      setActionStatus({ kind: "err", message: ut("badAmount") });
      return;
    }
    if(pendingByToken.current.has(token))return;
    const request={};writeLock.current=request;pendingByToken.current.set(token,request);entryGeneration.current++;
    setActionBusy(true);
    setActionStatus(null);
    try {
      await apiClient.recordUdhaar(
        {
          customer_label: customer,
          amount_inr: amt,
          note: newNote.trim() || undefined,
          operation_id: makeUdhaarOpId("udhaar"),
        },
        token,
      );
      if(!finishCurrentWrite(request))return;
      setNewCustomer("");
      setNewAmount("");
      setNewNote("");
      setActionStatus({ kind: "ok", message: ut("saved") });
      refresh();
    } catch (error) {
      saveFailure(error,request);
    } finally {
      if(live.current===lease&&writeLock.current===request){writeLock.current=null;setActionBusy(false);}
    }
  }

  async function submitSettleUdhaar(row: DebtRow) {
    if (!canWrite || actionBusy || writeLock.current || !row.compatible || heldLease.current===lease || row.due === null ||
      !currentDraft() || selected !== row || settleVersion!==settleGeneration.current || currentSettleAmount.current !== settleAmount) return;
    const raw = settleAmount.trim();
    const entered = exactNumber({ text: raw, locale: language }, "rupees");
    if (!/^[0-9]+(?:\.[0-9]{1,2})?$/.test(raw) || entered.status !== "ok" ||
      entered.value === null || entered.value <= 0 || entered.value > row.due) {
      setActionStatus({ kind: "err", message: ut("badAmount") });
      return;
    }
    if(pendingByToken.current.has(token))return;
    const request={};writeLock.current=request;pendingByToken.current.set(token,request);
    setActionBusy(true);
    setActionStatus(null);
    try {
      await apiClient.settleUdhaar(
        row.id,
        {
          amount_inr: raw,
          operation_id: makeUdhaarOpId("usettle"),
        },
        token,
      );
      if(!finishCurrentWrite(request))return;
      currentSettleAmount.current = ""; setSettleAmount("");
      setActionStatus({ kind: "ok", message: ut("saved") });
      refresh();
    } catch (error) {
      saveFailure(error,request);
    } finally {
      if(live.current===lease&&writeLock.current===request){writeLock.current=null;setActionBusy(false);}
    }
  }

  const reason = !draft.result?null:"issue" in draft.result?(draft.result.issue==="above"||draft.result.issue==="unknownResult"?draft.result.issue:null):
    draft.result.relation==="already_reflected"?"already":draft.result.relation==="total_received_to_date"?"cumulative":draft.result.stated===0?"no_receipt":draft.result.remaining===0?"full":"partial";
  const fieldStyle = "min-h-[48px] w-full rounded-xl border border-borderStrong bg-surfaceSubtle px-3 py-2 text-base text-ink";
  const recordLabel = (row: DebtRow) => [text("record") + " " + row.order, row.label, row.asOf?bt("created")+": "+row.asOf:null].filter(Boolean).join(" · ");
  return <div className="space-y-3 text-sm tabular-nums">
    <button type="button" data-testid="f04-due-refresh" onClick={refresh}
      className="min-h-[48px] rounded-xl border border-borderStrong px-3 py-2 font-bold">{text("refresh")}</button>
    {uncertain&&<p role="status" data-testid="f04-due-unconfirmed">{text("unconfirmed")}</p>}
    {!currentRead || !currentRead.data ? <p data-testid="f04-due-read-status" role="status">
      {text(!currentRead ? "loading" : currentRead.needsReview ? "checkBalance":"unavailable")}
    </p> : <>
      {currentRead.data.skipped && <p data-testid="f04-due-unresolved" role="status">{text("skipped")}</p>}
      {unresolved&&<p data-testid="owner-receipt-inconsistent" role="status">{words?.bad??text("checkBalance")}</p>}
      {!authority&&rows.some(row => row.due !== null) && <ul data-testid="f04-due-records" className="space-y-2">
        {rows.map(row => row.due === null ? null : <li key={row.id} className="rounded-lg bg-surfaceSubtle px-3 py-2 space-y-2">
          <p>{recordLabel(row)}</p>
          {row.compatible?<strong className="tabular-nums">{text("recorded")}: {money(row.due)}</strong>:<span>{text("checkBalance")}</span>}
        </li>)}
      </ul>}
      {!open.length && !currentRead.data.skipped && !unresolved && <p data-testid="f04-due-read-status" role="status">{text("empty")}</p>}
      {open.length > 0 && <label className="block">
        {text("choose")}
        <select data-testid="f04-due-select" className={fieldStyle} disabled={actionBusy} value={draft.selected} onChange={event => {
          const id = event.currentTarget.value;
          choose(id);
        }}>
          <option value="">{text("chooseBlank")}</option>
          {open.map(row => <option key={row.id} value={row.id}>{recordLabel(row)} · {money(row.due!)}</option>)}
        </select>
      </label>}
    </>}
    {selected && selected.due !== null && <>
      {selected.compatible&&selected.original!==null&&selected.settled!==null&&<div data-testid="owner-receipt-source"><p>{words?.source??bt("original")}: {money(selected.original)}</p><p>{words?.settled??bt("booked")}: {money(selected.settled)}</p></div>}
      <p data-testid="f04-due-basis">{text("recorded")}: {money(selected.due)}</p>
      <p>{bt("note")}</p>
      <label className="block">
        {text("mode")}
        <select data-testid="f04-due-mode" className={fieldStyle} value={draft.mode} onChange={event => {
          const value = event.currentTarget.value;
          if (value === "" || value === "unknown" || value === "none" || value === "received") {
            change({ mode: value, amount: "",relation:"" });
          }
        }}>
          <option value="">{text("unanswered")}</option>
          <option value="unknown">{text("unknown")}</option>
          <option value="none">{bt("none")}</option>
          <option value="received">{text("received")}</option>
        </select>
      </label>
      {draft.mode==="received"&&<label className="block">{bt("relation")}
        <select className={fieldStyle} data-testid="f04-due-relation" value={draft.relation} onChange={e=>{
          const r=e.currentTarget.value;if(r===""||r==="already_reflected"||r==="new_excluded"||r==="total_received_to_date"||r==="unknown")change({relation:r});
        }}><option value="">{text("unanswered")}</option>{(["already_reflected","new_excluded","total_received_to_date","unknown"] as const).map(v=><option key={v} value={v}>{bt(v)}</option>)}</select></label>}
      {draft.mode === "received" && <label className="block">{bt("stated")} (₹)
        <input type="text" inputMode="decimal" autoComplete="off" data-testid="f04-due-amount"
          className={fieldStyle} value={draft.amount} onChange={event => change({ amount: event.currentTarget.value })} />
      </label>}
      <button type="button" data-testid="f04-due-review" onClick={review}
        className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 font-bold text-primaryInk">{text("review")}</button>
      {draft.result && ("issue" in draft.result
        ? <p data-testid="f04-due-clarify" data-reason={draft.result.issue} role="status">{draft.result.issue==="below_recorded"||draft.result.issue==="check_record"||draft.result.issue==="unknown_basis"||draft.result.issue==="above"?bt(draft.result.issue):text(draft.result.issue)}</p>
        : <div data-testid="f04-due-result" role="status" className="rounded-xl bg-surfaceSubtle p-3">
            <p>{bt("stated")}: <strong data-testid="f04-due-stated">{money(draft.result.stated)}</strong></p>
            <p>{bt("additional")}: <strong data-testid="f04-due-additional">{money(draft.result.additional)}</strong></p>
            <p>{text("remaining")}: <strong data-testid="f04-due-remaining">{money(draft.result.remaining)}</strong></p>
            <p>{text("privateOnly")}</p>
          </div>)}
      {authority&&reason&&<div data-testid="owner-receipt-decision" data-reason={reason}><p>{reason==="already"||reason==="cumulative"?bt(reason):words?.[reason]}</p>
       {draft.adopted?<p role="status" data-testid="owner-receipt-plan">{words?.plan}: {recordLabel(selected)}. {reason==="already"||reason==="cumulative"?bt(reason):words?.[reason]}</p>:
        <button type="button" className="min-h-[48px] rounded-xl border px-3" data-testid="owner-receipt-use" onClick={()=>{if(currentDraft())change({result:draft.result,adopted:true});}}>{words?.select}</button>}</div>}
      {canWrite && import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true" && selected.id==="11111111-1111-4111-8111-000000000002" && <p data-testid="demo-linked-credit-note" role="note">{pickLocalized(language,{en:"Use the order ledger above to record collection or reversal, choosing cash or digital. Do not enter it twice.",te:"నగదు లేదా డిజిటల్ చెల్లింపును పై ఆర్డర్ లెడ్జర్‌లో నమోదు చేయండి. రెండుసార్లు నమోదు చేయకండి.",hi:"नकद या डिजिटल वसूली ऊपर ऑर्डर खाते में दर्ज करें। दो बार दर्ज न करें।"})}</p>}
        {canWrite && !(import.meta.env.VITE_RENDER_READ_ONLY_STAGING==="true" && selected.id==="11111111-1111-4111-8111-000000000002") && (
        <div data-testid="udhaar-settle-panel" className="space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
          <p className="font-bold text-ink">{ut("settleHeading")}</p>
          <label className="block">
            {ut("settleAmount")}
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              data-testid="udhaar-settle-amount-input"
              className={fieldStyle}
              value={settleAmount} disabled={actionBusy}
              onChange={(event) => { if (!currentDraft()||writeLock.current||settleVersion!==settleGeneration.current||heldLease.current===lease||currentSettleAmount.current===event.currentTarget.value) return; settleGeneration.current++; currentSettleAmount.current = event.currentTarget.value; setSettleAmount(event.currentTarget.value); }}
            />
          </label>
          <button
            type="button"
            data-testid="udhaar-settle-submit-btn"
            disabled={actionBusy || !settleAmount.trim()}
            onClick={() => void submitSettleUdhaar(selected)}
            className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 font-bold text-primaryInk disabled:opacity-60"
          >
            {ut("settleBtn")}
          </button>
        </div>
      )}
    </>}
    {canWrite && !unresolved && !currentRead?.data?.skipped && (
      <div data-testid="udhaar-record-panel" className="space-y-2 rounded-xl border border-borderSubtle bg-surfaceSubtle p-3">
        <p className="font-bold text-ink">{ut("recordHeading")}</p>
        <label className="block">
          {ut("customerLabel")}
          <input
            type="text"
            autoComplete="off"
            data-testid="udhaar-customer-input"
            className={fieldStyle}
            value={newCustomer}
            disabled={actionBusy} onChange={(event) => editEntry("customer",event.currentTarget.value)}
          />
        </label>
        <label className="block">
          {ut("creditAmount")}
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            data-testid="udhaar-amount-input"
            className={fieldStyle}
            value={newAmount}
            disabled={actionBusy} onChange={(event) => editEntry("amount",event.currentTarget.value)}
          />
        </label>
        <label className="block">
          {ut("noteLabel")}
          <input
            type="text"
            autoComplete="off"
            data-testid="udhaar-note-input"
            className={fieldStyle}
            value={newNote}
            disabled={actionBusy} onChange={(event) => editEntry("note",event.currentTarget.value)}
          />
        </label>
        <button
          type="button"
          data-testid="udhaar-record-submit-btn"
          disabled={actionBusy}
          onClick={() => void submitRecordUdhaar()}
          className="min-h-[48px] rounded-xl bg-primary px-4 py-2.5 font-bold text-primaryInk disabled:opacity-60"
        >
          {ut("recordBtn")}
        </button>
      </div>
    )}
    {actionStatus && (
      <p
        data-testid="udhaar-action-status"
        role="status"
        className={`rounded-xl px-3 py-2 font-semibold ${
          actionStatus.kind === "ok"
            ? "bg-primarySoft text-primary"
            : "bg-dangerSoft text-danger"
        }`}
      >
        {actionStatus.message}
      </p>
    )}
  </div>;
}

