import {describe,it,expect} from "vitest";
import {issueReceiptBasis,projectReceipt,type ReceiptRelation,type ReceiptBasis} from "./receiptReconciliation";

const row=()=>({id:"sale-a",original:50_000,settled:12_000,due:38_000});
const make=()=>issueReceiptBasis(row(),()=>true)!;
const read=(b:ReceiptBasis,relation:ReceiptRelation,amountPaise:number|null)=>projectReceipt(b,{basis:b,relation,amountPaise});
describe("receivable review uses the explicit relationship to the displayed balance, not coincident money values",()=>{
  it.each<[ReceiptRelation,number,number,number]>([
    ["already_reflected",12_000,0,38_000],["already_reflected",1,0,38_000],
    ["new_excluded",12_000,12_000,26_000],["total_received_to_date",12_000,0,38_000],
    ["total_received_to_date",15_000,3_000,35_000],["total_received_to_date",50_000,38_000,0],
    ["new_excluded",38_000,38_000,0],["new_excluded",37_999,37_999,1],["new_excluded",0,0,38_000]
  ])("%s %i contributes %i, leaves %i",(relation,p,delta,left)=>{
    expect(read(make(),relation,p)).toEqual({kind:"conditional",relation,statedPaise:p,additionalPaise:delta,remainingPaise:left});
  });
  it.each<[ReceiptRelation,number|null,string]>([
    ["unknown",12_000,"unknown_basis"],["unknown",null,"unknown_basis"],
    ["total_received_to_date",11_999,"below_recorded"],["total_received_to_date",0,"below_recorded"],
    ["total_received_to_date",50_001,"above_bound"],["already_reflected",12_001,"above_bound"],
    ["new_excluded",38_001,"above_bound"],["new_excluded",null,"enter_amount"],
    ["new_excluded",0.5,"enter_amount"],["new_excluded",-1,"enter_amount"],["new_excluded",NaN,"enter_amount"]
  ])("%s %s holds %s",(relation,v,reason)=>expect(read(make(),relation,v)).toEqual({kind:"hold",reason}));
  it("rejects two current same-looking records or refreshes and unissued structural copies",()=>{
    const old=make(), current=make();
    expect(projectReceipt(current,{basis:old,relation:"new_excluded",amountPaise:1})).toEqual({kind:"hold",reason:"check_record"});
    expect(read({...current},"new_excluded",1)).toEqual({kind:"hold",reason:"check_record"});
  });
  it("source has no customer or receipt identifier and changing the recorded figures retires the original review",()=>{
    const r=row(), b=issueReceiptBasis(r,()=>true)!;expect(Object.keys(b)).toEqual(["kind"]);
    r.settled++;r.due--; expect(read(b,"new_excluded",1)).toEqual({kind:"hold",reason:"check_record"});
    r.settled--;r.due++; expect(read(b,"new_excluded",1)).toEqual({kind:"hold",reason:"check_record"});
  });
  it("retired owner/read never activates after a sampled change back",()=>{
    let live=true;const b=issueReceiptBasis(row(),()=>live)!;live=false;
    expect(read(b,"already_reflected",1).kind).toBe("hold");live=true;
    expect(read(b,"already_reflected",1).kind).toBe("hold");
  });
  it("requires coherent source, even for an unknown or already-reflected answer",()=>{
    for(const bug of [{due:null},{original:50_001},{settled:12_001},{id:""},{due:Infinity}]){
      expect(issueReceiptBasis({...row(),...bug},()=>true)).toBeNull();
    }
    expect(issueReceiptBasis(row(),()=>false)).toBeNull();
    expect(projectReceipt(null,{basis:null,relation:"already_reflected",amountPaise:10}).kind).toBe("hold");
  });
  it("two equal numerical amounts may have distinct bases; never use created_at as a watermark",()=>{
    const r={...row(),created_at:"2000-01-01",date:"2999-01-01"};const b=issueReceiptBasis(r,()=>true)!;
    expect(read(b,"new_excluded",12_000)).not.toEqual(read(b,"already_reflected",12_000));
    expect(read(b,"unknown",12_000)).toEqual({kind:"hold",reason:"unknown_basis"});
  });
});
