import { expect,test } from "vitest";
import { compareWrittenTerms, type WrittenTerms } from "../features/f03_money/first-lot-settlement-math";
const p={upfront:10000,reserved:6000,shortfall:4000,day:"2028-02-29"};
const t:WrittenTerms={first:"50",later:"55",firstDay:p.day,laterDay:"2028-03-01",fees:"none",sameWrittenLot:true,exactlyTwo:true,samePool:true};
test.each([["en","50","55"],["te","౫౦","౫౫"],["hi","५०","५५"]] as const)("uses the single held pool exactly once, %s",(locale,first,later)=>{
 const r=compareWrittenTerms(p,{...t,first,later},locale);expect(r).toEqual({kind:"firstCovered",terms:{first:5000,later:5500,total:10500,firstDay:p.day,laterDay:t.laterDay,priorUpfront:10000},leftForSecond:1000,laterGap:4500});
});
test.each([["60","0.01",0,1],["59.99","0.02",1,1],["0","60",6000,0],["50","9.99",1000,0]] as const)("boundary D1=%s D2=%s",(first,later,leftForSecond,laterGap)=>{
 expect(compareWrittenTerms(p,{...t,first,later},"en")).toMatchObject({kind:"firstCovered",leftForSecond,laterGap});
});
test("first due itself short: cumulative through later only",()=>{
 const r=compareWrittenTerms(p,{...t,first:"60.01",later:"40"},"en");expect(r).toMatchObject({kind:"firstShort",firstGap:1,throughLaterGap:4001});expect(r).not.toHaveProperty("laterGap");
});
test("mixed pool, unchanged written terms only; no cash projection",()=>{
 const r=compareWrittenTerms(p,{...t,samePool:false},"en");expect(r).toMatchObject({kind:"terms",terms:{total:10500}});expect(r).not.toHaveProperty("laterGap");expect(r).not.toHaveProperty("leftForSecond");
});
test.each([["firstDay","2028-02-28","dates"],["laterDay",p.day,"dates"],["laterDay","2028-02-30","dates"],["laterDay","2027-10-01","dates"],
 ["laterDay","","dates"],["first","","amounts"],["later","0.001","amounts"],["first","1e3","amounts"],["later","-1","amounts"],["first","1000000","amounts"],
 ["fees","unknown","fees"],["fees","including-some","fees"],["sameWrittenLot",false,"scope"],["exactlyTwo",false,"scope"]] as const)("withhold if %s=%s",(key,value,kind)=>{
 expect(compareWrittenTerms(p,{...t,[key]:value},"en")).toEqual({kind});
});
test.each([["reserved",10000],["shortfall",0],["day","2027-02-29"],["upfront",Infinity],["reserved",0.5]] as const)("missing accepted cash shortage %s", (key,val)=>{
 expect(compareWrittenTerms({...p,[key]:val},t,"en")).toEqual({kind:"stale"});
});
