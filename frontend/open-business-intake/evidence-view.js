/* An isolated evidence-help view. It does not collect or verify evidence.
 * Load the classic evidence-checklist script first. A trusted host:
 *   1. creates a dedicated OpenBusinessEvidenceChecklist.create(OpenBusinessIntake);
 *   2. invokes begin() with accepted fictional context and opaque place-role keys;
 *   3. just for a supported, explicit opt-in, passes its returned entry:
 * OpenBusinessEvidenceView.mount(node,{fictional:true, language:"te", engine, entry,
 *   onRateReferenceChange: optionalBooleanCallback, reviseDeliveryScope: optionalHostValidator,
 *   selectedRatePractice: true only for the founder's explicit rate choice})
 * returns {setLanguage,clear,destroy}. The view reads closed enum codes and
 * preserves only the opaque draft receipt. The optional rate-only delivery
 * form passes the one broad label to its trusted validator on submit; it is
 * never copied, retained or displayed after submit. A null revision revokes it.
 * Destroy this view before beginning another scope, and mount into a dedicated host.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.OpenBusinessEvidenceView = api;
})(globalThis, function createView() {
  "use strict";
  const F = Object.freeze;
  const locales=["te","hi","en"];
  const roles=F(["selling","operating","delivery"]);
  const jurisdiction=F(["selling","operating"]);
  const definitions=F({
    rate_evidence:F({
      roles,needsRole:true,source:"dated_local_quote",check:"match_exact_item_spec_unit_and_quantity",detail:"rateDetails",
    }),
    policy_evidence:F({
      roles:jurisdiction,needsRole:true,source:"current_competent_authority_publication",
      check:"match_activity_and_governing_area",detail:"policyDetails",
    }),
    location_evidence:F({
      roles:jurisdiction,needsRole:true,source:"official_service_area_reference",
      check:"match_activity_and_responsible_service_area",detail:"locationDetails",
    }),
    funding_evidence:F({
      roles:jurisdiction,needsRole:false,source:"current_provider_terms_disclosure",
      check:"identify_published_scheme_scope_without_selecting_a_provider",detail:"fundingDetails",
    }),
  });
  const mounts=new WeakMap();
  const copy=F({
    title:["ఏది చూసుకోవాలో ఒక సూచన", "क्या जाँचना है, एक सुझाव", "One thing to verify"],
    boundary:["ఈ పేజీ నిజమైన ధర, నిబంధన, కార్యాలయం లేదా అర్హతను నిర్ధారించదు.", "यह पेज असली दाम, नियम, दफ़्तर या पात्रता की पुष्टि नहीं करता।", "This practice does not verify a real price, rule, office, or eligibility."],
    chooseTopic:["ముందు ఒక విషయం ఎంచుకోండి", "पहले एक विषय चुनें", "Choose one topic first"],
    topicField:["చూడాల్సిన విషయం", "जाँच का विषय", "Evidence topic"],
    roleField:["ప్రాంతం రకం", "जगह की भूमिका", "Place role"],
    missingTitle:["ప్రాంతం ఇంకా తెలియదు", "इलाका अभी पता नहीं है", "The locality is still unknown"],
    deliveryLabel:["సామాను రావాల్సిన ఊరు లేదా మార్కెట్ ప్రాంతం", "जहाँ सामान पहुँचना है, वह कस्बा या बाज़ार का इलाका", "Town or market that should receive the supplies"],
    deliveryHelp:["ఊహలో ఓ ఊరు లేదా మార్కెట్ పేరు మాత్రమే రాయండి. సామాను రావాల్సిన ప్రాంతం చెప్పండి. తెచ్చే లేదా అమ్మే చోటు, పూర్తి చిరునామా వద్దు.", "अभ्यास के लिए बस एक काल्पनिक कस्बा या बाज़ार लिखें। जहाँ से सामान लेते या बेचते हैं, वह न लिखें। पूरा पता न दें।", "Use a made-up town or market area only. Not where you source or sell, and no exact address."],
    deliveryInvalid:["ఊరు లేదా మార్కెట్ పేరు మాత్రమే రాయండి. నంబర్లు, వ్యక్తుల పేర్లు లేదా చిరునామా వద్దు.", "सिर्फ़ कस्बे या बाज़ार का नाम लिखें। नंबर, लोगों के नाम या पते न लिखें।", "Enter just a broad town or market area. Don’t enter numbers, names of people or addresses."],
    useDelivery:["ఈ ప్రాంతం వాడండి", "इस इलाके का इस्तेमाल करें", "Use this delivery area"],
    editDelivery:["సామాను రావాల్సిన ప్రాంతం మార్చండి", "सामान पहुँचने का इलाका बदलें", "Change delivery area"],
    addDelivery:["సామాను రావాల్సిన ప్రాంతం రాయండి", "सामान पहुँचने का इलाका लिखें", "Add a delivery area"],
    deliverySupplied:["సామాను రావాల్సిన ప్రాంతం చెప్పారు. అది ఇంకా నిర్ధారణ కాలేదు.", "आपने सामान पहुँचने का इलाका बताया है। इसकी पुष्टि नहीं हुई है।", "You supplied a delivery area. It has not been verified."],
    changeRole:["వేరే ప్రాంతం రకం ఎంచుకోండి", "जगह की भूमिका बदलें", "Change place role"],
    chooseOne:["ఒకటి ఎంచుకోండి", "एक चुनें", "Choose one"],
    rate_evidence:["ప్రాంతానికి సరిపోయే ధర", "इलाके के लिए सही दाम", "A price for the exact area"],
    policy_evidence:["ప్రస్తుత నిబంధన", "अभी का नियम", "A current rule"],
    location_evidence:["ఏ ప్రాంతానికి సేవ వస్తుంది", "किस इलाके में सेवा मिलती है", "Which area a service covers"],
    funding_evidence:["వ్రాతపూర్వక డబ్బు పథకం షరతులు", "वित्त योजना की लिखी हुई शर्तें", "Published funding terms"],
    topicAction:["ఏం చూడాలో చెప్పండి", "बताएँ क्या जाँचना है", "Show what to check"],
    roleTitle:["ఈ విషయం ఏ ప్రాంతానికి సంబంధించినది?", "यह जाँच किस इलाके की है?", "Which place does this check concern?"],
    roleHelp:["ఈ మూడు ప్రాంతాలు ఒకటే అని ఊహించొద్దు.", "इन तीनों जगहों को अपने आप एक न मानें।", "Don't assume these places are the same."],
    selling:["అమ్మే లేదా ఇచ్చే ప్రాంతం", "बेचने या सामान सौंपने का इलाका", "Selling or handover area"],
    operating:["పని చేసే ప్రాంతం", "काम करने का इलाका", "Operating area"],
    delivery:["సామాను రావాల్సిన ప్రాంతం", "जहाँ सामान पहुँचाना है", "Delivery area for supplies"],
    roleAction:["ఈ ప్రాంతం ఆధారంగా చూడండి", "इस जगह के हिसाब से देखें", "Use this place role"],
    missing_selling:["ఎక్కడ అమ్ముతారు లేదా ఇస్తారు? ఆ ఊరు లేదా మార్కెట్ ప్రాంతం మాత్రమే తెలుసుకోండి.", "आप कहाँ बेचेंगे या सामान सौंपेंगे? बस उस कस्बे या बाज़ार का इलाका पता करें।", "Which town or market would you sell or hand over in? Identify just that area."],
    missing_operating:["మీరు ఏ ఊరు లేదా ప్రాంతంలో పని చేస్తారు? పని జరిగే ప్రాంతం మాత్రమే తెలుసుకోండి.", "आप किस कस्बे या इलाके में काम करेंगे? केवल काम होने की जगह पता करें।", "Which town or market would you work in? Identify just the operating area."],
    missing_delivery:["సామాను ఏ ఊరు లేదా ప్రాంతానికి రావాలి? అది అమ్మే ప్రాంతమే అని అనుకోవద్దు.", "सामान किस कस्बे या इलाके तक पहुँचना है? उसे अपने आप बेचने की जगह न मानें।", "Which town or market should receive the supplies? Don't assume it is the selling area."],
    leave:["తెలియకపోతే అలాగే ఉంచండి", "पता नहीं है तो अभी छोड़ें", "Leave it unknown"],
    roleUnknown:["ప్రాంతం ఇంకా తెలియదు. ఈ సాధనలో ఏదీ నిర్ధారించలేదు.", "इलाका अभी पता नहीं है। इस अभ्यास में कोई पुष्टि नहीं हुई।", "The locality is still unknown. Nothing was verified."],
    change:["వేరే విషయం ఎంచుకోండి", "दूसरा विषय चुनें", "Choose a different topic"],
    clear:["సూచన ఖాళీ చేయండి", "जाँच का सुझाव साफ़ करें", "Clear this checklist"],
    cleared:["ఈ సాధన తీసేశాం. ఏదీ నిర్ధారించలేదు.", "अभ्यास साफ़ हुआ। किसी बात की पुष्टि नहीं हुई।", "Checklist cleared. Nothing was verified."],
    unchecked:["ఇంకా నిర్ధారణ లేదు", "अभी पुष्टि नहीं हुई", "Not verified"],
    sourceLabel:["చూడాల్సిన ఆధారం", "किस तरह का स्रोत देखें", "Reference type to look for"],
    validityLabel:["ఏ వివరాలు చూడాలి?", "किन बातों को देखें?", "Details to look for"],
    designated:["ఈ సూచనకు ప్రాంతం రకం", "इस जाँच के लिए जगह की भूमिका", "Place role for this check"],
    generic:["ప్రాంతం ఎంచుకోలేదు; ఇది సాధారణ సూచన.", "कोई इलाका नहीं चुना है; यह सामान्य जाँच है।", "No locality was selected; this is a general check."],
    dated_local_quote:["తేదీ ఉన్న, విడివిడిగా ధరలు చూపే స్థానిక కోట్", "तारीख और अलग-अलग मदों वाला स्थानीय कोटेशन", "A dated, itemized local quote"],
    current_competent_authority_publication:["బాధ్యత ఉన్న అధికార సంస్థ తాజాగా ప్రచురించిన పత్రం", "ज़िम्मेदार सरकारी प्राधिकरण का मौजूदा प्रकाशित दस्तावेज़", "A current publication from the responsible authority"],
    official_service_area_reference:["సేవ అందే ప్రాంతాల అధికారిక జాబితా", "सेवा वाले इलाकों की आधिकारिक सूची", "An official service-area reference"],
    current_provider_terms_disclosure:["ప్రస్తుత పథకం షరతులు వ్రాతపూర్వకంగా ఉన్న పత్రం", "योजना की मौजूदा लिखित शर्तों वाला दस्तावेज़", "The current published terms for the scheme"],
    match_exact_item_spec_unit_and_quantity:["మీకు కావాల్సిన వస్తువు లేదా పని ఏది, ఏ రకం, ఎన్ని యూనిట్లు అన్నది కోట్‌లో సరిగ్గా ఉందో చూడండి.", "देखें कि कोटेशन में वही सामान या काम, उसकी सही किस्म, इकाई और मात्रा है जो आपको चाहिए।", "Check that the quote covers the exact item or job, specification, unit and quantity you need."],
    match_activity_and_governing_area:["పత్రంలో మీరు చేసే పని, అది జరిగే ప్రాంతం రెండూ ఉన్నాయో చూడండి. ఈ సాధనతో నిబంధన వర్తిస్తుందని అనుకోవద్దు.", "देखें प्रकाशित नियम में वही काम और उसका इलाका है या नहीं। अभ्यास से नियम लागू होना तय नहीं होता।", "Check whether the publication covers both the activity and its area. Don't infer that the rule applies."],
    match_activity_and_responsible_service_area:["అధికారిక జాబితాలో మీ పని, దానికి బాధ్యత ఉన్న సేవా ప్రాంతం సరిపోతాయో చూడండి.", "आधिकारिक सूची में वही काम और उसके लिए ज़िम्मेदार सेवा-इलाका देखें।", "Check the official reference for the exact activity and responsible service area."],
    identify_published_scheme_scope_without_selecting_a_provider:["పథకం ప్రచురించిన షరతులు ఏ పనికి వర్తిస్తాయో చూడండి. ఇప్పుడే సంస్థను ఎంచుకోవడం లేదా దరఖాస్తు చేయడం అవసరం లేదు.", "देखें प्रकाशित शर्तों में किस तरह का काम शामिल है। अभी कोई संस्था चुनने या आवेदन करने की ज़रूरत नहीं।", "Check which activity the published scheme covers. This isn't a provider selection or application."],
    rateDetails:["కోట్ తేదీ, ఎప్పటివరకు ఉంటుంది, ఒక్కో దాని ధర, ఎన్ని కావాలి, ఇచ్చే ప్రాంతం, పన్ను, రవాణా. ఖాళీ ఛార్జీని సున్నా అనుకోవద్దు.", "कोटेशन की तारीख, मान्य अवधि, इकाई, मात्रा, पहुँचाने का इलाका, कर और ढुलाई। खाली शुल्क को शून्य न मानें।", "Quote date and validity, unit and quantity, destination, tax and transport. A blank charge is not zero."],
    policyDetails:["పత్రం అమలు తేదీ, ప్రచురించిన అధికార సంస్థ, పని, ప్రాంతం. అర్హత లేదా అనుమతి ఇంకా నిర్ణయం కాలేదు.", "लागू होने की तारीख, ज़िम्मेदार प्राधिकरण, काम और इलाका। पात्रता या अनुमति अभी तय नहीं हुई है।", "Effective date, responsible authority, activity and area. Eligibility or permission is not determined here."],
    locationDetails:["జాబితా తేదీ, సేవ రకం, అది చూపించే ప్రాంతం. పిన్ కోడ్‌తోనే బాధ్యత నిర్ణయించొద్దు.", "सूची की तारीख, सेवा का प्रकार और उसका इलाका। सिर्फ़ पिन कोड से ज़िम्मेदारी न मानें।", "Reference date, type of service, and coverage area. A postal code alone doesn't establish responsibility."],
    fundingDetails:["పత్రం అమలు తేదీ, షరతులు, పథకం పరిధి, వ్రాతపూర్వక ఖర్చులు. ఈ సాధన అర్హత లేదా ఆమోదం నిర్ధారించదు.", "प्रभावी तारीख, शर्तें, योजना का दायरा और लिखे हुए खर्च। यह अभ्यास पात्रता या मंज़ूरी तय नहीं करता।", "Effective date, stated terms and scope, and any published charges. This does not assess approval or eligibility."],
  });
  const allowed = (key) => typeof key==="string" && Object.hasOwn(definitions,key);
  const languageOf = value => {
    const key=typeof value==="string"?value.toLowerCase().split("-")[0]:"";
    return locales.includes(key)?key:"te";
  };
  const notVerified = value => value?.fictional===true && value.evidenceState==="not_verified" && value.value===null;
  function routed(entry,selectedRate){
    const reason=selectedRate?"select_one_explicit_practice_topic":"select_one_routed_topic";
    if (!notVerified(entry) || entry.status!=="choose_topic" || entry.reason!==reason
        || entry.draft?.kind!=="fictional_evidence_checklist_draft" || entry.draft.fictional!==true
        || !Array.isArray(entry.topics) || entry.topics.length<1 || entry.topics.length>4) return null;
    const topics=Array.from(entry.topics);
    return topics.every(allowed)&&new Set(topics).size===topics.length
      && (!selectedRate || (topics.length===1 && topics[0]==="rate_evidence"))?topics:null;
  }

  function mount(container,options={}){
    if (!container || container.nodeType!==1 || !container.ownerDocument) throw new TypeError("Evidence view requires a DOM element");
    mounts.get(container)?.destroy();
    const engine=options.engine, doc=container.ownerDocument, win=doc.defaultView;
    let language=languageOf(options.language), state="hidden", topics=null, draft=null, active=null;
    let chosenTopic="", chosenRole="", closed=false, lastRateReference=false, deliverySupplied=false, deliveryError=false;
    const canSupplyDelivery=typeof options.reviseDeliveryScope==="function";
    const selectedRate=options.selectedRatePractice===true;
    function notifyRateReference(selected){
      if (selected===lastRateReference)return;
      lastRateReference=selected;
      if (typeof options.onRateReferenceChange==="function"){
        try {options.onRateReferenceChange(selected);}
        catch { /* The reference checklist still works without the optional caller. */ }
      }
    }
    if (options.fictional===true && typeof engine?.select==="function" && typeof engine?.clear==="function") {
      const initial=routed(options.entry,selectedRate);
      if (initial) { topics=initial;draft=options.entry.draft;state="topic"; }
    }
    const T=key=>copy[key]?.[locales.indexOf(language)]??"";
    const el=(tag,text,attrs={})=>{
      const n=doc.createElement(tag);
      for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,String(v));
      if (text!=null)n.textContent=text;
      return n;
    };
    const para=(key,cls)=>el("p",T(key),cls?{class:cls}:{});
    const btn=(key,act,action)=>{
      const b=el("button",T(key),{type:"button","data-evidence-action":act});
      b.addEventListener("click",()=>{if(!closed && container.contains(b))action();});
      return b;
    };
    function actions(...children){
      const row=el("div",null,{class:"actions"});row.append(...children);return row;
    }
    function labelSelect(name,key,items,chosen,onChange){
      const l=el("label",null,{class:"field"});
      const select=el("select",null,{"data-evidence-field":name,required:"",autocomplete:"off"});
      for(const k of ["",...items]){
        const o=el("option",T(k||"chooseOne"),{value:k});
        o.selected=k===chosen;select.append(o);
      }
      select.addEventListener("change",()=>onChange(select.value));
      l.append(el("span",T(key)),select);
      return {label:l,control:select};
    }
    function submitForm(key,onSubmit){
      const f=el("form",null,{"data-evidence-form":key});
      f.addEventListener("submit",event=>{event.preventDefault();if(!closed && container.contains(f))onSubmit();});
      return f;
    }
    const submitButton=key=>el("button",T(key),{type:"submit",class:"primary"});
    const h=(tag,key,mark)=>el(tag,T(key),{"data-evidence-focus":mark,tabindex:"-1"});

    function release(invalidate=true){
      if (draft && invalidate){
        try {engine.clear();}
        catch { /* Local state must still be dropped. */ }
      }
      topics=null;draft=null;active=null;chosenRole="";chosenTopic="";
      deliverySupplied=false;deliveryError=false;
    }
    function clear(){
      if (closed)return;
      release();
      state="cleared";
      render("title");
    }
    function closeInvalid(){
      // A superseded receipt must not clear a separately opened newer draft.
      release(false);
      state="hidden";
      render();
    }
    function checkRoleResult(value, role){
      const definition=definitions[chosenTopic];
      if (!value || !notVerified(value) || value.draft!==draft || value.topic!==chosenTopic
          || value.localityRole!==role || !definition) return false;
      return value.status==="check" && value.referenceType===definition.source && value.check===definition.check
        && value.reason==="fictional_checklist_not_a_finding" && value.practiceAmountState==="unknown"
        && (!definition.needsRole || role!==null)
        && (role===null || definition.roles.includes(role));
    }
    function choose(topic,role=null){
      if (!draft || !topics?.includes(topic)) return;
      chosenTopic=topic;chosenRole=role??"";deliveryError=false;
      let answer;
      try {answer=engine.select({draft,selected:true,topic,localityRole:role});}
      catch {closeInvalid();return;}
      if (!notVerified(answer) || answer.draft!==draft || answer.topic!==topic){
        closeInvalid();return;
      }
      if (checkRoleResult(answer,role)){
        active={referenceType:answer.referenceType,check:answer.check,localityRole:answer.localityRole};
        state="check";render("check");return;
      }
      const definition=definitions[topic];
      if (answer.status==="clarify" && answer.clarification==="choose_place_role" &&
          definition.needsRole && role===null) {
        active=null;state="role";render("role");return;
      }
      if (answer.status==="clarify" && answer.clarification==="supply_selected_place_only" &&
          definition.roles.includes(role) && answer.localityRole===role) {
        active=null;state="missing";render("missing");return;
      }
      closeInvalid();
    }
    function reviseDelivery(raw){
      if (!canSupplyDelivery || !draft || chosenTopic!=="rate_evidence" || chosenRole!=="delivery") return false;
      let reply;
      try {reply=options.reviseDeliveryScope(raw);}
      catch {closeInvalid();return false;}
      if (reply?.status==="invalid" && raw!==null) {
        deliveryError=true;
        render("delivery-field");
        return false;
      }
      const reopened=reply?.status==="accepted"?routed(reply.entry,selectedRate):null;
      if (!reopened || reply.entry.draft===draft || reopened.length!==topics.length ||
          !reopened.every((item,index)=>item===topics[index])) {
        closeInvalid();return false;
      }
      draft=reply.entry.draft;
      deliverySupplied=raw!==null;
      return true;
    }
    function switchRole(){
      if (!draft || chosenTopic!=="rate_evidence")return;
      if (deliverySupplied && !reviseDelivery(null))return;
      choose(chosenTopic);
    }
    function replaceDelivery(){
      if (state!=="check" || !deliverySupplied || !reviseDelivery(null))return;
      choose("rate_evidence","delivery");
      container.querySelector('[data-evidence-field="delivery-area"]')?.focus();
    }
    function deliveryForm(){
      const label=el("label",null,{class:"field"});
      const input=el("input",null,{type:"text", maxlength:"60", autocomplete:"off", spellcheck:"false",
        inputmode:"text", enterkeyhint:"done", "data-evidence-field":"delivery-area",
        "aria-describedby":"evidence-delivery-help evidence-delivery-error",
        ...(deliveryError?{"aria-invalid":"true"}:{})});
      label.append(el("span",T("deliveryLabel")),input);
      const form=submitForm("delivery",()=>{
        if (state!=="missing" || chosenTopic!=="rate_evidence" || chosenRole!=="delivery" ||
            !container.contains(form))return;
        const area=input.value;
        input.value="";
        if (reviseDelivery(area))choose("rate_evidence","delivery");
      });
      const help=el("p",T("deliveryHelp"),{id:"evidence-delivery-help",class:"subtext"});
      const error=el("p",deliveryError?T("deliveryInvalid"):"",{id:"evidence-delivery-error",class:"error",role:"status"});
      error.hidden=!deliveryError;
      form.append(help,label,error,actions(submitButton("useDelivery")));
      return form;
    }
    const roleActions=()=> chosenTopic==="rate_evidence"
      ? [btn("changeRole","change-role",switchRole),btn("change","change",again)]
      : [btn("change","change",again)];
    function again(){
      if (!draft)return;
      if (deliverySupplied && !reviseDelivery(null))return;
      let answer;
      try {answer=engine.select({draft,selected:false});}
      catch {closeInvalid();return;}
      if (!notVerified(answer) || answer.draft!==draft || answer.status!=="choose_topic" ||
          answer.reason!=="explicit_topic_selection_required" || !Array.isArray(answer.topics) ||
          answer.topics.length!==topics?.length || !topics.every((key,i)=>answer.topics[i]===key)){
        closeInvalid();return;
      }
      chosenTopic="";chosenRole="";active=null;
      state="topic";render("topic");
    }
    function leave(){
      // Leave the role unresolved. There is no check record to advance, and
      // no code reaches a terminal "verified" state after reading a prompt.
      if (state!=="missing" || !draft)return;
      active=null;state="left_unknown";render("left_unknown");
    }
    function render(focus){
      if (closed)return;
      if (state==="hidden") {
        container.replaceChildren();container.hidden=true;
        notifyRateReference(false);
        return;
      }
      container.hidden=false;
      const section=el("section",null,{class:"surface",lang:language,"data-evidence-view":state});
      section.append(h("h2",state==="cleared"?"cleared":"title","title"));
      if (state!=="cleared") section.append(para("boundary","subtext"));
      if (state==="topic"){
        const picker=labelSelect("topic","topicField",topics,chosenTopic,key=>{chosenTopic=key;});
        const form=submitForm("topic",()=>choose(picker.control.value));
        form.append(picker.label,actions(submitButton("topicAction")));
        section.append(h("h3","chooseTopic","topic"),form);
      } else if (state==="role"){
        const picker=labelSelect("role","roleField",definitions[chosenTopic].roles,chosenRole,key=>{chosenRole=key;});
        const form=submitForm("role",()=>{
          if(definitions[chosenTopic].roles.includes(picker.control.value))choose(chosenTopic,picker.control.value);
        });
        form.append(picker.label,actions(submitButton("roleAction")));
        section.append(h("h3","roleTitle","role"),para("roleHelp","subtext"),form,
          actions(btn("change","change",again)));
      } else if (state==="missing"){
        section.append(h("h3","missingTitle","missing"),el("p",T("missing_"+chosenRole),{"data-evidence-missing-role":chosenRole}));
        if(canSupplyDelivery && chosenTopic==="rate_evidence" && chosenRole==="delivery")section.append(deliveryForm());
        section.append(actions(btn("leave","leave-unknown",leave),...roleActions()));
      } else if (state==="left_unknown") {
        section.append(h("h3","roleUnknown","left_unknown"));
        if(canSupplyDelivery && chosenTopic==="rate_evidence" && chosenRole==="delivery")
          section.append(actions(btn("addDelivery","add-delivery",()=>choose("rate_evidence","delivery"))));
        section.append(actions(...roleActions()));
      } else if (state==="check"){
        const content=el("article",null,{class:"callout","data-evidence-check":active.check,
          "data-evidence-topic":chosenTopic, "data-evidence-state":"not_verified"});
        content.append(h("h3",chosenTopic,"check"),para("unchecked","badge"),
          el("p",T(active.check)),el("p",T("sourceLabel")+": "+T(active.referenceType),{"data-evidence-reference":active.referenceType}),
          active.localityRole===null?para("generic","subtext"):
            el("p",T("designated")+": "+T(active.localityRole),{"data-evidence-role":active.localityRole}),
          el("p",T("validityLabel")+": "+T(definitions[chosenTopic].detail),{class:"subtext"}));
        if(deliverySupplied && active.localityRole==="delivery"){
          content.append(para("deliverySupplied","subtext"));
          section.append(content,actions(btn("editDelivery","edit-delivery",replaceDelivery),...roleActions()));
        }else section.append(content,actions(...roleActions()));
      }
      if(state!=="cleared")section.append(actions(btn("clear","clear",clear)));
      container.replaceChildren(section);
      notifyRateReference(state==="check" && chosenTopic==="rate_evidence"
        && active?.referenceType==="dated_local_quote");
      if(focus){
        const where=[...section.querySelectorAll("[data-evidence-focus]")].find(node=>node.getAttribute("data-evidence-focus")===focus);
        (focus==="delivery-field"?section.querySelector('[data-evidence-field="delivery-area"]'):
          where??section.querySelector("h2"))?.focus();
      }
    }
    function onRestore(e){if(e.persisted&&draft)clear();}
    function destroy(){
      if(closed)return;
      closed=true;
      release();
      notifyRateReference(false);
      container.replaceChildren();container.hidden=true;
      win?.removeEventListener("pageshow",onRestore);
      mounts.delete(container);
    }
    const api=F({clear,destroy,setLanguage(value){if(!closed){language=languageOf(value);render();}}});
    mounts.set(container,api);
    win?.addEventListener("pageshow",onRestore);
    if (selectedRate && draft) choose("rate_evidence");
    else render();
    return api;
  }
  return F({mount});
});
