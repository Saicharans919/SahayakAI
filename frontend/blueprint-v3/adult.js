/* One local adult-guest rehearsal. No provider, authentication, ledger, or queue adapter. */
'use strict';
const F=FIXTURE, pages=[...F.tasks.map(x=>x.id),'bill','plan','mixed'];
const ALLOW=new Set(['start','resume','child','listen','locality','remember','privacy','cache','reset','correct','once','baseline','pin','samplePin','confirmPlace','skip','food','finance','misread','recalc','paid','cancel','retry','download','print','cake','sport',...pages.map(x=>'page:'+x)]);
const KEY='sahayak.practice.v3.navigation.v1';
function readNav(){try{const d=JSON.parse(sessionStorage.getItem(KEY));return d&&Object.hasOwn(langNames,d.lang)&&pages.includes(d.page)?{lang:d.lang,page:d.page}:null;}catch{return null;}}
function clearNav(){try{sessionStorage.removeItem(KEY);}catch{}}
function blank(){return {started:false,page:'cash',lang:'te',hidden:false,cached:false,remember:false,place:'new',corrected:false,retainQuestion:false,desk:'food',pack:F.bill.ocr_rehearsal.printed_unit_paise,billState:'review',mixed:'',note:''};}
let s=blank(), resume=readNav();
const local=k=>textFor(k,s.lang), t=obj=>obj[s.lang], b=(id,key,cls='',ex='')=>button(id,local(key),cls,ex),
  c=(inner,warn=false)=>'<div class="callout'+(warn?' warn':'')+'">'+inner+'</div>', E=esc;
const provisional=()=>F.money.total_paise-reserve();
const reserve=()=>s.corrected?F.money.corrected_reserve_paise:F.money.reserve_paise;
const amounts=(p,lang=s.lang)=>s.hidden?textFor('hidden',lang):money(p);
const inCache=()=>s.cached||!navigator.onLine;
const row=(key,val,cls='')=>'<div class="row '+cls+'"><span>'+E(local(key))+'</span><strong>'+E(val)+'</strong></div>';
const actions=h=>'<div class="actions">'+h+'</div>';
const note=k=>'<p class="muted">'+E(local(k))+'</p>';
const dates=e=>E(t(e.value))+'<br><small>'+E(local('sourceDate'))+' · <time>'+E(e.as_of)+'</time></small>';
function refs(ids){return ids.map(id=>{const r=F.sources.find(x=>x.id===id);return '<p><strong>'+E(r.publisher)+'</strong><br><span class="ref">'+E(r.url)+'</span></p>';}).join('');}
function evidence(ids){const e=F.evidence, record=inCache()?e.cached_demo:e.current_demo;
return '<details><summary>'+E(local('evidence'))+'</summary><span class="tag">'+E(local(inCache()?'cached':'newer'))+'</span>'+c(dates(record))+'<p>'+E(t(e.notice))+'</p><details><summary>'+E(local('compare'))+'</summary>'+[e.cached_demo,e.current_demo].map(x=>'<p><b>'+E(t(x.label))+'</b><br>'+dates(x)+'</p>').join('')+'</details><p class="eyebrow">'+E(local('reference'))+'</p>'+refs(ids)+'</details>';}
function nav(){return F.tasks.map((x,i)=>'<button type="button" data-do="page:'+x.id+'" class="step-btn '+(s.page===x.id?'active':'')+'" '+(s.page===x.id?'aria-current="step"':'')+'><span class="step-num">0'+(i+1)+'</span><span class="step-copy">'+E(t(x.title))+'</span></button>').join('');}
function names(p){return t(F.tasks.find(x=>x.id===p)?.title||{en:textFor(p,'en'),hi:textFor(p,'hi'),te:textFor(p,'te')});}
function mobileNav(){return '<label class="mobile-nav fields">'+E(local('navigation'))+'<select id="mobilePage">'+pages.map(p=>'<option value="'+p+'" '+(p===s.page?'selected':'')+'>'+E(names(p))+'</option>').join('')+'</select></label>';}
function options(){return '<details id="options"><summary>'+E(local('switches'))+'</summary>'+note('quiet')+actions(b('listen','speak')+b('privacy',s.hidden?'unmask':'private','', 'aria-pressed="'+s.hidden+'"')+b('cache',inCache()?'online':'offline','', 'aria-pressed="'+inCache()+'"')+b('remember',s.remember?'stayOff':'stay','', 'aria-pressed="'+s.remember+'"'))+note('stayInfo')+actions(b('child','play')+b('reset','reset','danger'))+'</details>';}
function slip(){return '<section class="slip"><p class="eyebrow">'+E(local('slip'))+' · 01</p><h2>'+E(t(F.scenario.title))+'</h2>'+row('budget',amounts(provisional()),'em')+row('placeStatus',s.place==='confirmed'?t(F.location.candidate_label):local('notYet'))+'</section>';}
function sidebar(){return '<aside class="side">'+slip()+'<div class="desktop-steps"><p class="eyebrow">'+E(local('work'))+'</p><h2>'+E(local('steps'))+'</h2><nav class="step-list" aria-label="'+E(local('steps'))+'">'+nav()+'</nav></div><h2>'+E(local('tools'))+'</h2>'+actions(['bill','plan','mixed'].map(x=>b('page:'+x,x,s.page===x?'selected':'')).join(''))+options()+'<p class="caption">'+E(local('ledger'))+'</p></aside>';}
function landing(){return '<main class="frame landing"><section class="stage"><div class="intro"><span class="stamp">'+E(local('badge'))+'</span><h1>'+E(local('hero'))+'</h1><p>'+E(local('intro'))+'</p>'+b('start','start','primary')+(resume?actions(b('resume','resume')):'')+'</div>'+art+'</section><div class="landing-secondary"><section class="small-panel"><p class="eyebrow">'+E(local('field'))+'</p><h2>'+E(local('safe'))+'</h2>'+note('safeText')+'</section><section class="small-panel"><p class="eyebrow">'+E(local('badge'))+'</p><h2>'+E(local('child'))+'</h2>'+note('childIntro')+b('child','play')+'</section></div></main>';}
function moneyPanel(){return '<div class="list">'+row('total',amounts(F.money.total_paise))+row('reserve',amounts(reserve()))+row('budget',amounts(provisional()),'em')+'</div>'+note('other')+actions(s.corrected?b('baseline','resetBudget'):b('correct','adjust'))+(s.corrected?c(E(local('corrected'))):'')+(s.retainQuestion?'<p>'+E(t(F.money.remember_prompt))+'</p>'+b('once','notRemember'):'')+'<details><summary>'+E(local('open'))+'</summary><blockquote class="quote">'+E(s.hidden?local('privacyNote'):t(F.scenario.opening))+'</blockquote></details>';}
function place(){const L=F.location;let h='<p>'+E(t(F.tasks[3].next))+'</p>';
if(s.place==='new'||s.place==='unknown'){h+='<div class="fields"><label for="pin">'+E(local('pinLabel'))+'</label><input id="pin" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="500032"></div>'+actions(b('pin','look','primary')+b('samplePin','pinSample')+b('skip','skip'));if(s.place==='unknown')h+=c(E(local('noMatch')),true);}
if(s.place==='new'||s.place==='unknown')h+='<details><summary>'+E(local('typedPlace'))+'</summary><label for="town">'+E(local('typedPlace'))+'</label><input id="town" autocomplete="off" maxlength="40">'+actions(b('locality','lookupPlace'))+'</details>';
if(s.place==='candidate'){h+=c(E(t(L.candidate_label))+' · '+E(L.pin))+'<p>'+E(t(L.question))+'</p>'+actions(b('confirmPlace','confirmPlace','primary')+b('skip','skip'));}
if(s.place==='confirmed')h+=c(E(t(L.candidate_label))+' · '+E(L.pin)+'<br>'+E(local('confirmed')));
if(s.place==='skipped')h+=c(E(local('skipped')))+actions(b('samplePin','pinSample'));
return h+note('unknown')+evidence(['postal_snapshot','foscos_officer','dfs_finance']);}
function rehearsal(){const o=F.office;return note('desk')+actions(['food','finance'].map(k=>button(k,t(o[k].label),s.desk===k?'selected':'','aria-pressed="'+(s.desk===k)+'"')).join(''))+'<blockquote class="quote">'+E(t(o[s.desk].question))+'</blockquote>'+(s.desk==='food'?'<p>'+E(t(o.script))+'</p>':'')+note('unknown')+evidence(o[s.desk].source_ids);}
function task(){const i=F.tasks.findIndex(x=>x.id===s.page),x=F.tasks[i];const body={cash:moneyPanel,borrowing:()=>'<p>'+E(t(x.next))+'</p>'+evidence(['dfs_finance']),food_registration:()=>'<p>'+E(t(x.next))+'</p>'+evidence(['foscos_activity','foscos_officer']),selling_location:place,rehearsal};
return '<p class="eyebrow">'+E(local('plain'))+' · 0'+(i+1)+' / 05</p><h1>'+E(t(x.title))+'</h1><span class="tag">'+E(local('status_'+x.id))+'</span>'+body[x.id]()+'<div class="rule"></div>'+actions(i<4?b('page:'+F.tasks[i+1].id,'next','primary'):b('page:bill','nextTools','primary'));}
function bill(){if(s.billState==='cancelled')return c(E(local('cancelled')))+actions(b('page:plan','plan','primary')+b('retry','retry'));
let h=note('quote');if(s.hidden)return h+c(E(local('privacyNote')))+actions(button('cancel',t(F.bill.cancel),'danger'));
const sum=F.bill.rows.reduce((n,r)=>n+r.quantity*(r.id==='packaging'?s.pack:r.unit_paise),0), gap=Math.max(0,sum-provisional());
h+='<div class="list">'+F.bill.rows.map(r=>'<div class="row"><span>'+E(t(r.label))+'</span><strong>'+E(money(r.id==='packaging'?s.pack:r.unit_paise))+'</strong></div>').join('')+row('printed',money(F.bill.total_paise))+row('preview',money(sum),'em')+row('budget',money(provisional()))+'</div>';
if(sum!==F.bill.total_paise)h+=c(E(local('mismatch')),true);
h+=gap?c('<strong>'+E(local('gap'))+': '+E(money(gap))+'</strong><br>'+E(t(F.bill.alternatives)),true):c(E(local('within')));
h+='<div class="fields"><label for="pack">'+E(local('edit'))+'</label><input id="pack" inputmode="decimal" autocomplete="off" maxlength="10" value="'+E((s.pack/100).toFixed(s.pack%100?2:0))+'"></div>'+actions(b('recalc','recalc')+b('misread','readError'))+actions(button('cancel',t(F.bill.cancel),'danger')+b('paid','paid'))+(s.billState==='reported'?c(E(local('paidReply'))):'')+note('cancelNone');return h;}
function planBlocks(){return [s.lang,s.lang==='en'?'te':'en'].map(l=>{const W=k=>textFor(k,l);return {lang:l,title:F.plan.title[l],intro:W('noSend'),lines:[...(s.hidden?[W('hidden')]:[W('total')+': '+money(F.money.total_paise),W('reserve')+': '+money(reserve()),W('budget')+': '+money(provisional())]),W('other'),...F.plan.steps.map(v=>v[l]),W('unknown'),W('reference')+': '+F.plan.source_ids.map(id=>F.sources.find(r=>r.id===id).publisher).join('; ')]};});}
function planHtml(){return planBlocks().map(z=>'<section lang="'+z.lang+'"><h2>'+E(z.title)+'</h2><p>'+E(z.intro)+'</p><ul>'+z.lines.map(q=>'<li>'+E(q)+'</li>').join('')+'</ul></section>').join('');}
function other(){let h='';if(s.page==='bill')h=bill();if(s.page==='plan')h=note('noSend')+'<div class="plan">'+planHtml()+'</div>'+actions(b('download','download','primary')+b('print','print'));
if(s.page==='mixed')h=note('scope')+actions(b('cake','cake')+b('sport','sport'))+(s.mixed?c(E(local(s.mixed==='cake'?'cakeReply':'sportReply'))):'');
return '<p class="eyebrow">'+E(local('field'))+'</p><h1>'+E(local(s.page))+'</h1>'+h+'<div class="rule"></div>'+b('page:cash','back');}
function render(focus=false){document.documentElement.lang=s.lang; document.title=(s.started?names(s.page):local('field'))+' · SahayakAI';
const current=s.started?'<main class="frame"><div class="hero-row"><span class="tag">'+E(local('badge'))+'</span><span class="caption">'+E(local(inCache()?'cached':'quiet'))+'</span></div>'+mobileNav()+'<div class="grid"><article class="sheet">'+(F.tasks.some(x=>x.id===s.page)?task():other())+(s.note?'<p role="status" class="notice">'+E(local(s.note))+'</p>':'')+'</article>'+sidebar()+'</div></main>':landing();
$('app').innerHTML=shellTop(s.lang,local('language'))+current+(s.started&&s.page==='plan'?'<div class="print-only">'+planHtml()+'</div>':'');
if(focus)firstFocus(); if(s.remember&&s.started){try{sessionStorage.setItem(KEY,JSON.stringify({lang:s.lang,page:s.page}));}catch{s.remember=false;}}}
function parsePaise(txt){const v=txt.trim();if(!/^\d{1,6}(?:\.\d{1,2})?$/.test(v))return null;const [a,b='']=v.split('.');return Number(a)*100+Number(b.padEnd(2,'0'));}
let activeSpeech=null;
function stopReading(){if(activeSpeech&&window.speechSynthesis){window.speechSynthesis.cancel();}activeSpeech=null;}
function listen(){stopReading();if(s.hidden){s.note='privacyAudio';render();return;}
const synth=window.speechSynthesis,voice=synth?.getVoices().find(v=>v.localService===true&&v.lang.split(/[-_]/)[0].toLowerCase()===s.lang);
if(!voice||!window.SpeechSynthesisUtterance){s.note='audioUnavailable';render();announce(local('audioUnavailable'));return;}
const msg=document.querySelector('article.sheet')?.innerText||'';const utterance=new SpeechSynthesisUtterance(msg.slice(0,1400));utterance.voice=voice;utterance.lang=voice.lang;activeSpeech=utterance;
const control=document.querySelector('[data-do="listen"]');if(control){control.textContent=local('stopVoice');control.focus();}
utterance.onend=()=>{if(activeSpeech===utterance){activeSpeech=null;if(control?.isConnected)control.textContent=local('speak');}};
utterance.onerror=()=>{if(activeSpeech===utterance){activeSpeech=null;s.note='audioUnavailable';render();announce(local('audioUnavailable'));}};synth.speak(utterance);}
function dispatch(id){if(!ALLOW.has(id))return;if(!s.started&&!['start','resume','child'].includes(id))return;s.note='';if(id==='listen'){if(activeSpeech){stopReading();render();}else listen();return;}stopReading();let focus=true,opts=false;
if(id==='child'){const l=s.lang;clearNav();s=blank();resume=null;$('app').replaceChildren();location.replace('lesson.html#'+l);return;}
if(id==='start'){const l=s.lang;clearNav();resume=null;s=blank();s.lang=l;s.started=true;}
else if(id==='resume'&&resume){s=blank();s.lang=resume.lang;s.page=resume.page;s.hidden=true;s.remember=true;s.started=true;}
else if(id==='reset'){const l=s.lang;clearNav();s=blank();resume=null;$('app').replaceChildren();location.hash=l;location.reload();return;}
else if(id.startsWith('page:')){s.page=id.slice(5);}
else if(id==='privacy'){s.hidden=!s.hidden;opts=true;}
else if(id==='remember'){s.remember=!s.remember;if(!s.remember){clearNav();resume=null;}opts=true;}
else if(id==='cache'){s.cached=!s.cached;opts=true;}
else if(id==='correct'&&s.page==='cash'){s.corrected=true;s.retainQuestion=true;}
else if(id==='once'&&s.page==='cash'){s.retainQuestion=false;s.note='memento';}
else if(id==='baseline'&&s.page==='cash'){s.corrected=false;s.retainQuestion=false;}
else if(s.page==='selling_location'&&['pin','samplePin','locality','skip','confirmPlace'].includes(id)){if(id==='pin')s.place=$('pin')?.value.trim()===F.location.pin?'candidate':'unknown';
else if(id==='samplePin')s.place='candidate';else if(id==='locality'){const v=($('town')?.value||'').trim().toLocaleLowerCase();s.place=Object.values(F.location.candidate_label).some(x=>x.toLocaleLowerCase()===v)?'candidate':'unknown';}else if(id==='skip')s.place='skipped';else if(s.place==='candidate')s.place='confirmed';}
else if(s.page==='rehearsal'&&['food','finance'].includes(id))s.desk=id;
else if(s.page==='mixed'&&['cake','sport'].includes(id))s.mixed=id;
else if(s.page==='bill'){if(id==='cancel'){s.billState='cancelled';s.pack=F.bill.ocr_rehearsal.printed_unit_paise;}
else if(id==='retry'){s.billState='review';}else if(s.billState!=='cancelled'&&!s.hidden){if(id==='misread')s.pack=F.bill.ocr_rehearsal.misread_unit_paise;else if(id==='paid')s.billState='reported';else if(id==='recalc'){const p=parsePaise($('pack')?.value||'');if(p===null){s.note='invalid';}else s.pack=p;}}}
else if(id==='download'&&s.page==='plan'){const data=planBlocks().map(x=>x.title+'\n'+x.intro+'\n'+x.lines.map(v=>'• '+v).join('\n')).join('\n\n');const u=URL.createObjectURL(new Blob(['\uFEFF'+data],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=u;a.download='sahayak-sample-plan-'+s.lang+'.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),3000);return;}
else if(id==='print'&&s.page==='plan'){window.print();return;}else return;
render(focus);if(opts){const o=$('options');if(o){o.open=true;o.querySelector('[data-do="'+id+'"]')?.focus();}}}
document.addEventListener('click',e=>{const a=e.target.closest('[data-do]');if(a)dispatch(a.dataset.do);});
document.addEventListener('change',e=>{if(e.target.id==='lang'){stopReading();s.lang=validLang(e.target.value);render();$('lang').focus();}if(e.target.id==='mobilePage')dispatch('page:'+e.target.value);});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&['pin','pack'].includes(e.target.id)){e.preventDefault();dispatch(e.target.id==='pin'?'pin':'recalc');}});
window.addEventListener('pagehide',stopReading);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopReading();});
window.addEventListener('online',()=>render());window.addEventListener('offline',()=>render());
window.addEventListener('pageshow',e=>{if(e.persisted){stopReading();location.replace('index.html');}});
const entry=window.juryAdultEntry;delete window.juryAdultEntry;
s.lang=validLang(entry?.lang);if(entry?.op==='resume'&&resume)dispatch('resume');else dispatch('start');
