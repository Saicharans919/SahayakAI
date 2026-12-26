/** Exact equality proof for a newly authored ordinary offline expense.
 * Not a preview, ledger authority, transaction, or proof of payment.
 * The immutable queue/owner/review checks and actual recovery response remain
 * separate responsibilities of the future producer and worker.
 */
import {safeAmount,safeOfflineText} from "./privacy.ts";

export const OFFLINE_EXPENSE_PROOF_SCHEME = "offline-expense-v1" as const;
export const OFFLINE_EXPENSE_PROOF_PREFIX = "ose1_";
const DEFAULT_OFFLINE_NOTE = "Offline sync commit";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;
const UUID_V4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
const HASH=/^[0-9a-f]{64}$/u;
const AMOUNT=/^(0|[1-9][0-9]{0,9})(?:\.[0-9]{1,2})?$/u;
// Actual client-issued action IDs are opaque ASCII; an unsupported identifier
// is a hold, never something to trim, translate, or fabricate.
const ACTION=/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/u;
const TIME=/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$/u;

export interface OfflineExpenseProofBasis {
  owner_id:string;
  operation_id:string;
  action_id:string;
  action_type:"expense";
  expected_record_version:number;
  currency:"INR";
  amount_inr:string;
  client_created_at:string;
  items:readonly {readonly item:string}[];
  item?:string|null;
  counterparty_label?:string|null;
}
export interface OfflineExpenseProofMeta {
  readonly scheme:typeof OFFLINE_EXPENSE_PROOF_SCHEME;
  readonly nonce:string;
  readonly expected_proof:string;
}
export interface OfflineExpenseIdentity {
  readonly operation_id:string;
  readonly nonce:string;
  readonly client_created_at:string;
}

// Snapshot ordinary own data properties only. An extra field, accessor,
// inherited property, symbol, or non-plain record is not the closed shape.
function ownData(value:unknown,required:readonly string[],optional:readonly string[]=[]):Record<string,unknown>|null{
  if(value===null || typeof value!=="object" || Array.isArray(value))return null;
  const proto=Object.getPrototypeOf(value);
  if(proto!==null && proto!==Object.prototype)return null;
  const descriptors=Object.getOwnPropertyDescriptors(value);
  const keys=Reflect.ownKeys(descriptors);
  if(keys.some(k=>typeof k!=="string"||(!required.includes(k)&&!optional.includes(k))) ||
     !required.every(k=>Object.hasOwn(descriptors,k)))return null;
  const fields:Record<string,unknown>=Object.create(null);
  for(const key of keys){
    if(typeof key!=="string")return null;
    const d=descriptors[key];
    if(!d.enumerable || !Object.hasOwn(d,"value"))return null;
    fields[key]=d.value;
  }
  return fields;
}

function wellFormed(value:string):boolean{
  for(let i=0;i<value.length;i++){
    const c=value.charCodeAt(i);
    if(c>=0xd800 && c<=0xdbff){
      const next=value.charCodeAt(++i);
      if(!(next>=0xdc00 && next<=0xdfff))return false;
    }else if(c>=0xdc00 && c<=0xdfff)return false;
  }
  return true;
}
// Python's str.strip treats Unicode White_Space (including U+0085) as
// whitespace even where JS trim does not. C0 controls are separately denied.
// Python re.I also recognizes four extra Latin letters in [A-Z]. Reject any
// such ID-shaped literal conservatively after NFKC *detection*, never fold the
// string used in the tuple or strip part of a founder's value.
const SERVER_PRIVATE_LATIN_ID=/(?<![A-Za-zİıſK0-9])[A-Za-zİıſK](?:[\p{White_Space}-]*[A-Za-zİıſK]){4}(?:[\p{White_Space}-]*\p{Nd}){4}[\p{White_Space}-]*[A-Za-zİıſK](?![A-Za-zİıſK0-9])/u;
function exactSafeText(value:unknown):value is string{
  return typeof value==="string" && value.length>0 && value.length<=100 &&
    value.trim()===value && !/^\p{White_Space}|\p{White_Space}$/u.test(value) &&
    !/[\u0000-\u001f\u007f\ufeff]/u.test(value) && wellFormed(value) &&
    safeOfflineText(value,100)===value && !SERVER_PRIVATE_LATIN_ID.test(value.normalize("NFKC"));
}
function nullableLabel(value:unknown):string|null|undefined{
  if(value===undefined || value===null)return null;
  return exactSafeText(value)?value:undefined;
}
function exactItemStrings(value:unknown):string[]|null{
  if(!Array.isArray(value) || Object.getPrototypeOf(value)!==Array.prototype)return null;
  const descriptors=Object.getOwnPropertyDescriptors(value as object);
  const keys=Reflect.ownKeys(descriptors);
  const length=descriptors.length?.value;
  if(typeof length!=="number" || !Number.isSafeInteger(length) || length<0 || length>20 ||
     keys.length!==length+1)return null;
  const result:string[]=[];
  for(let i=0;i<length;i++){
    const d=descriptors[String(i)];
    if(!d || !d.enumerable || !Object.hasOwn(d,"value"))return null;
    const entry=ownData(d.value,["item"]);
    if(!entry || !exactSafeText(entry.item))return null;
    result.push(entry.item);
  }
  return result;
}
export function canonicalOfflineClaimTime(value:unknown):value is string{
  if(typeof value!=="string" || !TIME.test(value) || value.startsWith("0000-"))return false;
  const t=Date.parse(value);
  return Number.isFinite(t) && new Date(t).toISOString()===value;
}
export function isOfflineExpensePurposeId(value:unknown):value is string{
  return typeof value==="string" && value.startsWith(OFFLINE_EXPENSE_PROOF_PREFIX) &&
    UUID_V4.test(value.slice(OFFLINE_EXPENSE_PROOF_PREFIX.length));
}
function validNonce(value:unknown):value is string{
  return typeof value==="string"&&UUID_V4.test(value);
}

/** New producer only: no weak random fallback, no reminting existing rows.
 * The caller supplies the newly captured canonical queue time, not an expense
 * posting date. Identity creation itself never queues or sends anything.
 */
export function mintOfflineExpenseIdentity(clientCreatedAt:unknown):OfflineExpenseIdentity|null{
  if(!canonicalOfflineClaimTime(clientCreatedAt))return null;
  try{
    const engine=globalThis.crypto;
    if(typeof engine?.randomUUID!=="function" || typeof engine.subtle?.digest!=="function")return null;
    const suffix=engine.randomUUID(),nonce=engine.randomUUID();
    if(!validNonce(suffix)||!validNonce(nonce)||suffix===nonce)return null;
    return {operation_id:OFFLINE_EXPENSE_PROOF_PREFIX+suffix,nonce,client_created_at:clientCreatedAt};
  }catch{return null;}
}

/** Exactly the B server tuple bytes. The label/party absence is canonical null,
 * no independently editable note, unit, quantity, date override or price
 * precision is admitted. INR paise are a decimal integer string, not a float.
 */
export function offlineExpenseProofTuple(basis:unknown,nonce:unknown):string|null{
  try{
    const v=ownData(basis,["owner_id","operation_id","action_id","action_type","expected_record_version",
      "currency","amount_inr","client_created_at","items"],["item","counterparty_label"]);
    if(!v || !validNonce(nonce) || typeof v.owner_id!=="string" || !UUID.test(v.owner_id) ||
       !isOfflineExpensePurposeId(v.operation_id) || v.operation_id===OFFLINE_EXPENSE_PROOF_PREFIX+nonce ||
       typeof v.action_id!=="string" || !ACTION.test(v.action_id) ||
       v.action_type!=="expense" || v.currency!=="INR" ||
       typeof v.expected_record_version!=="number" || !Number.isSafeInteger(v.expected_record_version) ||
       v.expected_record_version<0 || typeof v.amount_inr!=="string" || !AMOUNT.test(v.amount_inr) ||
       !canonicalOfflineClaimTime(v.client_created_at))return null;
    const money=safeAmount(v.amount_inr);
    if(!money)return null;
    const items=exactItemStrings(v.items),label=nullableLabel(v.item),party=nullableLabel(v.counterparty_label);
    if(!items || label===undefined || party===undefined)return null;
    const paise=money.replace(".","").replace(/^0+/u,"")||"0";
    return JSON.stringify([OFFLINE_EXPENSE_PROOF_SCHEME,v.owner_id,nonce,v.operation_id,v.action_id,"expense",
      v.expected_record_version,"INR",paise,v.client_created_at,items,label,party,DEFAULT_OFFLINE_NOTE]);
  }catch{return null;}
}
export function readOfflineExpenseProof(meta:unknown):OfflineExpenseProofMeta|null{
  try{
    const v=ownData(meta,["scheme","nonce","expected_proof"]);
    if(!v || v.scheme!==OFFLINE_EXPENSE_PROOF_SCHEME || !validNonce(v.nonce) ||
       typeof v.expected_proof!=="string" || !HASH.test(v.expected_proof))return null;
    return {scheme:OFFLINE_EXPENSE_PROOF_SCHEME,nonce:v.nonce,expected_proof:v.expected_proof};
  }catch{return null;}
}
export async function createOfflineExpenseProof(basis:unknown,nonce:unknown):Promise<OfflineExpenseProofMeta|null>{
  const tuple=offlineExpenseProofTuple(basis,nonce);
  if(!tuple || !validNonce(nonce))return null;
  try{
    const engine=globalThis.crypto;
    if(typeof engine?.subtle?.digest!=="function" || typeof TextEncoder!=="function")return null;
    const octets=new TextEncoder().encode(tuple);
    const bytes=new Uint8Array(await engine.subtle.digest("SHA-256",octets));
    if(bytes.byteLength!==32)return null;
    return {scheme:OFFLINE_EXPENSE_PROOF_SCHEME,nonce,expected_proof:Array.from(bytes,v=>v.toString(16).padStart(2,"0")).join("")};
  }catch{return null;}
}
export async function matchesOfflineExpenseProof(basis:unknown,meta:unknown):Promise<boolean>{
  const expected=readOfflineExpenseProof(meta);
  if(!expected)return false;
  const actual=await createOfflineExpenseProof(basis,expected.nonce);
  return actual!==null && actual.expected_proof===expected.expected_proof;
}
