/* Fictional quote comparison: local-only preview, never an order or recommendation. */
'use strict';
(() => {
const C={
  title:'రెండు ధరలు, ఒకే లెక్క|दो दाम, एक जैसा हिसाब|Two quotes, one yardstick',
  lead:'ఒకే వస్తువు, పరిమాణం, ఇచ్చే చోటు ఉన్నప్పుడే మొత్తం ధరలను పోల్చండి. పన్ను, రవాణా కలిశాయో చూడండి.|एक ही सामान, मात्रा और पहुँचाने की जगह पर कुल दाम मिलाएँ। देखें कर और ढुलाई शामिल हैं या नहीं।|Compare totals only for the same item, quantity, and delivery destination. Check tax and transport before comparing.',
  demo:'కల్పిత ధరలు · సాధన మాత్రమే|काल्पनिक दाम · सिर्फ़ अभ्यास|Fictional quotes · practice only',
  lang:'భాష|भाषा|Language', intro:'ఏది పోల్చాలి?|क्या तुलना करें?|What are we comparing?',
  introHelp:'ముందు మీకు కావాల్సిన వస్తువు, ఎక్కడికి రావాలి, ఎన్ని కావాలి అన్నది పెట్టండి. రెండు ఉదాహరణ ధరలు అలాగే ఉండాలి.|पहले सामान, उसकी मात्रा और पहुँचाने की जगह तय करें। दोनों उदाहरण इन्हीं शर्तों पर होने चाहिए।|Set the item, quantity, and delivery destination. Both offers must match those terms.',
  destination:'ఇచ్చే ప్రాంతం|पहुँचाने का इलाका|Delivery destination',
  origin:'వస్తువు బయలుదేరే ప్రాంతం|सामान भेजने का इलाका|Dispatch locality',
  market:'కొనే పద్ధతి|खरीदने का तरीका|Market channel',
  retail:'చిల్లర|खुदरा|Retail', wholesale:'టోకు|थोक|Wholesale', direct:'తయారీదారు నుంచి|निर्माता से सीधे|Direct from maker',
  contextDate:'ఏ తేదీకి పోల్చాలి?|किस तारीख पर तुलना करें?|Compare as of',
  observed:'ధర చెప్పిన తేదీ|दाम बताने की तारीख|Quote date',
  valid:'ధర ఉండే చివరి తేదీ|दाम कब तक मान्य है|Valid through',
  spec:'వస్తువు వివరాలు|सामान का ब्योरा|Item specification',
  container250:'మూత ఉన్న 250 మి.లీ. సాధారణ డబ్బా|ढक्कन वाला 250 मि.ली. सादा डिब्बा|Plain 250 mL container with lid',
  container500:'మూత ఉన్న 500 మి.లీ. సాధారణ డబ్బా|ढक्कन वाला 500 मि.ली. सादा डिब्बा|Plain 500 mL container with lid',
  label40:'40 మి.మీ. తెల్ల కాగితం లేబుల్|40 मि.मी. का सफ़ेद कागज़ का लेबल|Plain white 40 mm paper label',
  unit:'ధర చెప్పే కొలత|दाम की इकाई|Price unit',
  item:'ఒక్క వస్తువు|एक नग|One item', pack:'25 వస్తువుల ప్యాక్|25 नग का पैक|Pack of 25 items',
  quantity:'ఎన్ని వస్తువులు లేదా ప్యాక్‌లు?|कितने नग या पैक?|Number of units',
  price:'ఒక్క యూనిట్ ధర (₹)|प्रति इकाई दाम (₹)|Unit price (₹)',
  tax:'పన్ను|कर|Tax', transport:'రవాణా|ढुलाई|Transport',
  included:'ధరలో కలిసింది|दाम में शामिल|Included in price',
  extra:'వేరుగా కలపాలి|अलग से जोड़ें|Add separately',
  unknown:'ఇంకా తెలియదు|अभी पता नहीं|Not known yet',
  choose:'ఎంచుకోండి|चुनें|Choose',
  gachibowli:'గచ్చిబౌలి|गच्चीबौली|Gachibowli', markapur:'మార్కాపురం|मार्कापुर|Markapur',
  taxAdd:'పన్ను మొత్తం (₹)|कुल कर (₹)|Total tax for this quantity (₹)',
  transportAdd:'రవాణా మొత్తం (₹)|कुल ढुलाई (₹)|Total transport for this quantity (₹)',
  charges:'వేరుగా ఉంటే ఈ మొత్తం పరిమాణానికి పడే అదనపు ఖర్చు ఇవ్వండి. సున్నా అని తెలిసినప్పుడు మాత్రమే 0 రాయండి.|अगर अलग है, तो इस पूरी मात्रा का अतिरिक्त खर्च लिखें। शून्य होने की जानकारी हो तभी 0 लिखें।|Enter extra charges for the entire quoted quantity, not per item. Use 0 only when a charge is explicitly zero.',
  venueA:'మొదటి ధర|पहला दाम|First quote', venueB:'రెండో ధర|दूसरा दाम|Second quote',
  sample:'కల్పిత ధరలు తెరవండి|काल्पनिक दाम भरें|Load fictional quotes', reset:'ఖాళీ చేయండి|साफ़ करें|Clear answers', compare:'ధరలు పోల్చండి|दाम मिलाएँ|Compare quotes',
  output:'పోలిక|तुलना|Comparison', empty:'రెండు ధరలు నింపి పోల్చండి. అప్పటివరకు ఏ మొత్తం చూపించం.|दो दाम भरकर तुलना करें। उससे पहले कोई कुल नहीं दिखेगा।|Enter two quotes and compare. No totals appear before that.',
  matched:'ఒకే షరతుల ధరలు|एक जैसी शर्तों के दाम|Totals on the same terms',
  matchedHelp:'పన్ను, రవాణా కలిపిన మొత్తం ఇది. ధర తక్కువగా ఉన్నా కొనాలనే సలహా కాదు.|इन कुल रकमों में कर और ढुलाई शामिल हैं। कम दाम खरीदने की सलाह नहीं है।|These totals include tax and transport. A lower total is not a recommendation to buy.',
  blocked:'ఇంకా పోల్చలేం|अभी तुलना नहीं हो सकती|Not comparable yet',
  notCurrent:'వివరాలు మారాయి. మళ్లీ పోల్చండి.|ब्योरा बदला है। फिर तुलना करें।|Details changed. Compare again.',
  quantityHint:'1–500: 0–9 లేదా ౦–౯. రెండూ కలపొద్దు.|1–500: 0–9 या ०–९। दोनों न मिलाएँ।|Whole numbers 1–500. Use 0–9.',
  moneyHint:'12.50 లేదా ౧౨.౫౦. అంకెలు కలపొద్దు; కామాలు, + లేదా − వద్దు.|12.50 या १२.५०। अंक न मिलाएँ; कॉमा, + या − न लगाएँ।|Use 0–9 and a dot (12.50). No commas or signs.',
  numberQuantity:'1 నుంచి 500 వరకు ఒకే రకం అంకెలతో రాయండి.|1 से 500 तक एक ही तरह के अंक लिखें।|Enter one whole number from 1 to 500.',
  numberRupees:'చుక్క తర్వాత రెండు అంకెల వరకు రాయండి. గరిష్టం ₹999999.99.|दशमलव के बाद दो अंक तक लिखें। अधिकतम ₹999999.99।|Enter up to 999999.99 with at most two decimals.',
  numberSwitch:'భాష మారింది. ఈ సంఖ్యను సరిచేసి మళ్లీ పోల్చండి.|भाषा बदल गई है। यह संख्या दोबारा लिखकर तुलना करें।|The language changed. Edit this number before comparing.',
  invalidContext:'పోలిక కోసం తేదీ, పరిమాణం (1–500) పెట్టండి.|तुलना के लिए तारीख और मात्रा (1–500) दें।|Enter an as-of date and a quantity from 1 to 500.',
  unavailable:'లెక్క తెరుచుకోలేదు. పేజీ, దాని ఫైళ్లు ఒకే ఫోల్డర్‌లో ఉన్నాయో చూడండి.|गणना नहीं खुली। पेज और बाकी फ़ाइलें एक फ़ोल्डर में रखें।|The calculator did not load. Keep the page and its companion files together.',
  noMatch:'ఇచ్చిన వివరాలను మరోసారి చూడండి. పూర్తి ధర లేకుండా తక్కువ ధర చెప్పం.|ब्योरा फिर जाँचें। पूरी कीमत के बिना कोई कम दाम नहीं बताएँगे।|Check the entries again. Without complete terms, no lower quote is shown.',
  verify:'ముందు ఏం అడగాలి?|पहले क्या पूछें?|What to confirm first',
  confirm:'ఈ పరిమాణం ఇదే చోటుకు ఇచ్చే పూర్తి ధర ఎంత? పన్ను, రవాణా ఇందులోనేనా? ఈ ధర ఎప్పటివరకు ఉంటుంది?|इस मात्रा को इसी जगह पहुँचाने का पूरा दाम क्या है? कर और ढुलाई शामिल हैं? दाम कब तक मान्य है?|What is the full delivered price for this quantity? Are tax and transport included, and how long is the quote valid?',
  policy:'ఇవి నిజమైన మార్కెట్ ధరలు కావు. పేర్లు లేదా సంప్రదింపు వివరాలు తీసుకోం. ఏదీ పంపం, కొనుగోలు చేయం. పేజీ మళ్లీ తెరిస్తే వివరాలు పోతాయి.|ये असली बाज़ार के दाम नहीं हैं। नाम या संपर्क का ब्योरा नहीं लिया जाता। कुछ भेजा या खरीदा नहीं जाता। पेज फिर खोलने पर जवाब मिट जाते हैं।|These are not market prices. No names or contact details are collected. Nothing is sent or purchased. Refreshing clears the practice.',
  f_destination:'ఇచ్చే ప్రాంతం సరిపోలలేదు.|पहुँचाने का इलाका मेल नहीं खाता।|Delivery destination does not match.',
  f_origin:'వస్తువు ఎక్కడి నుంచి వస్తుందో ఎంచుకోండి.|सामान कहाँ से आएगा, चुनें।|Choose a dispatch locality.',
  f_spec:'వస్తువు వివరాలు సరిపోలలేదు.|सामान का ब्योरा मेल नहीं खाता।|Item specifications do not match.',
  f_unit:'ఒక్క వస్తువా, ప్యాకా అన్నది సరిపోలలేదు.|नग या पैक की इकाई मेल नहीं खाती।|Price units do not match.',
  f_quantity:'ధర చెప్పిన పరిమాణం సరిపోలలేదు.|जिस मात्रा का दाम है, वह मेल नहीं खाती।|Quoted quantity does not match.',
  f_channel:'కొనే పద్ధతి సరిపోలలేదు.|खरीदने का तरीका मेल नहीं खाता।|Market channel does not match.',
  f_expired:'పోలిక తేదీకి ఈ ధర గడువు ముగిసింది.|तुलना की तारीख तक यह दाम मान्य नहीं रहा।|Quote expired before the comparison date.',
  f_date:'ధర తేదీ, చివరి తేదీ సరిగా ఉన్నాయో చూడండి.|दाम की और उसकी अंतिम तारीख जाँचें।|Check both quote dates and their order.',
  f_future:'పోలిక తేదీ తర్వాత చెప్పిన ధర ఇది.|यह दाम तुलना की तारीख के बाद बताया गया था।|Quote is dated after the comparison date.',
  f_price:'ఒక్క యూనిట్ ధర తెలియాలి.|प्रति इकाई दाम चाहिए।|A valid unit price is needed.',
  f_tax:'పన్ను కలిసిందా, వేరే అయితే ఎంత అన్నది తెలియాలి.|कर शामिल है या अलग, और कितना, यह पता करें।|Confirm whether tax is included or enter its extra amount.',
  f_transport:'రవాణా కలిసిందా, వేరే అయితే ఎంత అన్నది తెలియాలి.|ढुलाई शामिल है या अलग, और कितनी, यह पता करें।|Confirm whether transport is included or enter its extra amount.',
  f_unavailable:'ఈ ధర లెక్కకు సరిపోలేదు.|यह दाम गणना की शर्तों में नहीं आता।|This quote did not meet the calculator’s evidence checks.',
  qtyLine:'పోల్చిన పరిమాణం|तुलना की मात्रा|Quantity compared',
  difference:'మొత్తాల తేడా|कुल रकम का अंतर|Difference in totals',
};
const locales=['te','hi','en'], languages={te:'తెలుగు',hi:'हिन्दी',en:'English'};
const areas=['gachibowli','markapur'], markets=['retail','wholesale','direct'];
const specs=['container250','container500','label40'], units=['item','pack'];
const charges=['unknown','included','extra'];
const sampleObserved='2026-12-18', sampleValid='2026-12-23';
const protoSpec={container250:'container',container500:'container',label40:'label'};
const keys=['origin','destination','channel','spec','unit','quantity','observed','valid','price','tax','tax-extra','transport','transport-extra'];
const quoteInitial=()=>Object.fromEntries(keys.map(k=>[k,k==='tax'||k==='transport'?'unknown':'']));
function initial(lang='te') {
  return {lang,context:{destination:'gachibowli',market:'retail',spec:'container250',unit:'item',quantity:'10',asOf:'2026-12-20'},
    a:quoteInitial(),b:quoteInitial(),result:null,dirty:false,numberIssues:{},numberHolds:new Map()};
}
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
let s=initial(initialUiLocale());
const T=k=>C[k]?.split('|')[locales.indexOf(s.lang)]??k;
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);
const quoteNumbers=[['quantity','quantity'],['price','rupees'],['tax-extra','rupees'],['transport-extra','rupees']];
const numberFields=[['quantity','quantity'],...['a','b'].flatMap(id=>quoteNumbers.map(([key,kind])=>[key+'-'+id,kind]))];
const bounds={quantity:{min:1,max:500},rupees:{maxPaise:99999999}};
const currency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:0});
function rupeeParts(paise){
 const exact=BigInt(paise), remainder=exact%100n;
 return [exact/100n,remainder===0n?'':'.'+String(remainder).padStart(2,'0')];
}
const rupeesText=paise=>rupeeParts(paise).join('');
const rupee=paise=>{const [whole,fraction]=rupeeParts(paise);return currency.format(whole)+fraction;};
function parserReady(){
 return typeof globalThis.LocalNumbers?.parseQuantity==='function'&&typeof globalThis.LocalNumbers?.parseRupees==='function';
}
function parseNumber(kind,raw,language=s.lang){
 if(!parserReady())return {status:'invalid',value:null};
 const scope={...bounds[kind],locale:language};
 const parsed=kind==='quantity'?LocalNumbers.parseQuantity(raw,scope):LocalNumbers.parseRupees(raw,scope);
 return {status:parsed.status,value:kind==='quantity'?parsed.value:parsed.paise};
}
function typedNumber(id,kind,raw){
 if(s.numberHolds.get(id)===raw)return {value:null,problem:'numberSwitch'};
 const parsed=parseNumber(kind,raw);
 return parsed.status==='ok'?{value:parsed.value,problem:''}:
   {value:null,problem:kind==='quantity'?'numberQuantity':'numberRupees'};
}
const validDate=x=>/^\d{4}-\d{2}-\d{2}$/.test(x) && !x.startsWith('0000') && Number.isFinite(Date.parse(x)) && new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const field=(id,key,html,after='')=>'<div class="field"><label for="'+id+'">'+E(T(key))+'</label>'+html+after+'</div>';
function select(id,key,options,current,allowBlank=false){
 const choices=(allowBlank?['',...options]:options).map(x=>'<option value="'+E(x)+'"'+(x===current?' selected':'')+'>'+E(T(x||'choose'))+'</option>').join('');
 return field(id,key,'<select id="'+id+'">'+choices+'</select>');
}
const input=(id,key,value,type='text',extra='')=>field(id,key,'<input id="'+id+'" type="'+type+'" value="'+E(value)+'" autocomplete="off" '+extra+'>');
const button=(action,key,primary=false)=>'<button type="button"'+(primary?' class="primary"':'')+' data-action="'+action+'">'+E(T(key))+'</button>';
function numberInput(id,key,value,kind){
 const hintId=id+'-number-hint', errorId=id+'-number-error', issue=s.numberIssues[id];
 const desc=hintId+' '+errorId+(kind==='rupees'?' charges':'');
 const html='<input type="text" id="'+id+'" value="'+E(value)+'" autocomplete="off" spellcheck="false" data-quote-number="'+kind+'" inputmode="'+
   (kind==='quantity'?'numeric':'decimal')+'" aria-describedby="'+desc+'"'+(issue?' aria-invalid="true"':'')+'>';
 const help='<small id="'+hintId+'" class="number-hint" data-quote-number-hint>'+E(T(kind==='quantity'?'quantityHint':'moneyHint'))+'</small>'+
   '<small id="'+errorId+'" class="number-error" role="alert" data-quote-number-error'+(issue?'':' hidden')+'>'+E(T(issue||''))+'</small>';
 return field(id,key,html,help);
}
const cash=(id,key,value)=>numberInput(id,key,value,'rupees');
const qty=(id,key,value)=>numberInput(id,key,value,'quantity');
const qlabel=id=>id==='a'?'venueA':'venueB';
function renderQuote(id) {
 const q=s[id], key=k=>k+'-'+id;
 const add=(k,lab)=>'<div id="'+key(k+'-row')+'"'+(q[k]==='extra'?'':' hidden')+'>'+cash(key(k+'-extra'),lab,q[k+'-extra'])+'</div>';
 return '<section class="quote-card" data-quote-id="'+id+'" aria-labelledby="title-'+id+'"><h3 id="title-'+id+'" tabindex="-1"><span class="quote-badge" aria-hidden="true">'+id.toUpperCase()+'</span>'+E(T(qlabel(id)))+'</h3><div class="inputs">'+
  select(key('origin'),'origin',areas,q.origin,true)+select(key('destination'),'destination',areas,q.destination,true)+
  select(key('channel'),'market',markets,q.channel,true)+select(key('spec'),'spec',specs,q.spec,true)+
  select(key('unit'),'unit',units,q.unit,true)+qty(key('quantity'),'quantity',q.quantity)+
  input(key('observed'),'observed',q.observed,'date')+input(key('valid'),'valid',q.valid,'date')+
  '<div class="wide">'+cash(key('price'),'price',q.price)+'</div>'+
  select(key('tax'),'tax',charges,q.tax)+add('tax','taxAdd')+
  select(key('transport'),'transport',charges,q.transport)+add('transport','transportAdd')+
 '</div></section>';
}
function data() {
 const ctx=s.context;
 const ids=['a','b'];
 const originCheck=(id,tags)=>'<li data-finding="'+E(tags)+'" data-finding-quote="'+id+'"><strong>'+E(T(qlabel(id)))+':</strong> '+E(T('f_'+tags))+'</li>';
 if(!s.result) return '<p class="empty">'+E(T(s.dirty?'notCurrent':'empty'))+'</p>';
 const {findings, totals, general}=s.result;
 if(!totals) {
   return '<div class="callout warn"><p><strong>'+E(T('blocked'))+'</strong></p>'+
   (general?'<p>'+E(T(general))+'</p>':'')+
    (ids.some(id=>findings[id].length)?'<ul class="issues">'+ids.map(id=>findings[id].map(code=>originCheck(id,code)).join('')).join('')+'</ul>':'')+
   '</div><h3>'+E(T('verify'))+'</h3><p>'+E(T('confirm'))+'</p>';
 }
 const stat=id=>'<div class="stat" data-total="'+id+'"><strong>'+E(T(qlabel(id)))+'</strong><p class="amount" data-landed="'+id+'">'+E(rupee(totals[id]))+'</p></div>';
 return '<p class="callout"><strong>'+E(T('matched'))+'</strong><br>'+E(T('matchedHelp'))+'</p>'+
  '<div class="totals">'+stat('a')+stat('b')+'</div>'+
  '<p class="result"><strong>'+E(T('difference'))+':</strong> '+E(rupee(Math.abs(totals.a-totals.b)))+'</p>'+
  '<p class="hint small">'+E(T('qtyLine')+': '+ctx.quantity+' · '+T(ctx.unit)+' · '+T(ctx.destination)+' · '+T(ctx.market))+'</p>';
}
function resultMarkup() {
 const status=s.result?(s.result.totals?'matched':'blocked'):'empty';
 return '<section class="card" id="result" data-comparison="'+status+'" role="status" aria-live="polite" aria-atomic="true" aria-labelledby="result-title"><h2 id="result-title" tabindex="-1">'+E(T('output'))+'</h2>'+data()+'</section>';
}
function render(focus='') {
 const ctx=s.context;
 document.documentElement.lang=s.lang;document.title='SahayakAI | '+T('title');
 $('app').innerHTML='<header class="bar"><div class="wrap bar-inner"><p class="brand"><span class="mark" aria-hidden="true">S</span>SahayakAI</p>'+
  '<label class="locale" for="language">'+E(T('lang'))+' <select id="language">'+locales.map(k=>'<option value="'+k+'" lang="'+k+'"'+(s.lang===k?' selected':'')+'>'+E(languages[k])+'</option>').join('')+'</select></label></div></header>'+
  '<section class="header"><div class="wrap"><p class="kicker">'+E(T('demo'))+'</p><h1>'+E(T('title'))+'</h1><p>'+E(T('lead'))+'</p></div></section>'+
  '<main class="wrap"><div class="card"><form id="quote-form" novalidate><h2>'+E(T('intro'))+'</h2><p class="hint">'+E(T('introHelp'))+'</p><div class="inputs">'+
  select('destination','destination',areas,ctx.destination)+select('market','market',markets,ctx.market)+
  select('spec','spec',specs,ctx.spec)+select('unit','unit',units,ctx.unit)+qty('quantity','quantity',ctx.quantity)+
  input('asOf','contextDate',ctx.asOf,'date')+'</div><p id="charges" class="hint small">'+E(T('charges'))+'</p>'+
  '<div class="actions">'+button('sample','sample')+button('reset','reset')+'</div><div class="matrix">'+renderQuote('a')+renderQuote('b')+'</div>'+
  '<div class="apply"><button type="submit" class="primary" data-action="compare">'+E(T('compare'))+'</button></div></form></div>'+
  resultMarkup()+'<p class="footer hint small">'+E(T('policy'))+'</p></main>';
 if(focus)$(focus)?.focus();
}
function saveForm(){
 for(const k of Object.keys(s.context))s.context[k]=$(k).value;
 for(const id of ['a','b'])for(const k of keys)s[id][k]=$(k+'-'+id).value;
}
function readNumbers(){
 s.numberIssues={};
 const read=(id,kind,raw)=>{
   const entry=typedNumber(id,kind,raw);
   if(entry.problem)s.numberIssues[id]=entry.problem;
   return entry.value;
 };
 const numbers={quantity:read('quantity','quantity',s.context.quantity)};
 for(const id of ['a','b']){
   numbers[id]={};
   for(const [key,kind] of quoteNumbers){
     if((key==='tax-extra'&&s[id].tax!=='extra')||(key==='transport-extra'&&s[id].transport!=='extra'))continue;
     numbers[id][key]=read(key+'-'+id,kind,s[id][key]);
   }
 }
 return numbers;
}
// Separate comparability prerequisites from engine pricing; show every unmet term in the UI.
function inspect(q,ctx,values,quantity){
 const terms=[['destination','destination'],['channel','market'],['spec','spec'],['unit','unit'],['quantity','quantity']];
 const problems=terms.filter(([row,target])=>row==='quantity'?(values.quantity===null||quantity===null||values.quantity!==quantity):q[row]!==ctx[target]).map(([k])=>k);
 if(!areas.includes(q.origin))problems.push('origin');
 if(values.price===null)problems.push('price');
 if(!validDate(q.observed)||!validDate(q.valid)||q.observed>q.valid)problems.push('date');
 else if(validDate(ctx.asOf)){
   if(q.valid<ctx.asOf)problems.push('expired');
   if(q.observed>ctx.asOf)problems.push('future');
 }
 for(const c of ['tax','transport']){
   if(q[c]!=='included'&&(q[c]!=='extra'||values[c+'-extra']===null))problems.push(c);
 }
 return problems;
}
function quote(id,q,values) {
 const charge=k=>q[k]==='extra'?{mode:'extra',extraPaise:values[k+'-extra']}:{mode:q[k]};
 return {synthetic:true,sourceType:'primary_quote',sourceRef:'fictional-quote-'+id,originId:q.origin,
  destinationId:q.destination,channel:q.channel,itemRef:protoSpec[q.spec],specRef:q.spec,unit:q.unit,quantity:values.quantity,
  observedOn:q.observed,validThrough:q.valid,unitPaise:values.price,tax:charge('tax'),transport:charge('transport')};
}
function calc(numbers) {
 const ctx=s.context,ids=['a','b'];
 if(!numbers||typeof globalThis.LocalQuotePreview?.preview!=='function')return {findings:{a:[],b:[]},general:'unavailable',totals:null};
 const finder=Object.fromEntries(ids.map(id=>[id,inspect(s[id],ctx,numbers[id],numbers.quantity)]));
 if(!validDate(ctx.asOf)||numbers.quantity===null)return {findings:finder,general:'invalidContext',totals:null};
 if(ids.some(id=>finder[id].length))return {findings:finder,general:'noMatch',totals:null};
 const totals={};
 for(const id of ids){
   try{
     const q=quote(id,s[id],numbers[id]), input={asOf:ctx.asOf,destinationId:ctx.destination,
       rows:[{id:'quoted-'+id,phase:'recurring',itemRef:protoSpec[ctx.spec],specRef:ctx.spec,unit:ctx.unit,quantity:numbers.quantity,quotes:[q]}]};
     const r=globalThis.LocalQuotePreview.preview(input).rows[0];
     if(r?.status==='priced'&&Number.isSafeInteger(r.knownPaise)&&r.knownPaise>=0) totals[id]=r.knownPaise;
     else finder[id].push('unavailable');
   }catch{finder[id].push('unavailable');}
 }
 return {findings:finder,general:null,totals:ids.every(id=>Number.isSafeInteger(totals[id]))?totals:null};
}
function setLanguage(value){
 saveForm();
 const next=locales.includes(value)?value:'te';
 if(next!==s.lang)for(const [id,kind] of numberFields){
   const raw=$(id).value;
   if(raw!==''&&(parseNumber(kind,raw).status==='invalid'||parseNumber(kind,raw,next).status==='invalid'))
     s.numberHolds.set(id,raw);
   if(s.numberHolds.get(id)===raw)s.numberIssues[id]='numberSwitch';
 }
 s.lang=next;render('language');
}
function acceptMatchedNumbers(numbers){
 s.context.quantity=String(numbers.quantity);
 for(const id of ['a','b'])for(const [key,kind] of quoteNumbers){
   const value=numbers[id][key];
   if(!Number.isSafeInteger(value))continue;
   s[id][key]=kind==='quantity'?String(value):rupeesText(value);
   s.numberHolds.delete(key+'-'+id);
 }
 s.numberHolds.delete('quantity');
}
document.addEventListener('change',e=>{
 const id=e.target.id;
 if(id==='language'){setLanguage(e.target.value);return;}
 const match=/^(tax|transport)-(a|b)$/.exec(id);
 if(match)$(match[1]+'-row-'+match[2]).hidden=e.target.value!=='extra';
 if(e.target.closest('#quote-form')&&s.result){s.result=null;s.dirty=true;$('result').outerHTML=resultMarkup();}
});
document.addEventListener('input',e=>{
 if(e.target.hasAttribute('data-quote-number')){
   const id=e.target.id;
   s.numberHolds.delete(id);delete s.numberIssues[id];
   e.target.removeAttribute('aria-invalid');
   const issue=$(id+'-number-error');issue.textContent='';issue.hidden=true;
 }
 if(e.target.closest('#quote-form')&&s.result){s.result=null;s.dirty=true;$('result').outerHTML=resultMarkup();}
});
document.addEventListener('click',e=>{
 const b=e.target.closest('button[type=button][data-action]');if(!b)return;
 const a=b.dataset.action;
 if(a==='reset'){s=initial(s.lang);render('destination');return;}
 if(a!=='sample')return;
 saveForm();
 const k=s.context,numeric=typedNumber('quantity','quantity',k.quantity);
 const qty=numeric.value===null?'10':String(numeric.value);
 const base={origin:k.destination,destination:k.destination,channel:k.market,spec:k.spec,unit:k.unit,quantity:qty,
   observed:sampleObserved,valid:sampleValid,tax:'included','tax-extra':'',transport:'included','transport-extra':''};
 const pack=k.unit==='pack';
 s.a={...base,price:pack?'200':'8'};
 s.b={...base,origin:k.destination==='gachibowli'?'markapur':'gachibowli',price:pack?'175':'7',transport:'extra','transport-extra':'20'};
 // A deliberate example replaces the quote rows, not an invalid typed context.
 s.numberIssues=numeric.problem?{quantity:numeric.problem}:{};
 for(const [id] of numberFields)if(id!=='quantity')s.numberHolds.delete(id);
 if(numeric.value!==null){s.context.quantity=qty;s.numberHolds.delete('quantity');}
 s.result=null;s.dirty=false;render('title-a');
});
document.addEventListener('submit',e=>{
 if(e.target.id!=='quote-form')return;
 e.preventDefault();saveForm();
 const parsed=parserReady()?readNumbers():null;
 s.result=calc(parsed);
 if(s.result.totals)acceptMatchedNumbers(parsed);
 s.dirty=false;render('result-title');
});
window.addEventListener('pageshow',e=>{if(e.persisted){s=initial(s.lang);render('destination');}});
render();
})();
