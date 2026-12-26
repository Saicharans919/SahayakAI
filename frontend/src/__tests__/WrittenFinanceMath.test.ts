import {expect,test} from "vitest";
import {blankQuote,reviewWrittenFinance,type QuoteDraft} from "../features/f05_support/written-finance-math";
const d:QuoteDraft={...blankQuote(),net:"9500",payDay:"2027-03-01",instalment:"1000",count:"10",first:"2027-04-01",last:"2028-01-01",fee:"separate",feeAmount:"200",feeDay:"2027-02-28",final:"none",fixed:true};
test("regular + a genuinely separate fee = 10200 due, 700 above 9500 net; fee comes first",()=>{
 expect(reviewWrittenFinance(d,"en")).toMatchObject({kind:"quote",installmentSum:1000000,total:1020000,aboveNet:70000,prePayoutFee:true,fee:{amount:20000,day:"2027-02-28"}});
});
test.each([["hi","९५००","१०००","१०","२००"],["te","౯౫౦౦","౧౦౦౦","౧౦","౨౦౦"]] as const)("exact %s digits",(l,net,instalment,count,feeAmount)=>expect(reviewWrittenFinance({...d,net,instalment,count,feeAmount},l)).toMatchObject({kind:"quote",total:1020000,aboveNet:70000}));
test.each(["deducted","included","none"] as const)("no double counting for fee: %s",fee=>{
 const q={...d,fee,feeAmount:"",feeDay:""};expect(reviewWrittenFinance(q,"en")).toMatchObject({kind:"quote",total:1000000,aboveNet:50000});
 expect(reviewWrittenFinance({...q,feeAmount:"200"},"en")).toEqual({kind:"hold",question:"feeDetails"});
});
test("explicit zero net and regular payment differ from missing; positive one paisa excess",()=>{
 const q={...d,net:"0",instalment:"0",count:"1",first:d.last,feeAmount:"0.01"};expect(reviewWrittenFinance(q,"en")).toMatchObject({kind:"quote",total:1,aboveNet:1});
 expect(reviewWrittenFinance({...q,net:""},"en")).toEqual({kind:"hold",question:"net"});
 expect(reviewWrittenFinance({...q,instalment:""},"en")).toEqual({kind:"hold",question:"schedule"});
});
test("no implied subsidy for total lower than net; quoted zero difference reported as zero",()=>{
 expect(reviewWrittenFinance({...d,net:"10200.01"},"en")).toMatchObject({kind:"quote",aboveNet:null});
 expect(reviewWrittenFinance({...d,net:"10200"},"en")).toMatchObject({kind:"quote",aboveNet:0});
});
test.each([["net","-1","net"],["net","12.345","net"],["payDay","2027-02-29","net"],["count","0","schedule"],["count","501","schedule"],["count","1.5","schedule"],["first",d.last,"schedule"],["last","2027-03-01","schedule"],["fee","unknown","fee"],["feeAmount","","feeDetails"],["feeDay","2027-13-20","feeDetails"],["final","unknown","final"],["final","separate","finalDetails"],["fixed",false,"fixed"]] as const)("unresolved: %s %s",(key,value,question)=>expect(reviewWrittenFinance({...d,[key]:value},"en")).toEqual({kind:"hold",question}));
test("positive separate final payment only once after the last regular date; ambiguous duplicate holds",()=>{
 const q={...d,final:"separate" as const,finalAmount:"250",finalDay:"2028-01-01",distinct:true};expect(reviewWrittenFinance(q,"en")).toMatchObject({kind:"quote",total:1045000,aboveNet:95000});
 expect(reviewWrittenFinance({...q,finalDay:"2027-12-31"},"en")).toMatchObject({kind:"hold",question:"finalDetails"});
 expect(reviewWrittenFinance({...q,distinct:false},"en")).toMatchObject({kind:"hold",question:"duplicate"});
 expect(reviewWrittenFinance({...q,feeDay:q.finalDay,feeAmount:q.finalAmount},"en")).toMatchObject({kind:"hold",question:"duplicate"});
});
