/* Fictional business-cost rehearsal. Classic scripts: load BusinessCostHandoff
 * before this view. Mount with {fictional:true, language:"te"} after an explicit
 * choice. No real evidence, ledgers, payment, browser storage or provider calls. */
(function install(root, create) {
  const api = create(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.BusinessCostPracticeView = api;
})(globalThis, function create(root) {
  "use strict";
  const copy = Object.freeze({
    businessIdea: ["చిన్న ప్రయత్నం లేదా వ్యాపార ఆలోచన (కల్పితం)", "छोटा ट्रायल या काम का आइडिया (काल्पनिक)", "Trial or business idea (fictional)"],
    title: ["చిన్న ప్రయత్నానికి ఖర్చు లెక్క", "छोटे ट्रायल का खर्च", "Cost a small business trial"],
    fictional: ["కల్పిత సాధన మాత్రమే", "सिर्फ़ काल्पनिक अभ्यास", "Fictional practice only"],
    spend: ["ఈ లెక్క ఖర్చు అంచనా మాత్రమే. మీరు నిజంగా డబ్బు ఖర్చు చేసినట్టు కాదు. కొనేవాళ్లు ఉన్నారని కూడా కాదు.", "यह सिर्फ़ खर्च का अनुमान है। इसका मतलब यह नहीं कि पैसे खर्च हुए या खरीदार मिले।", "A trial estimate is not an actual expense or proof of demand."],
    noAction: ["ఇక్కడ ఏదీ కొనరు, పంపరు, చెల్లించరు. నిజమైన కోట్లు, పేర్లు, ఫోన్ లేదా ఖాతా వివరాలు వద్దు.", "यहाँ कुछ खरीदा, भेजा या चुकाया नहीं जाता। असली कोटेशन, नाम, फ़ोन या खाते की जानकारी न डालें।", "Nothing is bought, sent, or paid. Don’t enter real quotes, names, contacts, or account details."],
    start: ["ఖాళీ లెక్క మొదలుపెట్టండి", "खाली हिसाब शुरू करें", "Start a blank estimate"],
    clear: ["ఆపి లెక్క ఖాళీ చేయండి", "रोकें और हिसाब साफ़ करें", "Stop and clear"],
    cleared: ["ఈ సాధనలో పెట్టినవి తీసేశాం.", "अभ्यास में भरी जानकारी साफ़ कर दी गई।", "Rehearsal cleared."],
    invalid: ["కొన్ని వివరాలు సరిపోలలేదు. చిన్న కల్పిత వివరాలు మాత్రమే రాయండి.", "कुछ जानकारी सही नहीं है। छोटे काल्पनिक उदाहरण ही लिखें।", "Some details could not be used. Try short fictional entries."],
    engine: ["లెక్క ఫైల్ తెరుచుకోలేదు.", "हिसाब की फ़ाइल नहीं खुली।", "The cost calculator did not load."],
    scope: ["ఖర్చు దేనికి, ఏ ప్రాంతానికి?", "खर्च किसके लिए, किस इलाके तक?", "Which trial and delivery area?"],
    asOf: ["సాధనలో ధర చూసే తేదీ", "अभ्यास में दाम की तारीख", "Practice date for checking quotes"],
    area: ["సామాను రావాల్సిన ప్రాంతం", "सामान पहुँचने का इलाका", "Delivery area for supplies"],
    areaA: ["కల్పిత మార్కెట్ ప్రాంతం", "काल्पनिक बाज़ार इलाका", "Sample Market area"],
    areaB: ["కల్పిత వర్క్‌షాప్ ప్రాంతం", "काल्पनिक वर्कशॉप इलाका", "Sample Workshop area"],
    areaOther: ["మరో కల్పిత ప్రాంతం", "कोई और काल्पनिक इलाका", "Another fictional area"],
    choose: ["ఇంకా తెలియదు", "अभी पता नहीं", "Not known yet"],
    applyArea: ["ప్రాంతం, తేదీ పెట్టండి", "इलाका और तारीख लगाएँ", "Apply area and date"],
    needArea: ["ముందు సామాను రావాల్సిన ప్రాంతం, తేదీ పెట్టండి.", "पहले पहुँचाने का इलाका और तारीख दें।", "Choose a delivery area and date first."],
    lines: ["మీ ఖర్చుల జాబితా", "आपकी खर्च सूची", "Your trial cost rows"],
    linesHint: ["ఒక్కసారి ఏర్పాటు, మళ్లీ మళ్లీ వచ్చే ఖర్చు వేరు. ఒక్కటి చొప్పున రాయండి.", "एक बार का सेटअप और बार-बार का खर्च अलग रखें। एक-एक चीज़ लिखें।", "Separate one-time setup from recurring costs. Add one row at a time."],
    add: ["ఖర్చు జోడించండి", "खर्च जोड़ें", "Add a cost row"],
    edit: ["ఈ ఖర్చు మార్చండి", "यह खर्च बदलें", "Edit this row"],
    remove: ["ఈ ఖర్చు తీసేయండి", "यह खर्च हटाएँ", "Remove this row"],
    apply: ["మార్చినవి పెట్టండి", "बदलाव लगाएँ", "Apply row edits"],
    item: ["వస్తువు లేదా పని (కల్పిత పేరు)", "सामान या काम (काल्पनिक नाम)", "Item or task (fictional label)"],
    spec: ["కచ్చితమైన రకం లేదా ప్యాక్ పరిమాణం", "सटीक किस्म या पैक का आकार", "Exact specification or pack size"],
    phase: ["ఖర్చు రకం", "खर्च किस तरह का है", "Cost phase"],
    startup: ["ఒక్కసారి ఏర్పాటు", "एक बार का सेटअप", "One-time setup"],
    recurring: ["ఒక ప్రయత్నానికి మళ్లీ వచ్చే ఖర్చు", "एक ट्रायल में दोहराने वाला खर्च", "Recurring for one trial"],
    unit: ["ఒక్కో ధర దేనికి?", "एक दाम किस इकाई का?", "Price unit"],
    itemUnit: ["ఒక వస్తువు లేదా ఒక పని", "एक सामान या एक काम", "One item or job"],
    pack: ["ఒక ప్యాక్ (అందులో ఎన్ని రాయండి)", "एक पैक (उसमें कितने, लिखें)", "One pack (state the pack size)"],
    kg: ["కిలో", "किलो", "Kilogram"],
    quantity: ["ఎన్ని యూనిట్లు?", "कितनी इकाइयाँ?", "Number of units"],
    channel: ["కొనే పద్ధతి (కల్పితం)", "खरीदने का तरीका (काल्पनिक)", "Market channel (fictional)"],
    retail: ["చిల్లర", "खुदरा", "Retail"],
    wholesale: ["టోకు", "थोक", "Wholesale"],
    direct: ["తయారీదారు నుంచి", "निर्माता से सीधे", "Direct from maker"],
    quote: ["కల్పిత ధర కోట్", "काल्पनिक कोटेशन", "Fictional quote"],
    quoteHint: ["డబ్బు లెక్కలో పెట్టాలంటే ఒక్క కల్పిత కోట్‌ను మీరే ఎంచుకోండి. ఏది ఎంచుకోకపోతే లెక్కలో చేరదు.", "गिनने के लिए आप खुद एक काल्पनिक कोटेशन चुनें। चुने बिना वह कुल में नहीं जुड़ता।", "Select one fictional quote yourself. An unselected quote does not count."],
    makeQuote: ["కల్పిత కోట్ సరిచూడండి", "काल्पनिक कोटेशन जाँचें", "Check the fictional quote"],
    chooseQuote: ["ఈ కోట్ ఎంచుకోండి", "यह कोटेशन चुनें", "Select this quote"],
    deselect: ["ఎంపిక తీసేయండి", "चुनाव हटाएँ", "Unselect quote"],
    removeQuote: ["ఈ కల్పిత కోట్ తీసేయండి", "यह काल्पनिक कोटेशन हटाएँ", "Remove fictional quote"],
    selected: ["మీరు సాధనకు ఎంచుకున్న కోట్", "अभ्यास के लिए आपका चुना कोटेशन", "Your selected practice quote"],
    notSelected: ["ఇంకా ఎంచుకోలేదు", "अभी नहीं चुना", "Not selected"],
    origin: ["సామాను బయలుదేరే ప్రాంతం", "सामान भेजने का इलाका", "Dispatch area"],
    destination: ["ఇచ్చే ప్రాంతం", "पहुँचाने का इलाका", "Delivery area"],
    observed: ["ధర చెప్పిన తేదీ", "दाम बताने की तारीख", "Quote date"],
    valid: ["ధర ఉండే చివరి తేదీ", "दाम कब तक मान्य है", "Valid through"],
    basePrice: ["ఒక్క యూనిట్ ధర (₹)", "प्रति इकाई दाम (₹)", "Unit price (₹)"],
    tax: ["పన్ను", "कर", "Tax"],
    transport: ["రవాణా", "ढुलाई", "Transport"],
    included: ["ధరలో కలిసింది", "दाम में शामिल", "Included"],
    extra: ["వేరుగా కలపాలి", "अलग से जोड़ें", "Extra"],
    taxExtra: ["మొత్తం పరిమాణానికి అదనపు పన్ను (₹)", "पूरी मात्रा का अतिरिक्त कर (₹)", "Extra tax for all units (₹)"],
    transportExtra: ["మొత్తం పరిమాణానికి అదనపు రవాణా (₹)", "पूरी मात्रा की अतिरिक्त ढुलाई (₹)", "Extra transport for all units (₹)"],
    landed: ["ఇచ్చే చోటుకు అన్ని ఛార్జీలతో మొత్తం", "पहुँचाने तक सभी शुल्क समेत कुल", "Delivered total including charges"],
    assume: ["ఊహ ధర మాత్రమే", "सिर्फ़ अनुमान", "Assumption only"],
    assumptionPrice: ["మీ కల్పిత అంచనా: ఒక్క యూనిట్‌కు (₹)", "आपका काल्पनिक अनुमान: प्रति इकाई (₹)", "Your fictional assumption per unit (₹)"],
    assumptionHint: ["ఊహ ధరను కోట్ అని తీసుకోం. అంచనా వేరుగా చూపుతాం.", "अनुमान को कोटेशन नहीं मानते। इसे अलग दिखाते हैं।", "An assumption isn’t a quote and never fills a missing quoted cost."],
    needed: ["ఇంకా పూర్తి ధర తెలియదు", "पूरा खर्च अभी पता नहीं", "Complete quoted cost is still unknown"],
    missing: ["ఇంకా కోట్ కావాలి", "अभी कोटेशन चाहिए", "Quote needed"],
    expired: ["ఈ తేదీకి కోట్ గడువు ముగిసింది", "इस तारीख तक कोटेशन मान्य नहीं है", "Quote has expired for this date"],
    mismatch: ["కోట్ వివరాలు ఖర్చుతో సరిపోలలేదు", "कोटेशन और खर्च की शर्तें नहीं मिलीं", "Quote terms don’t match this row"],
    charges: ["పన్ను లేదా రవాణా ఇంకా తెలియదు", "कर या ढुलाई अभी पता नहीं", "Tax or transport is still unknown"],
    totals: ["కల్పిత ఖర్చు మొత్తం", "काल्पनिक खर्च का कुल", "Fictional cost totals"],
    known: ["ఎంచుకున్న కోట్లు తెలిసినంత వరకు", "चुने कोटेशन का ज्ञात जोड़", "Known selected-quote subtotal"],
    firstCycle: ["ఏర్పాటు + మొదటి ప్రయత్నం", "सेटअप + पहला ट्रायल", "Setup + first trial cycle"],
    firstCycleHelp: ["ఇది ఒక సాధన చక్రానికి మాత్రమే. నిజమైన బిల్లు కాదు.", "यह एक अभ्यास के दौर का हिसाब है। असली बिल नहीं।", "This is for one rehearsal cycle, not a bill or expense record."],
    funds: ["వేరుగా పెట్టగల వ్యాపార డబ్బు (కావాలంటే)", "सिर्फ़ काम के लिए रखे पैसे (वैकल्पिक)", "Optional business-only cash comparison"],
    fundsHint: ["ఇంటి ఖర్చు డబ్బు వద్దు. కల్పిత వ్యాపార డబ్బు మాత్రమే. ఇది అప్పు సలహా కాదు.", "घर के खर्च के पैसे नहीं। सिर्फ़ काल्पनिक काम के पैसे। यह उधार की सलाह नहीं है।", "Use fictional business-only cash, not household money. This is not borrowing advice."],
    openFunds: ["కావాలంటే డబ్బుతో పోల్చండి", "चाहें तो रकम से तुलना करें", "Optionally compare business cash"],
    fundsUnknown: ["ఇంకా తెలియదు / వదిలేయండి", "अभी पता नहीं / छोड़ें", "Not sure / skip"],
    fundsZero: ["₹0 (కల్పిత డబ్బు లేదు)", "₹0 (काल्पनिक रकम नहीं)", "₹0 fictional cash"],
    fundsPositive: ["ఒక కల్పిత మొత్తం రాస్తాను", "एक काल्पनिक रकम भरूँगा/भरूँगी", "Enter a fictional amount"],
    cashAmount: ["వ్యాపారానికి మాత్రమే కల్పిత మొత్తం (₹)", "सिर्फ़ काम के लिए काल्पनिक रकम (₹)", "Fictional business cash (₹)"],
    compare: ["ఈ సాధన మొత్తంతో పోల్చండి", "अभ्यास के कुल से मिलाएँ", "Compare this rehearsal"],
    noGap: ["వ్యాపార డబ్బు తెలియకపోతే తేడా లెక్కించం.", "रकम पता न हो तो अंतर नहीं निकालेंगे।", "No gap is calculated without a cash amount."],
    gap: ["ఈ సాధనలో ఇంకా కావాల్సిన మొత్తం", "इस अभ्यास में बाकी रकम", "Remaining cost in this rehearsal"],
    stale: ["మార్పులు ఇంకా పెట్టలేదు. లెక్క చూసే ముందు వాటిని పెట్టండి.", "बदलाव अभी नहीं लगे। हिसाब से पहले उन्हें लगाएँ।", "Edits haven’t been applied. Apply them before using the estimate."],
  });

  const localeKeys = ["te","hi","en"];
  const areas = ["market-a","workshop-b","other-locality"];
  const areaText = {"market-a":"areaA","workshop-b":"areaB","other-locality":"areaOther"};
  const phases = ["startup","recurring"], units = ["item","pack","kg"], channels = ["retail","wholesale","direct"];
  const addModes = ["unknown","included","extra"];
  const dateFixture = "2026-12-20";
  const viewInstances = new WeakMap();
  const money = v => Number.isSafeInteger(v) && v >= 0;
  const safeText = (v,limit) => typeof v === "string" && v.trim() !== "" && v.length <= limit &&
    !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]|[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|(?:^|[^\d])(?:\+?91[ .-]?)?[6-9](?:[ ().-]?\d){9}(?!\d)|(?:^|[^\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)|\b(?:account number|api key|password|otp)\s*[:=]\s*\S+/iu.test(v);
  const digits = v => String(v ?? "").trim().replace(/[\u0966-\u096F\u0C66-\u0C6F]/gu,c=>String(c.charCodeAt(0)-(c.charCodeAt(0)<0x0C66?0x0966:0x0C66)));
  const amount = v => {
    const n = digits(v);
    if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(n)) return null;
    const [n1,n2=""]=n.split(".");
    return Number(n1)*100+Number(n2.padEnd(2,"0"));
  };
  const quantity = v => {
    const n=digits(v);
    return /^\d{1,3}$/.test(n)&&Number(n)>=1&&Number(n)<=500?Number(n):null;
  };
  const day = v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !v.startsWith("0000")
    && Number.isFinite(Date.parse(v+"T00:00:00Z")) && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
  const normalize = (v, allowed, fallback="") => allowed.includes(v) ? v : fallback;
  const locale = x => normalize(typeof x === "string" ? x.toLowerCase().split("-")[0] : "", localeKeys, "te");
  const currency = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2});
  const format = x => currency.format(x/100);
  const blankContext = () => ({idea:"",destinationId:"",asOf:dateFixture});
  const blankRow = () => ({label:"",specification:"",phase:"startup",unit:"item",quantity:"1",channel:"retail",hypothetical:""});
  const blankQuote = row => ({originId:"",destinationId:"",unit:row.unit,quantity:String(row.quantity),channel:row.channel,
    observedOn:"",validThrough:"",unitPrice:"",tax:"unknown",taxExtra:"",transport:"unknown",transportExtra:"",specMatch:"unknown"});
  const getCore = options => {
    if (options.planner) return options.planner;
    if (typeof root.BusinessCostHandoff?.create === "function") return root.BusinessCostHandoff.create(root.LocalQuotePreview);
    return null;
  };

  function mount(container, options={}) {
    if (!container?.ownerDocument || container.nodeType!==1) throw new TypeError("Cost view requires a DOM element");
    viewInstances.get(container)?.destroy();
    const doc=container.ownerDocument, win=doc.defaultView;
    const core=getCore(options);
    let language=locale(options.language), active=false, stopped=false, destroyed=false, serial=0, stale=false;
    let context=blankContext(), authored=[], quoteForms=new Map(), assessments=new Map(), draft=null, fault="";
    let fundsOpen=false, fundsMode="", cashAmount="", gap=null;
    const tracked=new WeakSet();
    const T=k=>copy[k]?.[localeKeys.indexOf(language)]??"";
    const area=k=>T(areaText[k]??"choose");
    const txtUnit=k=>T(k==="item"?"itemUnit":k);
    const el=(tag,str,attrs={})=>{
      const n=doc.createElement(tag);
      for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,String(v));
      if (str!=null) n.textContent=str;
      return n;
    };
    const note=(k,cls="subtext")=>el("p",T(k),{class:cls});
    const fields=(...items)=>{
      const n=el("div",null,{class:"details-grid"});n.append(...items);return n;
    };
    const actions=(...items)=>{
      const n=el("div",null,{class:"actions"});n.append(...items);return n;
    };
    function control(group,name,id,key,value,opts={}) {
      const attrs={[group]:name,"data-cost-control":id+":"+name,autocomplete:"off"};
      let input;
      if (opts.choices) {
        input=el("select",null,attrs);
        for (const [v,label] of opts.choices) input.append(el("option",label,{value:v}));
      } else {
        input=el("input",null,{...attrs,type:opts.type??"text",spellcheck:"false",...(opts.max?{maxlength:opts.max}:{}),
          ...(opts.decimal?{inputmode:"decimal"}:{})});
      }
      input.value=value??"";
      const label=el("label",null,{class:"field"});
      label.append(el("span",T(key)),input);
      return {label,input};
    }
    const btn=(key,action,handler,primary=false)=>{
      const b=el("button",T(key),{type:"button","data-cost-action":action,...(primary?{class:"primary"}:{})});
      b.addEventListener("click",handler);return b;
    };
    const submitBtn=(key)=>el("button",T(key),{type:"submit",class:"primary"});
    const form=(id,cb)=>{
      const f=el("form",null,{"data-cost-form":id,novalidate:""});
      f.addEventListener("submit", e=>{e.preventDefault();cb();});
      return f;
    };
    const list=(pairs)=>{
      const dl=el("dl",null,{class:"readback"});
      for (const [key,value] of pairs) dl.append(el("dt",T(key)),el("dd",value));
      return dl;
    };
    const selection=(k)=>k.map(v=>[v,T(v)]);
    const areaMenu=()=>[["",T("choose")],...areas.map(k=>[k,area(k)])];
    const unitMenu=()=>units.map(k=>[k,txtUnit(k)]);
    const addMenu=()=>[["unknown",T("choose")],["included",T("included")],["extra",T("extra")]];

    function stripFunds() {
      fundsOpen=false;fundsMode="";cashAmount="";gap=null;
    }
    function adopt(snapshot) {
      if (snapshot!==draft) { assessments.clear();stripFunds(); }
      draft=snapshot;
      stale=false;
    }
    function nextDraft(nextContext=context,newRows=authored) {
      if (!core || typeof core.draft!=="function") { fault="engine";return false; }
      const rawRows=newRows.map(r=>({id:r.id,phase:r.phase,itemRef:r.id+"-item-"+r.revision,specRef:r.id+"-spec-"+r.revision,
        unit:r.unit,quantity:r.quantity,channel:r.channel,label:r.label,
        hypotheticalTotalPaise:money(r.hypotheticalPaise)?r.hypotheticalPaise*r.quantity:null}));
      let next;
      try {next=core.draft({fictional:true,...nextContext,rows:rawRows,previous:draft??undefined});}
      catch {fault="invalid";return false;}
      if (!next || !Array.isArray(next.rows)) {
        if (next?.status==="unavailable") adopt(null);
        fault="invalid";return false;
      }
      context={idea:next.idea??"",destinationId:next.destinationId??"",asOf:next.asOf??""};
      authored=newRows;adopt(next);fault="";return true;
    }
    function fresh(initial={}, example=false) {
      if (destroyed) return;
      core?.clear?.();
      active=true;stopped=false;serial=0;stale=false;authored=[];context=blankContext();
      quoteForms.clear();assessments.clear();stripFunds();draft=null;fault="";
      if (example) { loadExample(); return; }
      const idea=safeText(initial.idea,450)?initial.idea:"";
      const destinationId=normalize(initial.destinationId,areas);
      const asOf=day(initial.asOf)?initial.asOf:dateFixture;
      nextDraft({idea,destinationId,asOf},[]);
      render(fault?"error":"title");
    }
    function clear() {
      core?.clear?.();
      active=false;stopped=true;serial=0;stale=false;authored=[];context=blankContext();
      quoteForms.clear();assessments.clear();stripFunds();draft=null;fault="";
      render("title");
    }
    function loadExample() {
      if (destroyed) return;
      if (!active) {active=true;stopped=false;}
      core?.clear?.();draft=null;authored=[];quoteForms.clear();assessments.clear();stripFunds();
      const localCopy=[
        ["కల్పిత నమూనా పెట్టె","काल्पनिक नमूना डिब्बा","Fictional specimen box"],
        ["కల్పిత చిన్న ట్రయల్","काल्पनिक छोटा ट्रायल","Fictional small trial"],
        ["కల్పిత కాగితం పట్టీ","काल्पनिक कागज़ की पट्टी","Fictional paper sleeve"],
        ["మూత ఉన్న సాధారణ పెట్టె","ढक्कन वाला सादा डिब्बा","Plain lidded crate"],
        ["ఒక సాధారణ కాగితం పట్టీ","सादी कागज़ की एक पट्टी","One plain paper sleeve"],
      ].map(v=>v[localeKeys.indexOf(language)]);
      const r1={id:"r1",revision:1,label:localCopy[0],specification:localCopy[3],phase:"startup",unit:"item",quantity:1,channel:"retail",hypotheticalPaise:null};
      const r2={id:"r2",revision:1,label:localCopy[2],specification:localCopy[4],phase:"recurring",unit:"item",quantity:3,channel:"retail",hypotheticalPaise:null};
      serial=2;
      const ctx={idea:localCopy[1],destinationId:"market-a",asOf:dateFixture};
      quoteForms.set(r1.id,{...exampleQuote(r1,ctx),unitPrice:"275",tax:"extra",taxExtra:"25"});
      quoteForms.set(r2.id,{...exampleQuote(r2,ctx),unitPrice:"20",transport:"extra",transportExtra:"10"});
      nextDraft(ctx,[r1,r2]);render(fault?"error":"title");
    }
    const exampleQuote=(r,ctx)=>({...blankQuote(r),originId:"workshop-b",destinationId:ctx.destinationId,
      observedOn:ctx.asOf,validThrough:ctx.asOf,unitPrice:r.phase==="startup"?"200":"15",
      tax:"included",transport:"included",specMatch:"same"});

    function applies(next) { render(next??null); }
    function renderContext(section) {
      const f=form("scope",()=>{
        const idea=name.input.value, destination=destinationId.input.value, date=asOf.input.value;
        if ((idea.trim()&&!safeText(idea,450))||(date&&!day(date))) { fault="invalid";applies("error");return; }
        nextDraft({idea,destinationId:normalize(destination,areas),asOf:date});
        applies(fault?"error":"note");
      });
      const name=control("data-cost-context","idea","scope","businessIdea",context.idea,{max:450});
      const destinationId=control("data-cost-context","destinationId","scope","area",context.destinationId,{choices:areaMenu()});
      const asOf=control("data-cost-context","asOf","scope","asOf",context.asOf,{type:"date"});
      f.append(el("h3",T("scope")),fields(name.label,destinationId.label,asOf.label),actions(submitBtn("applyArea")));
      section.append(f);
    }
    function modelRow(values,current, id) {
      if (!safeText(values.label,150)||!safeText(values.specification,100)) return null;
      const count=quantity(values.quantity);if (count===null) return null;
      const hyp = values.hypothetical.trim() ? amount(values.hypothetical) : null;
      if (values.hypothetical.trim()&&hyp===null) return null;
      return {id,revision:current ? (current.label===values.label&&current.specification===values.specification?current.revision:current.revision+1):1,
        label:values.label,specification:values.specification,phase:normalize(values.phase,phases,"startup"),
        unit:normalize(values.unit,units,"item"),quantity:count,channel:normalize(values.channel,channels,"retail"),hypotheticalPaise:hyp};
    }
    function rowEdit(id,row=null) {
      const which=row?"edit-"+id:"add";
      const current=row?{...row,hypothetical:row.hypotheticalPaise===null?"":String(row.hypotheticalPaise/100)}:blankRow();
      const items={
        label:control("data-row-input","label",which,"item",current.label,{max:150}),
        specification:control("data-row-input","specification",which,"spec",current.specification,{max:100}),
        phase:control("data-row-input","phase",which,"phase",current.phase,{choices:selection(phases)}),
        unit:control("data-row-input","unit",which,"unit",current.unit,{choices:unitMenu()}),
        quantity:control("data-row-input","quantity",which,"quantity",current.quantity,{max:3}),
        channel:control("data-row-input","channel",which,"channel",current.channel,{choices:selection(channels)}),
        hypothetical:control("data-row-input","hypothetical",which,"assumptionPrice",current.hypothetical,{max:9,decimal:true}),
      };
      const f=form(which,()=>{
        const values=Object.fromEntries(Object.entries(items).map(([k,v])=>[k,v.input.value]));
        const vr=modelRow(values,row,id??("r"+(serial+1)));
        if (!vr||(!row&&authored.length>=30)) {fault="invalid";applies("error");return;}
        if (!row) serial++;
        const original=draft?.rows.find(x=>x.id===vr.id);
        const ok=nextDraft(context,row?authored.map(a=>a.id===id?vr:a):[...authored,vr]);
        const replacement=draft?.rows.find(x=>x.id===vr.id);
        if(ok&&row&&(original?.status!==replacement?.status||row.revision!==vr.revision||row.quantity!==vr.quantity||
          row.unit!==vr.unit||row.channel!==vr.channel||row.phase!==vr.phase))quoteForms.delete(vr.id);
        applies(fault?"error":vr.id);
      });
      f.append(fields(...Object.values(items).map(x=>x.label)),note("assumptionHint"),actions(submitBtn(row?"apply":"add")));
      return f;
    }
    function provisionalEvidence(r,raw){
      const coreRow=draft?.rows.find(v=>v.id===r.id);
      const add=k=>({mode:normalize(raw[k],addModes,"unknown"),...(raw[k]==="extra"?{extraPaise:amount(raw[k+"Extra"])}:{})});
      return {synthetic:true,sourceType:"primary_quote",sourceRef:"practice-"+r.id,
        itemRef:coreRow?.itemRef,specRef:raw.specMatch==="same"?coreRow?.specRef:"not-the-same-spec",
        originId:normalize(raw.originId,areas),destinationId:normalize(raw.destinationId,areas),
        unit:normalize(raw.unit,units),quantity:quantity(raw.quantity),channel:normalize(raw.channel,channels),
        observedOn:raw.observedOn,validThrough:raw.validThrough,unitPaise:amount(raw.unitPrice),
        tax:add("tax"),transport:add("transport")};
    }
    function evidenceProblem(raw,r) {
      if (!context.destinationId||!day(context.asOf)) return "needArea";
      if (day(raw.validThrough)&&raw.validThrough<context.asOf) return "expired";
      if (raw.specMatch!=="same"||raw.destinationId!==context.destinationId||raw.unit!==r.unit||
        quantity(raw.quantity)!==r.quantity||raw.channel!==r.channel||!raw.originId) return "mismatch";
      if (["tax","transport"].some(k=>raw[k]!=="included"&&(raw[k]!=="extra"||amount(raw[k+"Extra"])===null)))return "charges";
      return "needed";
    }
    function renderedEvidence(choice) {
      const charge=(kind)=>choice[kind+"Mode"]==="included"?T("included"):
        money(choice[kind+"ExtraPaise"])?T("extra")+" "+format(choice[kind+"ExtraPaise"]):T("choose");
      return list([["origin",area(choice.originId)],["destination",area(choice.destinationId)],
        ["unit",txtUnit(choice.unit)+" · "+String(choice.quantity)],["channel",T(choice.channel)],["observed",choice.observedOn],
        ["valid",choice.validThrough],["tax",charge("tax")],["transport",charge("transport")],
        ["landed",money(choice.landedPaise)?format(choice.landedPaise):T("choose")]]);
    }
    function check(r,raw) {
      if (!draft) {fault="needArea";render("error");return;}
      quoteForms.set(r.id,raw);
      let assessment;
      try {assessment=core.checkQuote({draft,rowId:r.id,quotes:[provisionalEvidence(r,raw)]});}
      catch {fault="engine";render("error");return;}
      if (assessment?.draft) adopt(assessment.draft);
      else adopt(null);
      assessments.set(r.id,{result:assessment,problem:assessment?.status==="match_for_selection"?"":evidenceProblem(raw,r)});
      fault="";stale=false;
      render("quote-"+r.id);
    }
    function chooseQuote(r,entry,choice) {
      let next;
      try {next=core.selectQuote({draft,assessment:entry,selected:true,choiceId:choice.choiceId});}
      catch {fault="engine";render("error");return;}
      if (next?.draft) adopt(next.draft);
      else adopt(null);
      fault=next?.status==="selected_for_rehearsal"?"":"invalid";
      assessments.delete(r.id);
      render(fault?"error":r.id);
    }
    function dropQuote(r) {
      if (!draft) return;
      const next=core.checkQuote({draft,rowId:r.id,quotes:[]});
      if (next?.draft) adopt(next.draft);
      else adopt(null);
      assessments.delete(r.id);quoteForms.delete(r.id);
      render(r.id);
    }
    function quoteEditor(r) {
      const raw=quoteForms.get(r.id)??blankQuote(r), id="quote-"+r.id;
      const controls={
        originId:control("data-quote-input","originId",id,"origin",raw.originId,{choices:areaMenu()}),
        destinationId:control("data-quote-input","destinationId",id,"destination",raw.destinationId,{choices:areaMenu()}),
        specMatch:control("data-quote-input","specMatch",id,"spec",raw.specMatch,{choices:[["unknown",T("choose")],["same",r.specification],["different",T("mismatch")]]}),
        unit:control("data-quote-input","unit",id,"unit",raw.unit,{choices:unitMenu()}),
        quantity:control("data-quote-input","quantity",id,"quantity",raw.quantity,{max:3}),
        channel:control("data-quote-input","channel",id,"channel",raw.channel,{choices:selection(channels)}),
        observedOn:control("data-quote-input","observedOn",id,"observed",raw.observedOn,{type:"date"}),
        validThrough:control("data-quote-input","validThrough",id,"valid",raw.validThrough,{type:"date"}),
        unitPrice:control("data-quote-input","unitPrice",id,"basePrice",raw.unitPrice,{max:9,decimal:true}),
        tax:control("data-quote-input","tax",id,"tax",raw.tax,{choices:addMenu()}),
        taxExtra:control("data-quote-input","taxExtra",id,"taxExtra",raw.taxExtra,{max:9,decimal:true}),
        transport:control("data-quote-input","transport",id,"transport",raw.transport,{choices:addMenu()}),
        transportExtra:control("data-quote-input","transportExtra",id,"transportExtra",raw.transportExtra,{max:9,decimal:true}),
      };
      const read=()=>Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,v.input.value]));
      const f=form(id,()=>check(r,read()));
      const update=()=>{for (const k of ["tax","transport"]) controls[k+"Extra"].label.hidden=controls[k].input.value!=="extra";};
      for (const k of ["tax","transport"]) controls[k].input.addEventListener("change",update);
      update();
      f.append(fields(...Object.values(controls).map(x=>x.label)),
        actions(submitBtn("makeQuote"),btn("removeQuote","remove-quote-"+r.id,()=>dropQuote(r))));
      return f;
    }
    function expand(id,key,content,opened=false) {
      const details=el("details",null,{"data-cost-open":id,class:"minor"});
      details.open=opened;
      details.append(el("summary",T(key)),content);
      return details;
    }
    function renderRow(r) {
      const state=draft?.rows.find(q=>q.id===r.id);
      const box=el("article",null,{class:"surface","data-cost-row":r.id,"data-cost-row-status":state?.status??"unpriced"});
      const title=el("h3",r.label,{tabindex:"-1","data-cost-focus":r.id});
      box.append(title,list([["phase",T(r.phase)],["spec",r.specification],["quantity",String(r.quantity)+" × "+txtUnit(r.unit)],["channel",T(r.channel)]]));
      if (money(state?.hypotheticalTotalPaise)) box.append(el("p",T("assume")+": "+format(state.hypotheticalTotalPaise),
        {"data-cost-hypothetical":r.id,class:"subtext"}));
      if (state?.selectedEvidence) {
        box.append(el("p",T("selected"),{"data-cost-selected":r.id,class:"callout"}),renderedEvidence(state.selectedEvidence),
          actions(btn("deselect","unselect-"+r.id,()=>dropQuote(r))));
      } else box.append(el("p",T("notSelected")+" · "+T(state?.status==="needs_review"?"needed":"missing"),{class:"subtext"}));
      const review=assessments.get(r.id);
      if (review) {
        const offer=el("section",null,{class:"callout",tabindex:"-1","data-cost-focus":"quote-"+r.id,
          "data-cost-assessment":review.result?.status??"review_required"});
        if (review.problem) offer.append(note(review.problem));
        else {
          offer.append(note("quoteHint"));
          for (const choice of review.result.choices??[]) {
            offer.append(renderedEvidence(choice),
              actions(btn("chooseQuote","select-"+r.id,()=>chooseQuote(r,review.result,choice),true)));
          }
        }
        box.append(offer);
      }
      box.append(expand("edit-"+r.id,"edit",rowEdit(r.id,r)),
        expand("quote-"+r.id,"quote",quoteEditor(r),quoteForms.has(r.id)&&!state?.selectedEvidence),
        actions(btn("remove","remove-"+r.id,()=>{
          quoteForms.delete(r.id);
          nextDraft(context,authored.filter(row=>row.id!==r.id));
          render(fault?"error":"note");
        })));
      return box;
    }
    function renderFunds() {
      const payment=el("div",null,{"data-cost-funds":fundsOpen?"open":"closed",class:"callout"});
      if (!fundsOpen) {
        payment.append(btn("openFunds","open-funds",()=>{fundsOpen=true;render("funds");}));return payment;
      }
      payment.append(el("h3",T("funds"),{tabindex:"-1","data-cost-focus":"funds"}),note("fundsHint"),
        actions(btn("fundsUnknown","cash-unknown",()=>chooseFunds("unknown")),
                btn("fundsZero","cash-zero",()=>chooseFunds("zero")),
                btn("fundsPositive","cash-positive",()=>chooseFunds("positive"))));
      if (fundsMode==="unknown") payment.append(note("noGap"));
      else if (fundsMode==="positive"||fundsMode==="zero") {
        const item=control("data-cost-cash","","cash","cashAmount",cashAmount,{max:9,decimal:true});
        const f=form("cash",()=>{
          const value=fundsMode==="zero"?0:amount(item.input.value);
          if (fundsMode==="positive"&&(!money(value)||value===0)) {fault="invalid";render("error");return;}
          cashAmount=fundsMode==="positive"?item.input.value:"";
          gap=core.compareBusinessCash({draft,optedIn:true,cashPaise:value});
          fault="";render("funds");
        });
        if (fundsMode==="positive") f.append(item.label);
        else f.append(note("fundsZero"));
        f.append(actions(submitBtn("compare")));payment.append(f);
      }
      if (money(gap))payment.append(el("p",T("gap")+": "+format(gap),{"data-cost-gap":""}));
      return payment;
    }
    function chooseFunds(mode) {
      if (!draft||draft.status!=="complete"||stale)return;
      fundsMode=mode;cashAmount="";gap=null;render("funds");
      if(mode==="positive")container.querySelector("[data-cost-cash]")?.focus();
    }
    function makeTotals() {
      const complete=draft?.status==="complete"&&!stale;
      const p=el("section",null,{class:"callout","data-cost-total":complete?"complete":"incomplete",tabindex:"-1","data-cost-focus":"note"});
      p.append(el("h3",T("totals")));
      if (stale) {p.append(note("stale"));return p;}
      for (const [kind,number] of [["startup",draft?.startupKnownPaise],["recurring",draft?.recurringKnownPaise]]) {
        p.append(el("p",T(kind)+" · "+T("known")+": "+(money(number)?format(number):T("choose")),{"data-cost-subtotal":kind}));
      }
      if (complete) {
        p.append(el("p",T("firstCycle")+": "+format(draft.firstCyclePaise),{"data-cost-first-cycle":""}),note("firstCycleHelp"),
          renderFunds());
      } else p.append(note("needed"));
      return p;
    }
    function render(focus) {
      if (destroyed)return;
      const section=el("section",null,{class:"surface",lang:language,"data-cost-view":active?"active":stopped?"cleared":"closed"});
      section.append(el("h2",T("title"),{tabindex:"-1","data-cost-focus":"title"}),el("p",T("fictional"),{class:"badge"}),
        note("spend"),note("noAction"));
      if (fault)section.append(el("p",T(fault),{role:"alert",class:"error",tabindex:"-1","data-cost-focus":"error"}));
      if (active) {
        renderContext(section);
        section.append(el("h3",T("lines")),note("linesHint"),rowEdit(null));
        for(const r of authored)section.append(renderRow(r));
        section.append(makeTotals(),actions(btn("clear","clear",clear)));
      } else {
        if(stopped)section.append(el("p",T("cleared"),{role:"status"}));
        section.append(actions(btn("start","start",()=>fresh(),true)));
      }
      container.replaceChildren(section);
      if (focus) ([...section.querySelectorAll("[data-cost-focus]")].find(e=>e.getAttribute("data-cost-focus")===focus)??section.querySelector("h2"))?.focus();
    }
    function noteEdit(e) {
      if (!e.target.hasAttribute?.("data-cost-control"))return;
      tracked.add(e.target);
      if(e.target.hasAttribute("data-cost-cash")) {
        gap=null;
        container.querySelector("[data-cost-gap]")?.remove();
        return;
      }
      stale=true;stripFunds();assessments.clear();
      container.querySelector("[data-cost-total]")?.replaceWith(makeTotals());
      for(const n of container.querySelectorAll("[data-cost-assessment]"))n.remove();
    }
    function setLanguage(value) {
      if (destroyed)return;
      const buffers=new Map();
      for (const c of container.querySelectorAll("[data-cost-control]"))if(tracked.has(c))buffers.set(c.getAttribute("data-cost-control"),c.value);
      const details=new Map([...container.querySelectorAll("details[data-cost-open]")].map(e=>[e.getAttribute("data-cost-open"),e.open]));
      language=locale(value);
      render();
      for (const c of container.querySelectorAll("[data-cost-control]")){
        const key=c.getAttribute("data-cost-control");
        if(buffers.has(key)){c.value=buffers.get(key);tracked.add(c);}
      }
      for (const d of container.querySelectorAll("details[data-cost-open]")){
        const key=d.getAttribute("data-cost-open");
        if(details.has(key))d.open=details.get(key);
      }
      for(const k of ["tax","transport"])for(const el of container.querySelectorAll('[data-quote-input="'+k+'"]')) {
        const extra=el.closest("form")?.querySelector('[data-quote-input="'+k+'Extra"]');
        if(extra)extra.closest("label").hidden=el.value!=="extra";
      }
    }
    function revive(e) { if (e.persisted&&!destroyed)clear(); }
    function destroy() {
      if(destroyed)return;
      clear();destroyed=true;
      win?.removeEventListener("pageshow",revive);
      container.removeEventListener("input",noteEdit);container.removeEventListener("change",noteEdit);
      container.replaceChildren();viewInstances.delete(container);
    }
    const api=Object.freeze({setLanguage,clear,destroy,loadExample});
    viewInstances.set(container,api);
    container.addEventListener("input",noteEdit);container.addEventListener("change",noteEdit);
    win?.addEventListener("pageshow",revive);
    if(options.fictional===true)fresh(options.context,options.example===true);
    else render();
    return api;
  }
  return Object.freeze({mount});
});
