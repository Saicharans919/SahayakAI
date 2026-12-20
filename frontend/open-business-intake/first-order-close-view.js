/* Optional in-memory presentation. Load the trusted first-order close core before
 * this script, then explicitly mount:
 * OpenBusinessFirstOrderCloseView.mount(element, {fictional:true, language:"te"}).
 * No founder state/callbacks are accepted. A host must destroy on scope change. */
(function install(root, create) {
  const api = create(root.OpenBusinessFirstOrderClose);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessFirstOrderCloseView = api;
})(globalThis, function createView(engine) {
  "use strict";
  const F = Object.freeze;
  const languages = ["te","hi","en"];
  const fixtures = {
    "pending_unpaid": { fulfillment:"pending", status:"unknown", reason:"order_still_pending", next:"leave_unrecorded" },
    "cancelled_unpaid": { fulfillment:"cancelled", status:"unknown", reason:"order_cancelled", next:"leave_unrecorded" },
    "split_terms_mismatch": { fulfillment:"fulfilled", status:"unknown", reason:"tender_does_not_match_order", next:"review_fictional_tender" },
    "split_count_unknown": { fulfillment:"fulfilled", status:"unknown", reason:"cash_not_counted", next:"count_physical_cash", count:null, diff:null },
    "split_count_zero": { fulfillment:"fulfilled", status:"discrepancy", reason:"physical_cash_short", next:"recount_physical_cash", count:0, diff:-4000 },
    "split_count_short": { fulfillment:"fulfilled", status:"discrepancy", reason:"physical_cash_short", next:"recount_physical_cash", count:3500, diff:-500 },
    "split_count_matches": { fulfillment:"fulfilled", status:"match", reason:"physical_cash_matches", next:null, count:4000, diff:0 },
  };
  const mounts = new WeakMap();
  const copy = {
    title: ["ఒక ఊహా ఆర్డర్‌ను ముగించే సాధన", "एक काल्पनिक ऑर्डर पूरा करने का अभ्यास", "Practise closing one made-up order"],
    boundary: ["ఇది ఊహా ఉదాహరణ. నిజంగా ఆర్డర్ ఇవ్వలేదు, డబ్బు చెల్లించలేదు, ఏదీ నమోదు కాలేదు.", "यह काल्पनिक उदाहरण है। कोई असली ऑर्डर, भुगतान या हिसाब दर्ज नहीं हुआ।", "Fictional practice only. No real order, payment or record."],
    choose: ["ఒకటి ఎంచుకోండి", "एक चुनें", "Choose one"],
    sample: ["సాధన ఉదాహరణ", "अभ्यास का नमूना", "Practice example"],
    sample_order: ["10 వస్తువులు, మొత్తం ₹100", "10 सामान, कुल ₹100", "10 items, ₹100 for the whole order"],
    shortOrder: ["10 వస్తువులు", "10 सामान", "10 items"],
    use: ["ఈ ఉదాహరణతో మొదలుపెట్టండి", "इस नमूने से शुरू करें", "Use this example"],
    terms: ["10 వస్తువులకూ కలిపి ₹100. ఒక్క వస్తువుకు ₹100 కాదు. సరుకు అందిన ఉదాహరణలో మొదట పెట్టెలో నగదు లేదు.", "सभी 10 सामानों का कुल ₹100 है, एक का ₹100 नहीं। सामान मिलने वाले नमूने में गल्ला शुरू में खाली था।", "₹100 is for all 10 items, not for each item. In the handed-over example, the cash box starts empty."],
    handover: ["సరుకు కొనేవాళ్లకు అందిందా?", "क्या सामान ग्राहक को मिला?", "Did the buyer receive the order?"],
    pending: ["ఇంకా అందలేదు", "अभी नहीं मिला", "Not handed over"],
    cancelled: ["ముందే రద్దయింది", "पहले रद्द हुआ", "Cancelled first"],
    fulfilled: ["అందింది", "सामान मिला", "Handed over"],
    split: ["ఈ ఉదాహరణలో డబ్బు ఎలా వచ్చిందో ఎంచుకోండి", "नमूने में भुगतान कैसे मिला?", "Which payment split is written in the sample?"],
    split_valid: ["₹40 + ₹30 + ₹30", "₹40 + ₹30 + ₹30", "₹40 + ₹30 + ₹30"],
    split_mismatch: ["లెక్క సరిపోలేదు", "हिसाब नहीं मिला", "Parts don’t add up"],
    splitTerms: ["సరిపోయే ఉదాహరణ: ₹40 నగదు, ₹30 డిజిటల్‌గా, ₹30 ఇంకా రావాలి.", "मेल खाने वाला नमूना: ₹40 नकद, ₹30 डिजिटल और ₹30 बाकी।", "Matching example: ₹40 cash, ₹30 digital, ₹30 still unpaid."],
    count: ["ఉదాహరణలో పెట్టెలో లెక్కించిన నగదు", "नमूने में गल्ले में गिना गया नकद", "Physical cash counted in this sample"],
    count_blank: ["లెక్కించలేదు", "गिना नहीं", "Not counted"],
    count_zero: ["₹0", "₹0", "₹0"],
    count_short: ["₹35", "₹35", "₹35"],
    count_matches: ["₹40", "₹40", "₹40"],
    review: ["సాధన ఫలితం చూడండి", "अभ्यास का नतीजा देखें", "Review this sample"],
    result: ["ఈ ఉదాహరణలో ఏమైంది?", "इस नमूने में क्या हुआ?", "What happened in this sample?"],
    pending_note: ["సరుకు ఇంకా అందలేదు. అమ్మకం లేదా అందిన డబ్బు చూపించలేదు.", "सामान अभी नहीं दिया गया। बिक्री या मिला हुआ पैसा नहीं दिखाया गया है।", "Not handed over: no sale or receipt shown."],
    cancelled_note: ["సరుకు అందకముందే రద్దయింది. అమ్మకం లేదా అందిన డబ్బు చూపించలేదు.", "सामान देने से पहले रद्द हुआ। बिक्री या मिला हुआ पैसा नहीं दिखाया गया है।", "Cancelled before handover: no sale or receipt shown."],
    tender_note: ["సరుకు అందినట్టు ఉంది. కానీ రాసిన డబ్బు భాగాలు ఆర్డర్ మొత్తానికి సరిపోలేదు.", "सामान दिया गया है, पर भुगतान के लिखे हिस्से ऑर्डर के कुल से नहीं मिलते।", "Handed over in the sample, but the payment parts do not match the order total."],
    sale: ["అందించిన ఆర్డర్ మొత్తం", "दिए गए ऑर्डर का कुल", "Handed-over order total"],
    received: ["అందిన డబ్బు మొత్తం", "कुल मिला पैसा", "Total received"],
    cash: ["నగదుగా అందింది", "नकद मिला", "Cash received"],
    digital: ["డిజిటల్‌గా అందింది", "डिजिटल भुगतान मिला", "Digital received"],
    unpaid: ["ఇంకా రావాల్సింది", "अभी बाकी", "Still unpaid"],
    expected: ["పెట్టెలో ఉండాల్సిన నగదు", "गल्ले में होना चाहिए", "Expected physical cash"],
    counted: ["లెక్కించిన నగదు", "गिना गया नकद", "Counted physical cash"],
    difference: ["లెక్కలో తేడా", "गिनती में फ़र्क", "Count difference"],
    unknown: ["ఇంకా తెలియదు", "अभी पता नहीं", "Unknown"],
    nextHeading: ["ఇప్పుడు ఒక్కటి చూడండి", "अब एक बात देखें", "One thing to check next"],
    nextHandover: ["సరుకు నిజంగా అందిందో లేదో ముందుగా చూడండి. అమ్మినట్టు అనుకోకండి.", "पहले सामान देने की बात पक्की करें। उसे बिक्री न मानें।", "Check handover first. Don’t assume it was a sale."],
    nextCancelled: ["ఆర్డర్ రద్దయితే దాన్ని అమ్మకంగా లెక్కించకండి.", "रद्द ऑर्डर को बिक्री में न गिनें।", "Leave the cancelled order out. Don’t count a sale."],
    nextSplit: ["నగదు, డిజిటల్‌గా అందిన డబ్బు, ఇంకా రావాల్సింది కలిపితే ఆర్డర్ మొత్తం వస్తుందో చూడండి.", "देखें कि नकद, डिजिटल और बाकी रकम जोड़ने पर ऑर्डर का कुल बनता है या नहीं।", "Check the written cash, digital and unpaid parts against the agreed total."],
    nextCount: ["పెట్టెలోని నగదును విడిగా లెక్కించండి. డిజిటల్‌గా వచ్చినదీ, ఇంకా రానిదీ అందులో కలపకండి.", "गल्ले का नकद अलग से गिनें। डिजिटल और बाकी रकम इसमें न जोड़ें।", "Count physical cash separately. Don’t include digital money or unpaid amounts."],
    nextRecount: ["పెట్టెలోని నగదును మళ్లీ లెక్కించండి. తేడా పోవాలని కొత్త అమ్మకం కలపకండి.", "गल्ले का नकद फिर गिनें। फ़र्क मिटाने के लिए कोई बिक्री न जोड़ें।", "Recount the cash box before assuming any reason. Don’t add a sale to balance it."],
    noNext: ["ఉండాల్సిన నగదూ, లెక్కించిన నగదూ సరిపోయాయి. ఏదీ నమోదు కాలేదు.", "गिना गया नकद और होना चाहिए वाला नकद मिला। कुछ दर्ज नहीं हुआ।", "Expected and counted cash match. Nothing was recorded."],
    unavailable: ["ఈ ఉదాహరణ ఫలితం కనిపించలేదు. ఏదీ నమోదు కాలేదు.", "इस नमूने का नतीजा नहीं खुला। कुछ दर्ज नहीं हुआ।", "The sample could not be reviewed. Nothing was recorded."],
    changed: ["ఎంపిక మారింది. కొత్త ఫలితం కోసం మళ్లీ చూడండి.", "चुनाव बदल गया। नया नतीजा फिर देखें।", "A choice changed. Review again for a fresh result."],
    back: ["ఉదాహరణ ఎంపికకు తిరిగి వెళ్లండి", "नमूना चुनने पर वापस जाएँ", "Back to the example choice"],
    clear: ["సాధన తీసేయండి", "अभ्यास साफ़ करें", "Clear practice"],
    cleared: ["సాధన తీసేశాం. ఏదీ నమోదు కాలేదు.", "अभ्यास साफ़ हुआ। कुछ दर्ज नहीं हुआ।", "Practice cleared. Nothing was recorded."],
  };
  const selection = {
    sample:{ label:"sample", values:["sample_order"] },
    handover:{ label:"handover", values:["pending","cancelled","fulfilled"] },
    split:{ label:"split", values:["split_valid","split_mismatch"] },
    count:{ label:"count", values:["count_zero","count_short","count_matches"], blank:"count_blank" },
  };
  const fresh = () => ({sample:"",handover:"",split:"",count:""});
  const variant = value => {
    const key = typeof value === "string" ? value.toLowerCase().split("-")[0] : "";
    return languages.includes(key) ? key : "te";
  };

  function fixtureOf(values){
    if (values.sample !== "sample_order") return null;
    if (values.handover === "pending" || values.handover === "cancelled") return values.handover + "_unpaid";
    if (values.handover !== "fulfilled") return null;
    if (values.split === "split_mismatch") return "split_terms_mismatch";
    if (values.split !== "split_valid") return null;
    return values.count === "count_zero" ? "split_count_zero"
      : values.count === "count_short" ? "split_count_short"
      : values.count === "count_matches" ? "split_count_matches" : "split_count_unknown";
  }

  function accepted(raw,id){
    const expected = fixtures[id];
    if (!expected || !raw || raw.fictional !== true || raw.evidenceState !== "not_verified" ||
        raw.fixtureId !== id || raw.fulfillment !== expected.fulfillment ||
        raw.status !== expected.status || raw.reason !== expected.reason || raw.nextCheck !== expected.next) return false;
    const terms = raw.sampleTerms, tender = raw.tender;
    if (terms?.quantity !== 10 || terms.orderTotalPaise !== 10000) return false;
    if (!Object.hasOwn(expected,"count")){
      return tender === null && raw.differencePaise === null;
    }
    return raw.openingCashPaise === 0 && tender?.cashPaise === 4000 &&
      tender.digitalPaise === 3000 && tender.unpaidPaise === 3000 &&
      raw.expectedCashPaise === 4000 && raw.countedCashPaise === expected.count &&
      raw.differencePaise === expected.diff;
  }

  function money(paise){
    // A received sum is exact integer arithmetic. Display no values from an
    // unaccepted fixture; negatives are only fictional cash count differences.
    if (!Number.isSafeInteger(paise)) return null;
    const cents = Math.abs(paise), whole = Math.floor(cents / 100), fraction = cents % 100;
    return (paise < 0 ? "−" : "") + "₹" + whole + (fraction ? "." + String(fraction).padStart(2,"0") : "");
  }

  function mount(node,options={}){
    if (!node || node.nodeType!==1 || !node.ownerDocument) throw new TypeError("Order practice needs a DOM element");
    mounts.get(node)?.destroy();
    const doc=node.ownerDocument, win=doc.defaultView;
    const active=options?.fictional===true && typeof engine?.review==="function" &&
      Object.keys(fixtures).every(id=>engine.fixtureIds?.includes(id));
    let language=variant(options?.language), values=fresh(), started=false, closed=false, message="";
    let controls, rows, notice, result, go, reviewButton, card=null;
    const tr=key=>copy[key][languages.indexOf(language)];
    function el(tag,text=null,attrs={}){
      const out=doc.createElement(tag);
      for(const [key,val] of Object.entries(attrs)) out.setAttribute(key,val);
      if(text!==null) out.textContent=text;
      return out;
    }
    function select(key){
      const {label,values:choices,blank="choose"}=selection[key];
      const input=el("select",null,{"data-first-order-field":key,autocomplete:"off"});
      for(const val of ["",...choices]){
        const option=el("option",tr(val==="sample_order"?"shortOrder":val || blank),{value:val});
        option.selected=val===values[key];
        input.append(option);
      }
      controls[key]=input;
      const observe=()=>{if(!closed && controls[key]===input) change(key,input.value);};
      input.addEventListener("input",observe);
      input.addEventListener("change",observe);
      const row=el("p"), lab=el("label");
      lab.append(el("span",tr(label)),el("br"),input);
      row.append(lab);
      if(key==="split")row.append(el("br"),el("small",tr("splitTerms")));
      rows[key]=row;
      return row;
    }
    function button(label,key,run){
      const out=el("button",tr(label),{type:"button","data-first-order-action":key});
      out.addEventListener("click",()=>{if(!closed && node.contains(out))run();});
      return out;
    }
    function change(key,value){
      const next=selection[key].values.includes(value)?value:"";
      if(values[key]===next)return;
      values[key]=next;
      if(key==="handover"){values.split="";controls.split.value="";}
      if(key==="handover" || key==="split"){values.count="";controls.count.value="";}
      if(card) drop("changed");
      enable();
    }
    function enable(){
      if(!started){go.disabled=values.sample!=="sample_order";return;}
      rows.split.hidden=values.handover!=="fulfilled";
      rows.count.hidden=values.handover!=="fulfilled" || values.split!=="split_valid";
      reviewButton.disabled=fixtureOf(values)===null;
    }
    function drop(status){
      card=null;
      message=status;
      paint();
    }
    function begin(){
      change("sample",controls.sample.value);
      if(values.sample!=="sample_order")return;
      started=true;
      message="";
      render();
      node.querySelector('[data-first-order-focus="scenario"]')?.focus();
    }
    function review(){
      // Read the current choice through a closed enum even if a DOM event was missed.
      for(const key of ["handover","split","count"]) change(key,controls[key].value);
      const id=fixtureOf(values);
      if(id===null)return;
      try{
        const answer=engine.review({fictional:true,selected:true,fixtureId:id});
        if(!accepted(answer,id)){drop("unavailable");return;}
        card=answer;
        message="";
        paint(true);
      }catch{drop("unavailable");}
    }
    function reset(focus,msg="cleared"){
      if(closed || !active)return;
      values=fresh();
      started=false;
      message=msg;
      card=null;
      render();
      if(focus)controls.sample.focus();
    }
    function paint(focus=false){
      if(!result)return;
      result.replaceChildren();
      result.hidden=!card;
      result.removeAttribute("data-first-order-status");
      notice.textContent=message?tr(message):"";
      if(!card)return;
      result.setAttribute("data-first-order-status",card.status);
      const head=el("h3",tr("result"),{tabindex:"-1","data-first-order-focus":"result"});
      result.append(head);
      let next=null;
      switch(card.reason){
        case "order_still_pending": result.append(el("p",tr("pending_note")));next="nextHandover";break;
        case "order_cancelled": result.append(el("p",tr("cancelled_note")));next="nextCancelled";break;
        case "tender_does_not_match_order": result.append(el("p",tr("tender_note")));next="nextSplit";break;
        default: {
          const amounts=el("dl");
          const total=card.tender.cashPaise+card.tender.digitalPaise;
          for(const [key,value] of [
            ["sale",card.sampleTerms.orderTotalPaise],["received",total],
            ["cash",card.tender.cashPaise],["digital",card.tender.digitalPaise],
            ["unpaid",card.tender.unpaidPaise],["expected",card.expectedCashPaise],
            ["counted",card.countedCashPaise],["difference",card.differencePaise],
          ]){
            amounts.append(el("dt",tr(key)),el("dd",money(value)??tr("unknown"),{
              "data-first-order-amount":key,"data-amount-state":value===null?"unknown":"fictional",
            }));
          }
          result.append(amounts);
          if(card.reason==="cash_not_counted")next="nextCount";
          else if(card.reason==="physical_cash_short")next="nextRecount";
          else result.append(el("p",tr("noNext")));
        }
      }
      if(next)result.append(el("h4",tr("nextHeading")),el("p",tr(next),{"data-first-order-next":card.nextCheck}));
      result.append(button("back","back",()=>reset(true,"cleared")));
      if(focus)head.focus();
    }
    function render(){
      if(closed)return;
      node.hidden=!active;
      node.replaceChildren();
      if(!active)return;
      controls=Object.create(null);
      rows=Object.create(null);
      const section=el("section",null,{class:"surface",lang:language,"data-first-order-view":started?"scenario":"sample"});
      section.append(el("h2",tr("title"),{tabindex:"-1","data-first-order-focus":"title"}),el("p",tr("boundary")));
      const form=el("form",null,{autocomplete:"off","data-first-order-form":started?"scenario":"sample"});
      const heading=started?el("h3",tr("sample_order"),{tabindex:"-1","data-first-order-focus":"scenario"}):null;
      const action=el("button",tr(started?"review":"use"),{type:"submit","data-first-order-action":started?"review":"use"});
      if(started){
        reviewButton=action;
        section.append(heading,el("p",tr("terms")));
        form.append(select("handover"),select("split"),select("count"));
      }else{
        go=action;
        form.append(select("sample"));
      }
      form.addEventListener("submit",event=>{
        event.preventDefault();
        if(!closed && node.contains(form)){
          if(started)review();else begin();
        }
      });
      form.append(action);
      notice=el("p",null,{role:"status","data-first-order-notice":""});
      result=el("article",null,{"data-first-order-result":"not_verified"});
      section.append(form,notice,result,button("clear","clear",()=>reset(true)));
      node.replaceChildren(section);
      enable();
      paint();
    }
    function whenHidden(){if(doc.hidden)reset(false,"");}
    function whenLeaving(){reset(false,"");}
    function whenRestored(event){if(event.persisted)reset(false,"");}
    function destroy(){
      if(closed)return;
      closed=true;values=null;card=null;controls=null;rows=null;result=null;notice=null;
      node.replaceChildren();node.hidden=true;
      mounts.delete(node);
      if(active){
        doc.removeEventListener("visibilitychange",whenHidden);
        win?.removeEventListener("pagehide",whenLeaving);
        win?.removeEventListener("pageshow",whenRestored);
        win?.removeEventListener("popstate",whenLeaving);
      }
    }
    const api=F({
      clear(){reset(true);}, destroy,
      setLanguage(value){
        if(closed)return;
        const focus=node.contains(doc.activeElement)?doc.activeElement:null;
        const field=focus?.getAttribute("data-first-order-field");
        const action=focus?.getAttribute("data-first-order-action");
        const heading=focus?.getAttribute("data-first-order-focus");
        language=variant(value);
        render();
        if(Object.hasOwn(selection,field))controls?.[field]?.focus();
        else if(["use","review","back","clear"].includes(action))
          node.querySelector('[data-first-order-action="'+action+'"]')?.focus();
        else if(["title","scenario","result"].includes(heading))
          node.querySelector('[data-first-order-focus="'+heading+'"]')?.focus();
      },
    });
    mounts.set(node,api);
    if(active){
      doc.addEventListener("visibilitychange",whenHidden);
      win?.addEventListener("pagehide",whenLeaving);
      win?.addEventListener("pageshow",whenRestored);
      win?.addEventListener("popstate",whenLeaving);
    }
    render();
    return api;
  }
  return F({mount});
});
