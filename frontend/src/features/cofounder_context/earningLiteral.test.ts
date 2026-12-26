import {expect,test} from "vitest";
import {reviewEarningLiteral as review,confirmEarningLiteral as confirm} from "./earningLiteral";
test("A10 lexical explicit words are exact in Roman Telugu/Hindi and native mixed input, not an inferred meaning",()=>{
  for(const [text,locale,target] of [["naaku bag repair telusu","te","task"],["kapde का cover","hi","item"],["పని repair","en","task"]] as const){
    const p=review(text,locale,null,"whole",target)!;
    expect(p?.literal).toBe(text);expect(confirm(text,locale,null,p,target,false)).toBeNull();
    expect(confirm(text,locale,null,p,target,true)).toBe(text);
  }
  const raw="naaku bag repair పని telusu",words="bag repair పని",marker={start:raw.indexOf(words),end:raw.indexOf(words)+words.length};
  const p=review(raw,"te",marker,"marked","task")!;
  expect(p?.literal).toBe(words);expect(confirm(raw,"te",marker,p,"item",true)).toBeNull();
  expect(confirm(raw,"te",{...marker,start:marker.start+1},p,"task",true)).toBeNull();
  expect(confirm(raw.replace("bag","cap"),"te",marker,p,"task",true)).toBeNull();
});
test("A10 whole-source privacy and unsupported-task gate, complete phrase/word/grapheme bounds",()=>{
  for(const raw of ["repair bags phone: 9999999999","repair bags test@example.invalid","repair bags https://example.invalid",
      "repair bags " + "a".repeat(300),"repair bags; another task","\"repair bags\"","a".repeat(81),
      "  repair bags  ","repair bags\nsecond clause","12345"]){
    expect(review(raw,"en",null,"whole","task")).toBeNull();
  }
  const safeInterior="repair bags phone: 9999999999";
  expect(review(safeInterior,"en",{start:0,end:11},"marked","task")).toBeNull();
  expect(review("repair bags","en",{start:1,end:11},"marked","task")).toBeNull();
  expect(review("పని bags","te",{start:0,end:1},"marked","task")).toBeNull();
  expect(review("test","en",null,"marked","item")).toBeNull();
});
