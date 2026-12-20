'use strict';
const $ = id => document.getElementById(id);
const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const langNames={te:'తెలుగు',hi:'हिन्दी',en:'English'};
const validLang=v=>Object.hasOwn(langNames,v)?v:'te';
const lsControl=(lang,label)=>'<label class="language"><span class="lang-label">'+esc(label)+'</span><select id="lang" aria-label="'+esc(label)+'">'+Object.entries(langNames).map(([k,v])=>'<option lang="'+k+'" value="'+k+'" '+(lang===k?'selected':'')+'>'+v+'</option>').join('')+'</select></label>';
const brand='<span class="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="11" fill="#204937"/><path d="M8 25c7-1 9-11 16-14-1 9-6 15-15 16m9-2c3-5 8-7 14-7-2 7-8 11-15 10" fill="#e9deb1"/></svg>SahayakAI</span>';
const shellTop=(l,label)=>'<header class="bar"><div class="bar-inner">'+brand+'<div class="bar-tools">'+lsControl(l,label)+'</div></div></header>';
const button=(id,label,cls='',extra='')=>'<button type="button" data-do="'+esc(id)+'" class="'+esc(cls)+'" '+extra+'>'+esc(label)+'</button>';
const money=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:p%100?2:0,maximumFractionDigits:2}).format(p/100);
const art='<svg class="art" viewBox="0 0 330 245" aria-hidden="true"><circle cx="173" cy="127" r="89" fill="#315d44"/><path d="M38 204h245M67 212h193" fill="none" stroke="#8aab87" stroke-width="2"/><path d="M101 140h144l-10 55q-63 21-122 0z" fill="#d6b67f" stroke="#fcdfac" stroke-width="3"/><path d="M90 145q81-31 164 0-82 25-164 0" fill="#9ea78a" stroke="#f3e3bc" stroke-width="3"/><g fill="#f4e9cb" stroke="#a89972" stroke-width="2"><ellipse cx="140" cy="138" rx="28" ry="12"/><ellipse cx="195" cy="135" rx="27" ry="11"/><ellipse cx="172" cy="151" rx="26" ry="10"/></g><g stroke="#ddd5a9" stroke-width="3" fill="none" stroke-linecap="round"><path d="M133 115c-18-20 13-22 6-47m29 47c-16-26 16-34 4-59m26 51c-8-12 9-19 8-36"/><path d="M103 155q-30-12-29 3 0 10 28 11m139-13q30-12 28 3 0 8-26 10"/></g></svg>';
function announce(text){$('live').textContent=text;}
function firstFocus(){const el=document.querySelector('main h1');if(el){el.tabIndex=-1;el.focus({preventScroll:true});}window.scrollTo(0,0);}
