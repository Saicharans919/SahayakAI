import { describe, expect, it } from "vitest";
import {parseSpokenAmount} from "../voice/amounts";
import {interpretUtterance} from "../voice/interpret";

describe("exact Telugu money authority before any write",()=>{
 it.each(["౫,౦౦౦","ఐదు వేల రూపాయలు","aidu velu rupayalu"])( "keeps exact 5000 for %s",text=>{
  expect(parseSpokenAmount(text,"te")).toBe(5000);
 });
 it.each(["టీ అమ్మాను ౭౦౦ రూపాయలు","టీ అమ్మాను ఏడు వందల రూపాయలు","tea ammanu 700 rupayalu"])( "recognizes exact 700 sale for %s",text=>{
  expect(interpretUtterance(text,{language:"te",hasActiveDraft:false})).toMatchObject({type:"create_entry",kind:"sale",amountInr:"700"});
 });
 it.each(["ఈరోజు పాలు 300, టీ పొడి 150 ఖర్చు అయ్యింది","పాలు మూడు వందలు, టీ పొడి రెండు వందలు ఖర్చు","paalu aidu vandalu rupayalu, tea podi rendu vandalu rupayalu kharchu"])( "routes list to independent server draft review: %s",text=>{
  expect(interpretUtterance(text,{language:"te",hasActiveDraft:false})).toMatchObject({type:"complex_draft",transcript:text});
 });
 it.each(["౫0౦౦","5,00","3.004","౫,0౦౦"])( "holds invalid original token: %s",text=>{
  expect(parseSpokenAmount(text,"te")).toBeNull();
  expect(interpretUtterance(text,{language:"te",hasActiveDraft:false})).toMatchObject({type:"review_required"});
 });
});
