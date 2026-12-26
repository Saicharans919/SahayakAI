import assert from "node:assert/strict";
import test from "node:test";
import {createHash, webcrypto} from "node:crypto";
import {
  OFFLINE_EXPENSE_PROOF_SCHEME,mintOfflineExpenseIdentity,canonicalOfflineClaimTime,
  offlineExpenseProofTuple,createOfflineExpenseProof,matchesOfflineExpenseProof,readOfflineExpenseProof,
  isOfflineExpensePurposeId,
} from "./expense-recovery-proof.ts";

const nonce="00000000-0000-4000-8000-000000000002";
const sample=()=>({
  owner_id:"00000000-0000-4000-8000-000000000001",operation_id:"ose1_00000000-0000-4000-8000-000000000003",
  action_id:"review_action_synthetic_01",action_type:"expense",expected_record_version:7,currency:"INR",amount_inr:"48.35",
  client_created_at:"2026-12-23T12:34:56.123Z",items:[{item:"పిండి"},{item:"आटा"}],
  item:"Paper sample",counterparty_label:null,
});
const expected='["offline-expense-v1","00000000-0000-4000-8000-000000000001","00000000-0000-4000-8000-000000000002","ose1_00000000-0000-4000-8000-000000000003","review_action_synthetic_01","expense",7,"INR","4835","2026-12-23T12:34:56.123Z",["పిండి","आटा"],"Paper sample",null,"Offline sync commit"]';
const golden="06e3ee14c2ad4e6127ff1266d078a8b5bfdf78d6db79f1ff92e6a23273444b21";
function digest(value){return createHash("sha256").update(value,"utf8").digest("hex");}
function withCrypto(replacement,run){
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,"crypto");
  Object.defineProperty(globalThis,"crypto",{configurable:true,value:replacement});
  return Promise.resolve().then(run).finally(()=>{
    if(descriptor)Object.defineProperty(globalThis,"crypto",descriptor);
    else delete globalThis.crypto;
  });
}
test("exact independent B cross-runtime Unicode golden, no normalization, 299 bytes",async()=>{
  const basis=sample(),tuple=offlineExpenseProofTuple(basis,nonce);
  assert.equal(tuple,expected);
  assert.equal(Buffer.byteLength(tuple,"utf8"),299);
  assert.equal(digest(tuple),golden);
  await withCrypto(webcrypto,async()=>{
    const proof=await createOfflineExpenseProof(basis,nonce);
    assert.deepEqual(proof,{scheme:OFFLINE_EXPENSE_PROOF_SCHEME,nonce,expected_proof:golden});
    assert.equal(await matchesOfflineExpenseProof(basis,proof),true);
  });
});
test("exact one paisa, integer rupee literals and maximum; no float or numeric coercion",()=>{
  for(const [amount,paise] of [["0.01","1"],["48.3","4830"],["48","4800"],["9999999999.99","999999999999"]]){
    assert.equal(JSON.parse(offlineExpenseProofTuple({...sample(),amount_inr:amount},nonce))[8],paise);
  }
  for(const amount of [0,48,48.35,NaN,Infinity,"0","0.00","0.001","01.20","1e2","+1","-1","1.","₹1","1,000",
    "10000000000.00","9999999999.999"," 1 ","१.००",undefined,null]){
    assert.equal(offlineExpenseProofTuple({...sample(),amount_inr:amount},nonce),null,String(amount));
  }
});
test("canonical valid UTC civil milliseconds only; date and precision are part of identity",()=>{
  for(const date of ["2024-02-29T23:59:59.999Z","2026-12-23T12:34:56.000Z","0001-01-01T00:00:00.000Z"]){
    assert.equal(canonicalOfflineClaimTime(date),true);
  }
  for(const invalid of ["2023-02-29T00:00:00.000Z","2024-02-30T00:00:00.000Z","2026-12-23T24:00:00.000Z",
    "2026-12-23T12:34:60.123Z","2026-12-23T12:34:56Z","2026-12-23T12:34:56.12Z","2026-12-23T12:34:56.123+00:00",
    "0000-01-01T00:00:00.000Z","2026-12-23",undefined,Date.now()]){
    assert.equal(canonicalOfflineClaimTime(invalid),false,String(invalid));
    assert.equal(offlineExpenseProofTuple({...sample(),client_created_at:invalid},nonce),null);
  }
  assert.notEqual(offlineExpenseProofTuple({...sample(),client_created_at:"2026-12-23T12:34:56.124Z"},nonce),expected);
});
test("ordered literal item strings, optional labels/null, differing normalization remains different",()=>{
  const basis=sample();
  assert.equal(offlineExpenseProofTuple({...basis,counterparty_label:undefined},nonce),expected);
  const without={...basis};delete without.counterparty_label;
  assert.equal(offlineExpenseProofTuple(without,nonce),expected);
  const empty={...basis,items:[]};delete empty.item;delete empty.counterparty_label;
  const tuple=JSON.parse(offlineExpenseProofTuple(empty,nonce));
  assert.deepEqual(tuple.slice(10),[[],null,null,"Offline sync commit"]);
  assert.notEqual(offlineExpenseProofTuple({...basis,items:basis.items.slice().reverse()},nonce),expected);
  const decomposed="De\u0301pot";const composed=decomposed.normalize("NFC");
  const a=offlineExpenseProofTuple({...basis,items:[{item:decomposed}]},nonce);
  const b=offlineExpenseProofTuple({...basis,items:[{item:composed}]},nonce);
  assert.equal(JSON.parse(a)[10][0],decomposed);assert.equal(JSON.parse(b)[10][0],composed);assert.notEqual(digest(a),digest(b));
});
test("reject unsupported material fields, identity drift and noncanonical owner/review",()=>{
  for(const extra of [{note:"Memo"},{business_date:"2026-12-22"},{quantity:2},{unit:"kg"},{price:2},
    {owner_id:"NOT-SIGNED-IN"},{action_type:"sale"},{currency:"USD"},{operation_id:"op_old"},
    {operation_id:"ce1_00000000-0000-4000-8000-000000000003"},{operation_id:"ose1_00000000-0000-4000-8000-000000000002"},
    {action_id:"review id"},{action_id:""},{expected_record_version:-1},{expected_record_version:1.5},
    {expected_record_version:"7"},{expected_record_version:Number.MAX_SAFE_INTEGER+1}]){
    assert.equal(offlineExpenseProofTuple({...sample(),...extra},nonce),null,JSON.stringify(extra));
  }
  assert.equal(offlineExpenseProofTuple(sample(),nonce.replace("-4000-","-1000-")),null);
  assert.equal(offlineExpenseProofTuple(sample(),null),null);
  assert.equal(isOfflineExpensePurposeId(sample().operation_id),true);
  assert.equal(isOfflineExpensePurposeId(sample().operation_id.toUpperCase()),false);
});
test("no truncating, sanitizing, privacy echo, unsupported items, extra/malformed record fields",()=>{
  for(const label of [""," leading","trailing ","x".repeat(101),"bank OTP details","ABCDE1234Z","కABCDE1234Zక",
    "account number","paper\u0000","paper\u007f","paper\ufeff","paper\ud800","paper\udc00"]){
    assert.equal(offlineExpenseProofTuple({...sample(),item:label},nonce),null,String(label));
    assert.equal(offlineExpenseProofTuple({...sample(),counterparty_label:label},nonce),null,String(label));
    assert.equal(offlineExpenseProofTuple({...sample(),items:[{item:label}]},nonce),null,String(label));
  }
  for(const items of [null,{},[null],[{item:"paper",quantity:2}],[{item:"paper",unit:"kg"}],
    Array.from({length:21},()=>({item:"paper"})),Array(2),Object.assign([{item:"paper"}],{note:"not supported"})]){
    assert.equal(offlineExpenseProofTuple({...sample(),items},nonce),null);
  }
  assert.equal(offlineExpenseProofTuple({...sample(),item:"\u{1f9f5}".repeat(50)},nonce)!==null,true);
  assert.equal(offlineExpenseProofTuple({...sample(),item:"\u{1f9f5}".repeat(51)},nonce),null);
  const nonplain=[{item:"paper"}];Object.setPrototypeOf(nonplain,Object.create(Array.prototype));
  assert.equal(offlineExpenseProofTuple({...sample(),items:nonplain},nonce),null);
  const access=sample();Object.defineProperty(access,"amount_inr",{enumerable:true,get(){throw new Error("not data");}});
  assert.equal(offlineExpenseProofTuple(access,nonce),null);
  assert.equal(offlineExpenseProofTuple({...sample(),[Symbol("extra")]:1},nonce),null);
});
test("Python strip and private-ID parity: dotted/dotless I, Unicode whitespace, no literal normalization",()=>{
  for(const withheld of ["\u0085Paper","Paper\u0085","\u00a0Paper","Paper\u2003","Paper\u202f","Paper\u2029",
    "\u001cPaper","Paper\u001f","İBCDE1234Z","ıBCDE1234Z","కİBCDE१२३४Zक","KBCDE1234Z","ſBCDE1234Z"]){
    assert.equal(offlineExpenseProofTuple({...sample(),item:withheld},nonce),null,withheld);
    assert.equal(offlineExpenseProofTuple({...sample(),counterparty_label:withheld},nonce),null,withheld);
    assert.equal(offlineExpenseProofTuple({...sample(),items:[{item:withheld}]},nonce),null,withheld);
  }
  for(const literal of ["ordinary İstanbul","Dotless ı label","fullwidth ＡＢＣ","paper\u0085inside","De\u0301pot"]){
    const value=offlineExpenseProofTuple({...sample(),item:literal},nonce);assert.ok(value,literal);
    assert.equal(JSON.parse(value)[11],literal);
  }
});
test("proof is a fixed closed snapshot, every material dependency matters and malformed metadata cannot match",async()=>{
  await withCrypto(webcrypto,async()=>{
    const proof=await createOfflineExpenseProof(sample(),nonce);assert.ok(proof);
    for(const changed of [{owner_id:"00000000-0000-4000-8000-000000000004"},{operation_id:"ose1_00000000-0000-4000-8000-000000000005"},
      {action_id:"review_action_synthetic_02"},{expected_record_version:8},{amount_inr:"48.36"},
      {client_created_at:"2026-12-23T12:34:56.124Z"},{items:[{item:"आटा"},{item:"పిండి"}]},
      {item:"Different label"},{counterparty_label:"Other party"}]){
      assert.equal(await matchesOfflineExpenseProof({...sample(),...changed},proof),false);
    }
    for(const changed of [{scheme:"compiler-expense-v1"},{nonce:"bad"},{expected_proof:golden.toUpperCase()},{expected_proof:"0".repeat(64)},
      {extra:"not proof"}]){
      assert.equal(await matchesOfflineExpenseProof(sample(),{...proof,...changed}),false);
    }
    assert.equal(readOfflineExpenseProof(null),null);
  });
});
test("secure WebCrypto only; new purpose IDs are independent and immutable after issuance",async()=>{
  await withCrypto(webcrypto,async()=>{
    const issued=mintOfflineExpenseIdentity(sample().client_created_at);assert.ok(issued);
    assert.equal(isOfflineExpensePurposeId(issued.operation_id),true);
    assert.notEqual(issued.operation_id.slice(5),issued.nonce);
    assert.equal(issued.client_created_at,sample().client_created_at);
  });
  await withCrypto(undefined,async()=>{
    assert.equal(mintOfflineExpenseIdentity(sample().client_created_at),null);
    assert.equal(await createOfflineExpenseProof(sample(),nonce),null);
  });
  await withCrypto({randomUUID:()=>nonce,subtle:webcrypto.subtle},async()=>{
    assert.equal(mintOfflineExpenseIdentity(sample().client_created_at),null);
  });
  await withCrypto({subtle:{digest:async()=>{throw new Error("unavailable");}}},async()=>{
    assert.equal(await createOfflineExpenseProof(sample(),nonce),null);
  });
});
