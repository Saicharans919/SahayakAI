/* Standalone business-cost host. The cost view owns the editable local rule flow. */
'use strict';
(() => {
  const locales = ['te','hi','en'];
  const copy = {
    language: ['భాష','भाषा','Language'],
    reset: ['ఆపి, వివరాలు తుడిచేయండి','रोकें और साफ़ करें','Stop and clear'],
    tag: ['ఖర్చుల సాధన','खर्च का अभ्यास','Cost practice'],
    title: ['ఒక్క చిన్న ప్రయత్నానికి ఎంత ఖర్చు?','एक छोटी शुरुआत में कितना खर्च होगा?','What would one small trial cost?'],
    notice: ['కల్పిత సాధన మాత్రమే. ఇవి నిజమైన ధరలు, ఖర్చులు లేదా బిల్లులు కావు.','सिर्फ़ काल्पनिक अभ्यास। ये असली दाम, खर्च या बिल नहीं हैं।','Fictional practice only. These are not real prices, expenses or bills.'],
    offline: ['ఇంటర్నెట్ అవసరం లేదు','इंटरनेट की ज़रूरत नहीं','No internet needed'],
    idea: ['ఏ పని ఖర్చు చూసుకోవాలి?','किस काम का खर्च समझना है?','What business idea would you like to cost?'],
    ideaHelp: ['మీ ఆలోచనను మీ మాటల్లో రాయండి. వ్యాపారం ఏదైనా సరే.','अपने आइडिया को अपने शब्दों में लिखें। कोई भी कारोबार हो सकता है।','Write it in your own words. Any fictional business idea is fine.'],
    ideaHint: ['ఉదా: కార్యక్రమాల కోసం బోర్డులు అద్దెకు ఇవ్వడం','जैसे: छोटे कार्यक्रमों के लिए बोर्ड किराये पर देना','For example: Rent display boards for small events'],
    start: ['నా ఖర్చులు చూసుకుందాం','मेरे खर्च का अभ्यास शुरू करें','Start my cost practice'],
    example: ['కల్పిత ఖర్చు ఉదాహరణ','काल्पनिक खर्च का उदाहरण','Try a fictional cost example'],
    workTitle: ['ఈ సాధనలో ఖర్చులు','इस अभ्यास का खर्च','Costs for this practice'],
    edit: ['ఆలోచన మార్చండి','आइडिया बदलें','Change the idea'],
    workHint: ['తెలియని ధరను ఖాళీగా వదిలేయండి. అది సున్నా కాదు.','अनजान दाम खाली छोड़ें। उसका मतलब शून्य नहीं है।','Leave unknown prices blank. Unknown does not mean zero.'],
    privacy: ['కల్పిత వివరాలే వాడండి. పేర్లు, ఫోన్ నంబర్లు, పూర్తి చిరునామాలు, ఖాతా వివరాలు రాయొద్దు.','काल्पनिक जानकारी ही लिखें। नाम, फ़ोन, पूरा पता या खाते की जानकारी न दें।','Use fictional inputs only. Leave out names, phone numbers, exact addresses and account details.'],
    limits: ['ఇక్కడ ఏదీ దాచం, పంపం లేదా చెల్లించం. పేజీ మూసినా మళ్లీ తెరిచినా వివరాలు పోతాయి.','यहाँ कुछ सहेजा, भेजा या चुकाया नहीं जाता। पेज बंद या रीफ़्रेश करने पर जानकारी मिट जाती है।','Nothing is saved, sent or paid. Closing or refreshing clears the practice.'],
    needed: ['మీ కల్పిత ఆలోచన రాయండి లేదా ఉదాహరణ చూడండి.','काल्पनिक आइडिया लिखें या उदाहरण आज़माएँ।','Enter a fictional idea or try the optional example.'],
    private: ['ఆ వివరాన్ని తుడిచేశాం. పేరు, నంబరు, ఖాతా లేకుండా సాధారణంగా రాయండి.','वह जानकारी हटा दी गई है। नाम, नंबर या खाता लिखे बिना दोबारा कोशिश करें।','That entry was cleared. Try again without a name, contact or account detail.'],
    invalid: ['చిన్న వాక్యంలో సాధారణ మాటలు రాయండి.','सादे शब्दों में एक छोटा वाक्य लिखें।','Use one short line of plain text.'],
    notLoaded: ['సాధన ఫైళ్లు ఒకే ఫోల్డర్‌లో ఉంచి పేజీ మళ్లీ తెరవండి.','अभ्यास की सभी फ़ाइलें साथ रखकर पेज दोबारा खोलें।','Keep the practice files in their original folders and reopen this page.'],
    cleared: ['వివరాలు తుడిచేశాం. ఏదీ దాచలేదు.','जानकारी हटा दी गई है। कुछ नहीं सहेजा गया।','Practice cleared. Nothing was saved.'],
    edited: ['పాత సాధన ఖర్చులు తుడిచేశాం.','पिछले अभ्यास के खर्च साफ़ कर दिए गए।','Previous practice costs were cleared.'],
    exampleIdea: ['చిన్న కార్యక్రమాలకు బోర్డులు అద్దెకు ఇవ్వడం','छोटे कार्यक्रमों के लिए बोर्ड किराये पर देना','Rent display boards for small events'],
  };
  const id = name => document.getElementById(name);
  const idea = id('business-idea'), error = id('form-error'), container = id('cost-mount');
  const forbiddenControls = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u202A-\u202E\u2066-\u2069]/u;
  const privateText = /[\p{L}\p{N}.+_-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}|(?:^|[^\d])(?:\+?91[ .-]?)?[6-9](?:[ ().-]?\d){9}(?!\d)|(?:^|[^\d])\d{4}[ -]?\d{4}[ -]?\d{4}(?!\d)|(?:\b(?:password|otp|api[ -]?key)\b)\s*[:=]\s*\S+/iu;
  // One-time UI preference only. Consume the exact token on this file, and
  // never copy query text, founder context, or a handoff receipt.
  function initialUiLocale(){
    const clean=location.href.split(/[?#]/u,1)[0];
    const suffix=location.href.slice(clean.length);
    if(!suffix)return 'te';
    const match=locales.find(code=>suffix==='#ui='+code);
    try {history.replaceState(null,'',clean);}
    catch {return 'te';}
    return match || 'te';
  }
  let language = initialUiLocale(), stage = 'entry', mounted = null, errorKey = '';
  const T = key => copy[key]?.[locales.indexOf(language)] ?? '';
  const announce = key => { id('announcement').textContent = T(key); };
  function setError(key = '') {
    errorKey = key;
    error.textContent = T(key);
    error.hidden = !key;
    if (key) idea.setAttribute('aria-invalid','true');
    else idea.removeAttribute('aria-invalid');
  }
  function applyLanguage() {
    document.documentElement.lang = language;
    document.title = 'SahayakAI | '+T('tag');
    document.querySelectorAll('[data-t]').forEach(node => { node.textContent = T(node.dataset.t); });
    idea.placeholder = T('ideaHint');
    setError(errorKey);
  }
  function setStage(next) {
    stage = next;
    id('entry').hidden = next !== 'entry';
    id('work').hidden = next !== 'work';
    id('work').dataset.stage = next;
  }
  function destroy() {
    try { mounted?.destroy(); }
    finally {
      mounted = null;
      container.replaceChildren();
    }
  }
  function reset({ clearIdea = true, focus = true, message = 'cleared' } = {}) {
    destroy();
    if (clearIdea) idea.value = '';
    setError();
    setStage('entry');
    announce(message);
    if (focus) idea.focus();
  }
  function open(example = false) {
    const value = example ? T('exampleIdea') : idea.value;
    if (!value.trim()) { setError('needed'); idea.focus(); return; }
    if (value.length > 450 || forbiddenControls.test(value)) {
      idea.value='';
      setError('invalid');
      idea.focus();
      return;
    }
    if (privateText.test(value)) {
      idea.value='';
      setError('private');
      idea.focus();
      return;
    }
    if (typeof globalThis.LocalQuotePreview?.preview !== 'function'
        || typeof globalThis.BusinessCostHandoff?.create !== 'function'
        || typeof globalThis.LocalNumbers?.parseQuantity !== 'function'
        || typeof globalThis.LocalNumbers?.parseRupees !== 'function'
        || typeof globalThis.BusinessCostPracticeView?.mount !== 'function') {
      setError('notLoaded');
      idea.focus();
      return;
    }
    destroy();
    try {
      mounted = globalThis.BusinessCostPracticeView.mount(container,{
        fictional:true, language, context:{idea:value}, example,
      });
      if (!mounted || typeof mounted.destroy !== 'function' || typeof mounted.setLanguage !== 'function') {
        destroy();
        setError('notLoaded');
        idea.focus();
        return;
      }
    } catch {
      destroy();
      setError('notLoaded');
      idea.focus();
      return;
    }
    if (example) idea.value = '';
    setError();
    announce('');
    setStage('work');
    id('work-title').focus();
  }

  id('start-form').addEventListener('submit', event => { event.preventDefault(); open(false); });
  id('cost-example').addEventListener('click', () => open(true));
  id('stop').addEventListener('click', () => reset());
  id('edit-idea').addEventListener('click', () => reset({ clearIdea:false, message:'edited' }));
  container.addEventListener('click', event => {
    if (!event.target.closest?.('[data-cost-action="clear"]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    reset();
  }, true);
  id('language').addEventListener('change', event => {
    language = locales.includes(event.target.value) ? event.target.value : 'te';
    event.target.value = language;
    applyLanguage();
    if (stage === 'work') mounted?.setLanguage(language);
  });
  idea.addEventListener('input', () => setError());
  window.addEventListener('pagehide', () => reset({ focus:false,message:'' }));
  window.addEventListener('pageshow', event => { if (event.persisted) reset({ focus:false,message:'' }); });
  id('language').value = language;
  reset({ focus:false,message:'' });
  applyLanguage();
})();
