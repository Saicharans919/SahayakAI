import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import FounderLocalJourney from "../features/founder_local_journey";
import { focusedGuideCopy, focusedDiscoveryInquiryCopy } from "../features/founder_local_journey/focused-guide-copy";

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const element=(name:string)=>screen.getByTestId("local-founder-"+name);
const tap=(name:string)=>fireEvent.click(element(name));
const enter=(name:string,value:string)=>fireEvent.change(element(name),{target:{value}});

// Literal screen expectations, independent of the production copy object.
const cases=[
 {locale:"en",total:"₹600.00",gap:"₹100.00",smallerTotal:"₹470.00",offer:"Lunch boxes for office workers",unit:"lunch box",cost:"Cost to make or do one (₹), not the selling price",other:"Other costs for all items or jobs (₹), e.g. delivery",decision:"Check a smaller order or pause",need:"What you need to spend before the customer pays",smaller:"the old cost check no longer applies",daily:"Practise handling one fictional order",boundary:"No details carry over, no records are created and no money is moved",recordBoundary:"Practice never creates records"},
 {locale:"te",total:"₹600.00",gap:"₹100.00",smallerTotal:"₹470.00",offer:"ఆఫీసులో పని చేసేవాళ్లకు లంచ్ బాక్సులు",unit:"లంచ్ బాక్స్",cost:"ఒక్కటి చేసి ఇవ్వడానికి అయ్యే ఖర్చు (₹), అమ్మే ధర కాదు",other:"ఈసారి మొత్తం పనికి అయ్యే ఇతర ఖర్చులు (₹), ఉదా: రవాణా",decision:"ఈసారి తక్కువ చేసి లెక్క చూడండి లేదా ఆగండి",need:"కస్టమర్ డబ్బు ఇచ్చే ముందు మీరు పెట్టాల్సిన ఖర్చు",smaller:"పాత లెక్క ఇక వర్తించదు",daily:"ఒక ఆర్డర్‌ని ఊహించి చూసుకుందాం",boundary:"పాత వివరాలు రావు, ఖాతాలో రికార్డులు చేరవు, నిజంగా డబ్బు చేతులు మారదు",recordBoundary:"ఇక్కడ ఇచ్చిన వివరాలతో ఖాతాలో కొత్త లెక్కలు చేరవు"},
 {locale:"hi",total:"₹600.00",gap:"₹100.00",smallerTotal:"₹470.00",offer:"ऑफिस में काम करने वालों के लिए लंच बॉक्स",unit:"लंच बॉक्स",cost:"एक चीज़ बनाने या काम करने का खर्च (₹), बेचने की कीमत नहीं",other:"इस बार पूरे काम के दूसरे खर्च (₹), जैसे सामान पहुँचाने का खर्च",decision:"कम संख्या का हिसाब देखें या रुकें",need:"ग्राहक से पैसे मिलने से पहले आपको कितना खर्च करना होगा",smaller:"पुराना हिसाब अब लागू नहीं है",daily:"एक काल्पनिक ऑर्डर कैसे सँभालें",boundary:"पुराने जवाब आगे नहीं जाएँगे, कोई रिकॉर्ड नहीं बनेगा और असली पैसे नहीं जाएँगे",recordBoundary:"अभ्यास से कोई रिकॉर्ड नहीं बनेगा"}
] as const;
test.each(cases)("$locale: explains cost, smaller-order review and fresh fictional order without changing the arithmetic or data boundary", c=>{
 const network=vi.fn().mockRejectedValue(Error("No network"));vi.stubGlobal("fetch",network);
 const writes=vi.spyOn(Storage.prototype,"setItem");
 const owner=vi.fn(),records=vi.fn();
 render(<FounderLocalJourney adultConfirmed presentation="focused" initialLocale={c.locale} onOpenOwnerTask={owner} onOpenRecords={records} onExit={()=>{}}/>);
 tap("mode-critique");enter("offer",c.offer);tap("step-next");
 enter("unit",c.unit);enter("quantity","8");enter("availableMinutes","160");enter("minutesPerUnit","20");
 tap("step-next");enter("work","Hyderabad");tap("cash-estimate");tap("sell-same-as-work");
 expect(element("unitCost")).toHaveAccessibleName(c.cost);
 expect(element("fixedCost")).toHaveAccessibleName(c.other);
 enter("unitCost","65");enter("fixedCost","80");enter("businessCash","500");tap("terms-complete");tap("review-offer");
 const decision=element("focused-decision");
 expect(decision).toHaveTextContent(c.decision);expect(decision).toHaveTextContent(c.need);
 expect(decision).toHaveTextContent(c.total);expect(decision).toHaveTextContent(c.gap);
 tap("reduce");expect(element("reduced-review")).toHaveTextContent(c.smaller);
 expect(element("terms-partial")).toHaveAttribute("aria-pressed","true");
 tap("terms-complete");tap("review-offer");
 expect(element("focused-decision")).toHaveTextContent(c.smallerTotal);
 expect(element("daily-open")).toHaveAccessibleName(c.daily);tap("daily-open");
 expect(element("guided-continuation")).toHaveTextContent(c.boundary);
 tap("daily-confirm");expect(element("route")).toHaveAttribute("data-stage","offer");
 expect(element("route")).toHaveTextContent(c.recordBoundary);
 tap("private-one-order");expect(element("offer")).toHaveValue("");
 expect(network).not.toHaveBeenCalled();expect(writes).not.toHaveBeenCalled();expect(owner).not.toHaveBeenCalled();expect(records).not.toHaveBeenCalled();
});
test("focused copy retains EN/TE/HI key parity, including nested decisions and discovery",()=>{
 const structure=(v:unknown):unknown=>typeof v==="object"&&v!==null
   ? Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,value])=>[k,structure(value)]))
   : typeof v;
 for(const locale of ["te","hi"] as const){
  expect(structure(focusedGuideCopy(locale))).toEqual(structure(focusedGuideCopy("en")));
  expect(structure(focusedDiscoveryInquiryCopy(locale))).toEqual(structure(focusedDiscoveryInquiryCopy("en")));
 }
});
