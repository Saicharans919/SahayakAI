import { describe, expect, it } from "vitest";
import {parseSpokenAmount} from "../voice/amounts";
import {interpretUtterance} from "../voice/interpret";
import {readProfitGrossDraft} from "../features/cofounder_context/profit-inputs";

describe("exact Telugu money authority before any write",()=>{
 it.each(["౫,౦౦౦","ఐదు వేల రూపాయలు","aidu velu rupayalu"])( "keeps exact 5000 for %s",text=>{
  expect(parseSpokenAmount(text,"te")).toBe(5000);
 });
 it.each(["టీ అమ్మాను ౭౦౦ రూపాయలు","టీ అమ్మాను ఏడు వందల రూపాయలు","tea ammanu 700 rupayalu","ఈరోజు టీ అమ్మి ₹700 వచ్చాయి","ఈరోజు టీ అమ్మి ₹౭౦౦ వచ్చాయి","tea ammi 700 rupayalu vachayi"])( "recognizes exact 700 sale for %s",text=>{
  expect(interpretUtterance(text,{language:"te",hasActiveDraft:false})).toMatchObject({type:"create_entry",kind:"sale",amountInr:"700"});
 });
 it.each(["ఈరోజు పాలు 300, టీ పొడి 150 ఖర్చు అయ్యింది","పాలు మూడు వందలు, టీ పొడి రెండు వందలు ఖర్చు","paalu aidu vandalu rupayalu, tea podi rendu vandalu rupayalu kharchu","ఈరోజు పాలు, టీ పొడి, చక్కెర కోసం ₹300 ఖర్చు చేశాను"])( "routes list to independent server draft review: %s",text=>{
  expect(interpretUtterance(text,{language:"te",hasActiveDraft:false})).toMatchObject({type:"complex_draft",transcript:text});
 });
 it.each(["౫0౦౦","5,00","3.004","౫,0౦౦"])( "holds invalid original token: %s",text=>{
  expect(parseSpokenAmount(text,"te")).toBeNull();
  expect(interpretUtterance(text,{language:"te",hasActiveDraft:false})).toMatchObject({type:"review_required"});
 });
});

describe("conditional gross contribution is exact and never net",()=>{
 const draft={price:"౧౦",cost:"౪",units:"౮౦",hours:"",overhead:"",waste:""};
 it("computes exact ₹480 without treating any remaining unknown as zero",()=>{
  expect(readProfitGrossDraft(draft)).toBe(48000n);
  expect(readProfitGrossDraft({...draft,cost:""})).toBeNull();
  expect(readProfitGrossDraft({...draft,cost:"0"})).toBe(80000n);
  expect(readProfitGrossDraft({...draft,cost:"11"})).toBe(-8000n);
  expect(readProfitGrossDraft({...draft,cost:"౪0"})).toBeNull();
 });
});
