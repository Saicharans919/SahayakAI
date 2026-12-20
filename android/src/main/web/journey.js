/* Offline adult rehearsal. Rendering uses textContent; action scope is local
   page state only. This entry has no storage, service worker or native bridge. */
"use strict";
(() => {
  const messages = {
    brand:["సహాయక్ · సాధన", "सहायक · अभ्यास", "Sahayak · Practice"],
    sample:["కల్పిత ఉదాహరణ · ఈ ఫోన్‌లో మాత్రమే", "काल्पनिक उदाहरण · सिर्फ़ इस फ़ोन पर", "Fictional example · On this phone only"],
    hide:["మొత్తాలు దాచు","राशि छिपाएँ","Hide amounts"],show:["మొత్తాలు చూపించు","राशि दिखाएँ","Show amounts"],
    title:["ఇంటి ఇడ్లీ వ్యాపారం","घर से इडली का काम","Idlis from home"],
    start:["కుటుంబం కోసం కొంత పక్కన పెట్టి, మిగిలిన డబ్బుతో చిన్నగా మొదలుపెడదాం.","घर के लिए कुछ पैसा अलग रखकर छोटे स्तर पर शुरुआत करें।","Set aside money for home, then see what is left for a small trial."],
    total:["మొత్తం డబ్బు","कुल रकम","Money in hand"], reserve:["ఇంటి కోసం","घर के लिए अलग","Set aside for home"],
    available:["వ్యాపారానికి మిగిలింది","काम के लिए बची रकम","Available for the business"],change:["ఇంటి కోసం ఇంకా ఎక్కువ పక్కన పెట్టు","घर के लिए और अलग रखें","Set more aside for home"],
    original:["మొదటి విభజనకు తిరిగి వెళ్లు","पहला बँटवारा वापस लें","Restore the first split"],
    region:["నా ప్రాంతం చూడండి","इलाका देखें","Check the area"],regionHeading:["ఏ ప్రాంతం?","कौन-सा इलाका?","Which area?"],
    pin:["తపాలా నంబరు","पिन कोड","Postal PIN"],uncertain:["పిన్ ఒక్కటే జిల్లాను లేదా పథకం అర్హతను నిర్ధారించదు.","सिर्फ़ पिन कोड से ज़िला या योजना की पात्रता तय नहीं होती।","A PIN alone does not establish district or scheme eligibility."],
    confirmed:["నమూనా ప్రాంతం సరైందని ఎంచుకోండి","उदाहरण वाला इलाका चुनें","Choose the example area"],
    unknown:["తెలియదు · అడిగే మాటలు చూడు","पक्का नहीं · पूछने के शब्द देखें","Not sure · See what to ask"],
    office:["కౌంటరులో ఏమి అడగాలి?","काउंटर पर क्या पूछें?","What can I ask at the counter?"],
    rehearsal:["నమూనా మాత్రమే. ఆఫీస్ చిరునామా, ఫోన్, సమయం ప్రత్యక్షంగా తనిఖీ కాలేదు. ఇక్కడి నుంచి కాల్ లేదా దరఖాస్తు వెళ్లదు.","यह सिर्फ़ अभ्यास है। दफ़्तर का पता, फ़ोन या समय अभी सत्यापित नहीं है। यहाँ से कॉल या आवेदन नहीं जाता।","Practice only. Address, phone and hours are not live-verified. No call or application is made."],
    showbill:["నమూనా బిల్లు చూడు","नमूना बिल देखें","Review the sample bill"],
    receipt:["కొనడానికి ముందు","ख़रीदने से पहले","Before buying"],
    sum:["మొత్తం బిల్లు","बिल का कुल","Bill total"], gap:["ఇంకా కావాల్సిన డబ్బు","रकम की कमी","Over budget by"],
    stop:["బిల్లు బడ్జెట్‌కి మించి ఉంది. ఇది కొనుగోలు కాదు. చౌకైన మార్గం గురించి అడగండి.","बिल बजट से ज़्यादा है। यह खरीद नहीं है। कम खर्च वाला विकल्प पूछें।","This bill exceeds the available budget. Nothing has been bought. Ask for a lower-cost option."],
    cancel:["రద్దు చేయి · ఏదీ సేవ్ కాదు","रद्द करें · कुछ सेव नहीं होगा","Cancel · Save nothing"],
    done:["రద్దయింది","रद्द कर दिया","Cancelled"], nothing:["డబ్బు చెల్లించలేదు. అప్పు, అమ్మకం లేదా ఖర్చు నమోదు కాలేదు.","न भुगतान हुआ, न उधार, बिक्री या खर्च दर्ज हुआ।","No payment, debt, sale or expense was recorded."],
    retry:["కొత్త నమూనాతో మళ్లీ మొదలు","उदाहरण फिर शुरू करें","Restart the example"],
    back:["వెనక్కి","पीछे","Back"],unavail:["నమూనాను తెరవలేకపోయాం. అంచనా చూపించము.","उदाहरण नहीं खुला। हम अनुमान नहीं दिखाएँगे।","Practice unavailable. No guessed amounts will be shown."],
    evidence:["సమాచారం ఎప్పటిది?","जानकारी कब की है?","When was this information checked?"],
    chosen:["నమూనా అమ్మే చోటును ఎంచుకున్నారు. జిల్లా ఇంకా తెలియదు.","उदाहरण की बिक्री की जगह चुनी गई है। ज़िले की पुष्टि नहीं है।","Example selling place selected; district is still unconfirmed."],
    unsure:["అమ్మే చోటును ఇంకా ఎంచుకోలేదు.","बिक्री की जगह अभी तय नहीं है।","Selling place still unconfirmed."],
    practicePlan:["రెండు భాషల్లో ప్రణాళిక చూడు","दो भाषाओं में योजना देखें","Read the bilingual plan"],
    checkRead:["బిల్లు చదవడంలో పొరపాటు చూడండి","बिल पढ़ने की गलती देखें","Try a reading error"],
    checkTitle:["ముద్రించిన ధర చూడండి","छपी कीमत देखें","Check the printed price"],
    misread:["తప్పుగా చదివిన ధర","गलत पढ़ी कीमत","Misread unit price"],
    printed:["బిల్లులో ఉన్న ధర","बिल पर छपी कीमत","Printed unit price"],
    repair:["ముద్రించిన ధరతో మళ్లీ లెక్కించు","छपी कीमत से फिर हिसाब करें","Recalculate using the printed price"],
    noAction:["ధరలు సరిపోలలేదు. సరిచూసే వరకు మొత్తం నిర్ధారించము.","कीमतें मेल नहीं खातीं। जाँच तक कुल की पुष्टि नहीं होगी।","The readings disagree. No total can be approved until checked."],
    hidden:["దాచాము","छिपा है","Hidden"],candidate:["సాధ్యమైన ప్రాంతం","संभावित इलाका","Possible area"]
  };
  const languages=["te","hi","en"];
  const number=new Intl.NumberFormat("en-IN",{minimumFractionDigits:0,maximumFractionDigits:2});
  function minor(x){if(!Number.isSafeInteger(x)||x<0)throw Error("Invalid minor units");return x;}
  function label(v){return v&&languages.every(k=>typeof v[k]==="string"&&v[k].trim().length>0);}
  function facts(f, corrected=false){
    const m=f.money,b=f.bill;
    if(f.provenance.kind!=="synthetic_fixture"||b.currency!=="INR"||b.scale!==2)throw Error("Not an INR practice fixture");
    const total=minor(m.total_paise), reserve=minor(corrected?m.corrected_reserve_paise:m.reserve_paise);
    const available=minor(corrected?m.corrected_available_paise:m.available_paise);
    if(total-reserve!==available || !Array.isArray(b.rows)||!b.rows.length)throw Error("Inconsistent budget");
    let sum=0;
    for(const row of b.rows){
      if(!label(row.label)||!Number.isSafeInteger(row.quantity)||row.quantity<=0||
        row.quantity*minor(row.unit_paise)!==minor(row.line_paise))throw Error("Invalid bill row");
      sum=minor(sum+row.line_paise);
    }
    const gap=Math.max(0,sum-available);
    if(sum!==minor(b.total_paise)||minor(b.baseline_available_paise)!==minor(m.available_paise)||
       minor(b.gap_paise)!==Math.max(0,sum-b.baseline_available_paise))throw Error("Inconsistent bill");
    if(!/^\d{6}$/.test(f.location.pin)||f.location.confirmation_required!==true||!label(f.office.script))throw Error("Invalid context");
    for (const e of [f.evidence.current_demo,f.evidence.cached_demo]){
      if(e.retrieved_live!==false || e.kind!=="synthetic_fixture" || !label(e.label) || !label(e.value) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(e.as_of))throw Error("Unverified provenance");
    }
    const o=b.ocr_rehearsal,r=b.rows.find(x=>x.id==="packaging");
    if(!r||o.field!=="rows.packaging.unit_paise"||o.can_confirm_while_mismatched!==false||
       r.unit_paise!==minor(o.printed_unit_paise)||minor(o.corrected_sum_paise)!==sum||
       minor(o.reported_sum_paise)!==sum+(minor(o.misread_unit_paise)-r.unit_paise)*r.quantity)throw Error("Invalid correction provenance");
    if(!Array.isArray(f.plan.steps)||!f.plan.steps.every(label)||!label(f.plan.title))throw Error("Invalid plan");
    return {total,reserve,available,sum,gap};
  }
  if (typeof module!=="undefined" && module.exports) {module.exports={facts,messages};return;}
  const lang=languages.includes(location.hash.slice(1))?location.hash.slice(1):"te";
  const msg=k=>messages[k][languages.indexOf(lang)];
  document.documentElement.lang=lang; document.title=msg("brand");
  const app=document.getElementById("app");
  let step="budget",changed=false,privateView=false,placeChosen=false,fixture=null;
  function el(tag,value,cls){const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;}
  function button(label,fn,first=false){const b=el("button",label,first?"primary":"");b.type="button";b.addEventListener("click",fn);return b;}
  function draw(focus=false){
    app.replaceChildren();
    const header=el("header"); header.append(el("span",msg("brand"),"tag"));
    if(fixture)header.append(button(msg(privateView?"show":"hide"),()=>{privateView=!privateView;draw(true);}));
    app.append(header);
    const card=el("article");app.append(card);card.append(el("span",msg("sample"),"muted"));
    const title=el("h1",msg(({budget:"title",area:"regionHeading",office:"office",bill:"receipt",ocr:"checkTitle",done:"done",plan:"practicePlan",error:"unavail"})[step]));
    title.tabIndex=-1;card.append(title);
    const actions=el("div",undefined,"actions");
    function fact(name,value){const line=el("p",undefined,"fact");line.append(el("span",msg(name)+": "),el("strong",value));card.append(line);}
    function money(x){return privateView?msg("hidden"):"₹"+number.format(x/100);}
    function next(label,to,first=false){actions.append(button(msg(label),()=>{step=to;draw(true);},first));}
    if(step==="error"){if(focus)title.focus();return;}
    const v=facts(fixture,changed);
    if(step==="budget"){
      card.append(el("p",msg("start")));fact("total",money(v.total));fact("reserve",money(v.reserve));fact("available",money(v.available));
      next("region","area",true);
      actions.append(button(msg(changed?"original":"change"),()=>{changed=!changed;draw(true);}));
    }else if(step==="area"){
      fact("pin",fixture.location.pin);
      const possible=fixture.location.candidate_label;
      if(label(possible))fact("candidate",possible[lang]);
      card.append(el("p",fixture.location.question[lang]),el("p",msg("uncertain")));
      for(const [key,decision] of [["confirmed",true],["unknown",false]]){
        actions.append(button(msg(key),()=>{placeChosen=decision;step="office";draw(true);},decision));
      }
      next("back","budget");
    }else if(step==="office"){
      card.append(el("p",msg(placeChosen?"chosen":"unsure")),el("p",msg("rehearsal")),el("p",privateView?msg("hidden"):fixture.office.script[lang],"fact"));
      const details=el("details");details.append(el("summary",msg("evidence")),el("p",fixture.evidence.notice[lang]));
      for(const e of [fixture.evidence.current_demo,fixture.evidence.cached_demo]){
        details.append(el("p",e.label[lang]+" · "+e.as_of),el("p",privateView?msg("hidden"):e.value[lang]));
      }
      card.append(details);
      next("showbill","bill",true);next("back","area");
    }else if(step==="bill"){
      for(const row of fixture.bill.rows){card.append(el("p",row.label[lang]+" × "+row.quantity+" · "+money(row.line_paise),"fact"));}
      fact("sum",money(v.sum));fact("available",money(v.available));fact("gap",money(v.gap));card.append(el("p",msg("stop")));
      next("cancel","done",true);next("checkRead","ocr");next("back","office");
    }else if(step==="ocr"){
      const read=fixture.bill.ocr_rehearsal;
      fact("misread",money(read.misread_unit_paise));fact("printed",money(read.printed_unit_paise));
      card.append(el("p",msg("noAction")));next("repair","bill",true);next("cancel","done");
    }else if(step==="done"){
      card.append(el("p",msg("nothing")));
      next("practicePlan","plan",true);
      actions.append(button(msg("retry"),()=>{step="budget";changed=false;placeChosen=false;draw(true);}));
    }else if(step==="plan"){
      const companion=lang==="en"?"te":"en";
      for(const code of [lang,companion]){
        const group=el("section");group.lang=code;group.append(el("h2",fixture.plan.title[code]));
        const steps=el("ol");for(const x of fixture.plan.steps){steps.append(el("li",privateView?msg("hidden"):x[code]));}
        group.append(steps);card.append(group);
      }
      next("back","done");
    }
    card.append(actions);if(focus)title.focus();
  }
  fetch("home_idli.v1.json",{credentials:"omit",cache:"no-store"}).then(r=>{
    if(!r.ok)throw Error("Unavailable");return r.json();
  }).then(f=>{facts(f,false);facts(f,true);fixture=f;draw();}).catch(()=>{fixture=null;step="error";draw();});
})();
