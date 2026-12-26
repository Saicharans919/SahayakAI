"use strict";
// Offline, per-page fixture. No input is sent, stored, recorded, or used for a payment.
const D=document, $=id=>D.getElementById(id);
const modes=['a','b','c'], langs=['te','hi','en'];
const initial=()=>({cash:FIX.money.total_paise/100,home:FIX.money.reserve_paise/100,plan:false,area:'',entry:null,history:[],cost:4,price:8});
const model={...initial(),lang:'te',mode:'a',view:'home',quiet:false,private:false,draft:null,msg:''};
const query=new URLSearchParams(location.search);
if(modes.includes(query.get('v')))model.mode=query.get('v');
if(langs.includes(query.get('lang')))model.lang=query.get('lang');
model.private=model.mode==='c';
const t=k=>COPY[k][model.lang];
const wrap=(tag,body,attr='')=>'<'+tag+(attr?' '+attr:'')+'>'+body+'</'+tag+'>';
const btn=(act,label,cls='',more='')=>wrap('button',label,'type="button" data-act="'+act+'" class="'+cls+'" '+more);
const row=(label,value)=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>';
const num=n=>model.private?t('hidden'):new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n);
const valid=(v,allowZero=false)=>typeof v==='string'&&/^\d{1,8}$/.test(v)&&(allowZero||Number(v)>0);
const field=(id,key,value)=>'<label class="field" for="'+id+'">'+t(key)+'</label><input id="'+id+'" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="off" value="'+(/^\d{0,8}$/.test(String(value))?value:'')+'">';
const h=(key,n=1)=>wrap('h'+n,t(key));const par=(str,cls='')=>wrap('p',str,cls?'class="'+cls+'"':'');
const group=items=>wrap('div',items.join(''),'class="actions"');const hint=(str,cls='notice')=>wrap('div',par(str),'class="'+cls+'"');
const arts={
  plan:'<path d="M9 27h70v25H9z" fill="#b4cea6"/><path d="M15 24h56l11 9H25Z" fill="#e4ecd6"/><path d="M24 31h56v24H24z" fill="#6c9379"/><path d="M42 25l12 2v28H43z" fill="#f7dc93"/><path d="M12 53h50l6 8H16z" fill="#bb7961"/>',
  office:'<path d="M9 31l34-18 34 18z" fill="#8ca5a0"/><path d="M15 32h56v6H15zm-3 26h63v5H12z" fill="#365c53"/><path d="M20 38h8v20h-8zm18 0h8v20h-8zm19 0h8v20h-8z" fill="#e2c689"/><circle cx="43" cy="26" r="4" fill="#ecddae"/>',
  bill:'<path d="M24 10h37v52l-5-3-5 3-5-3-5 3-5-3-5 3-7-4z" fill="#f7edcf"/><path d="M30 22h23m-23 8h23m-23 8h13m-13 10h20" fill="none" stroke="#47665b" stroke-width="3"/><circle cx="63" cy="47" r="10" fill="#bc7650"/>',
  price:'<path d="M12 40q31-13 62 0-5 20-32 21Q18 57 12 40" fill="#708f83"/><path d="M15 39q3-15 16-15 12 0 15 13" fill="#eee8c7"/><path d="M36 37q8-19 18-15 14 4 17 16" fill="#faefd1"/><path d="M23 18q-5-6 1-11m20 11q-5-6 0-12m19 13q-5-6 0-11" fill="none" stroke="#a6774b" stroke-width="2"/>'
};
const svg=(view,body,cls)=>'<svg class="'+cls+'" aria-hidden="true" focusable="false" viewBox="'+view+'">'+body+'</svg>';
const tiles=()=>wrap('div',['plan','price','office','bill'].map(k=>btn(k,svg('0 0 88 70',arts[k],'art')+t(k))).join(''),'class="tiles"');
const mic=svg('0 0 32 32','<rect x="12" y="3" width="8" height="16" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 13v3a8 8 0 0016 0v-3M16 24v4m-5 0h10" fill="none" stroke="currentColor" stroke-width="2"/>','icon');
const title=k=>par(model.private?t('protected'):t('kitchen'),'eyebrow')+h(k);
const back=()=>btn('home',t('home'));const footerLinks=(...keys)=>group([back(),...keys.map(k=>btn(k,t(k)))]);
const next=()=>!model.plan?'plan':!model.area?'office':'bill';
function home(){
 if(model.mode==='a')return title('voiceTitle')+(model.private?'':par(t('voiceSub'),'quote'))+(model.quiet?hint(t('quietText')):group([btn('voice',mic+t('sample'),'accent bigvoice')])+par(t('sampleNote'),'lede'))+group(['plan','price','office','bill'].map(k=>btn(k,t(k))));
 if(model.mode==='b')return title('pickTitle')+par(t('pickSub'),'lede')+tiles()+(!model.quiet?group([btn('voice',t('problems'))]):'');
 const steps=['plan','office','bill','price'];return title('resumeTitle')+par(t(model.private?'protected':'resumeSub'),'lede')+group([btn(next(),t('continue')+' · '+t(next()),'primary')])+wrap('ol',steps.map((k,i)=>wrap('li',wrap('span',String(i+1),'class="mark" aria-hidden="true"')+btn(k,t(k)+' · '+t((k==='plan'&&model.plan)||(k==='bill'&&model.entry)||(k==='office'&&model.area)?'done':'toDo')))).join(''),'class="timeline"')+(!model.quiet?group([btn('voice',t('problems'))]):'');
}
function notebook(){return par(t('notesSub'),'eyebrow')+h('notes',2)+(model.private?hint(t('protected')):par(t('idea'),'lede')+wrap('dl',row(t('allMoney'),num(model.cash))+row(t('reserve'),num(model.home))+row(t('cap'),num(model.cash-model.home)))+par(t(model.plan?'planKept':'draft'),'stamp')+par(model.entry?t(model.entry.kind)+': '+num(model.entry.amount):t('noBill')))+group([btn('restart',t('reset'))]);}
function privacyEdit(){return hint(t('unhide'))+group([btn('privacy',t('show'),'primary'),back()]);}
function entryForm(k,inputs,submit){return '<form novalidate data-form="'+k+'">'+inputs+wrap('button',t(submit),'type="submit" class="primary"')+'</form>';}
function plan(){const d=model.draft;return title('budgetTitle')+par(t('budgetTip'),'lede')+(model.private?privacyEdit():model.view==='plan-review'?h('review',2)+wrap('dl',row(t('allMoney'),num(+d.cash))+row(t('reserve'),num(+d.home))+row(t('cap'),num(+d.cash-d.home)))+group([btn('keepPlan',t('setPlan'),'primary'),btn('editPlan',t('edit')),btn('cancel',t('cancel'))]):entryForm('plan',field('cash','allMoney',d.cash)+field('homeMoney','reserve',d.home),'check')+group([btn('cancel',t('cancel'))]));}
function price(){return title('price')+par(t('priceIntro'),'lede')+(model.private?privacyEdit():wrap('dl',row(t('unitCost'),num(model.cost))+row(t('sell'),num(model.price))+row(t('margin'),num(model.price-model.cost)))+group([btn('down',t('minus'),'',model.price<=0?'disabled':''),btn('up',t('plus'),'',model.price>=1000?'disabled':'')])+footerLinks('plan','bill'));}
function office(){
 const chips=group([btn('local',t('same'),'primary'),btn('unknown',t('other'))]);
 let part=par(t('postal'),'stamp')+par(t('postalSub'),'lede')+chips;
 if(model.area){part=hint(t(model.area==='same'?'confirmed':'unknown'))+h('desk',2)+par(FIX.office.script[model.lang],'quote')+par(FIX.office.food.question[model.lang],'lede')+['current','cached'].map(k=>{const e=FIX.evidence[k];return par(e.label[model.lang]+' · '+e.as_of+': '+e.value[model.lang]);}).join('')+'<a class="button" rel="noopener noreferrer" target="_blank" href="'+FIX.sources.foscos_officer+'">'+FIX.office.food.label[model.lang]+' · FoSCoS ↗</a>'+par(t('notVerified'),'lede')+
   (model.area==='same'?'<a class="button" rel="noopener noreferrer" target="_blank" href="https://www.google.com/maps/search/?api=1&amp;query=food+safety+office+near+Gachibowli+Telangana">'+t('map')+'</a>':'')+group([btn('clearArea',t('changeArea'))]);}
 return title('officeTitle')+part+footerLinks('bill');
}
function bill(){
 const d=model.draft, cap=model.cash-model.home;
 if(model.private)return title('billTitle')+privacyEdit();
 if(model.view==='bill-edit')return title('billTitle')+entryForm('bill',field('billAmount','amount',d.amount),'check')+group([btn('cancel',t('cancel'))]);
 const amt=Number(d.amount), over=amt>cap;
 return title('billTitle')+par(t('safeBill'),'eyebrow')+wrap('div',wrap('dl',FIX.bill.rows.map(r=>row(r.label[model.lang],num(r.line_paise/100))).join('')+row(t('amount'),num(FIX.bill.total_paise/100))),'class="quote"')+h('kind',2)+group(['quote','paid'].map(k=>btn(k,t(k),'','aria-pressed="'+(k===d.kind)+'"')))+h('review',2)+wrap('dl',row(t('amount'),num(amt))+row(t('cap'),num(cap))+row(t(over?'over':'left'),num(Math.abs(amt-cap))))+
 (over?hint((d.kind==='quote'?FIX.bill.alternatives[model.lang]:t('overNote')),'warn'):'')+
 group([btn('billSave',t(d.kind==='paid'&&over?(d.ack?'confirmPaid':'recheck'):'saveBill'),'primary'),btn('editBill',t('edit')),btn('cancel',t('cancel'))]);
}
function voice(){const d=model.draft;
 if(model.private)return title('problems')+privacyEdit();
 let part='';
 if(model.view==='voice-wait')part=hint(t('wait'))+group([btn('receive',t('repeat'),'primary'),btn('deny',t('deny')),btn('fail',t('fail')),btn('stop',t('stop'))]);
 if(model.view==='voice-denied')part=hint(t('denied'))+tiles();
 if(model.view==='voice-failed')part=hint(t('failed'),'warn')+group([btn('voice',t('resume'),'primary'),btn('plan',t('plan'))]);
 if(model.view==='voice-scope')part=par(t('received')+': '+num(+d.heard),'quote')+h('heard',2)+group([btn('whole',t('whole'),'primary'),btn('each',t('each')),btn('cancel',t('cancel'))]);
 if(model.view==='voice-review')part=hint(t(d.scope==='whole'?'assembly':'eachLabel')+': '+num(+d.heard))+group([btn('voiceEdit',t('correct'),'primary'),btn('cancel',t('cancel')),btn('plan',t('plan'))]);
 if(model.view==='voice-edit')part=entryForm('voice',field('heard','tryValue',d.heard),'check')+group([btn('cancel',t('cancel'))]);
 return title('problems')+par(t('sampleNote'),'lede')+part+group([back()]);
}
function render(focus='stage'){
 const m=model;
 D.documentElement.lang=m.lang;$('lang').value=m.lang;$('langLabel').textContent=t('lang');$('preview').textContent=t('preview');D.querySelector('.skip').textContent=t('skip');D.title='SahayakAI · '+t(m.mode);
 $('variants').setAttribute('aria-label',t('choose'));$('variants').innerHTML=modes.map(k=>btn('v-'+k,k.toUpperCase()+' · '+t(k),'','aria-pressed="'+(m.mode===k)+'"')).join('');
 $('tools').innerHTML=btn('privacy',t(m.private?'show':'hide'),'','aria-pressed="'+m.private+'"')+btn('quiet',t('quiet'),'','aria-pressed="'+m.quiet+'"');
 const v=m.view;
 const main=v==='home'?home():v.startsWith('plan')?plan():v==='price'?price():v==='office'?office():v.startsWith('bill')?bill():voice();
 $('stage').innerHTML=wrap('div',wrap('section',main+(m.msg?hint(t(m.msg),m.msg.startsWith('invalid')?'warn':'notice'):'')+(m.history.length&&!m.private?group([btn('undo',t('undo'))]):''),'class="panel"')+wrap('aside',notebook(),'class="panel side"'),'class="grid '+m.mode+'"');
 $('boundary').textContent=t('boundary');$('announce').textContent=m.msg?t(m.msg):'';
 if(focus){const el=focus==='stage'?$('stage'):focus==='lang'?$('lang'):D.querySelector('[data-act="'+focus+'"]');if(el)el.focus();}
}
function go(key){model.view=key;model.msg='';if(key==='plan')model.draft={cash:String(model.cash),home:String(model.home)};else if(key==='bill')model.draft={amount:String(FIX.bill.total_paise/100),kind:'quote',ack:false};else if(key==='voice'){model.view='voice-wait';model.draft={heard:String(FIX.bill.ocr_rehearsal.misread_unit_paise/100),scope:''};}else model.draft=null;}
function act(k){const m=model,d=m.draft;m.msg='';let focus='stage';
 if(k.startsWith('v-')){m.mode=k.slice(2);if(m.mode==='c')m.private=true;go('home');}
 else if(['home','plan','price','bill','office','voice'].includes(k))go(k);
 else if(k==='privacy'){m.private=!m.private;if(m.private&&m.view.startsWith('voice'))go('home');focus=k;}
 else if(k==='quiet'){m.quiet=!m.quiet;if(m.quiet&&m.view.startsWith('voice'))go('home');focus=k;}
 else if(k==='restart'){Object.assign(m,initial());go('home');}
 else if(k==='cancel'||k==='stop'){go('home');m.msg='noChange';}
 else if(k==='keepPlan'){m.cash=+d.cash;m.home=+d.home;m.plan=true;go('home');m.msg='savedPlan';}
 else if(k==='editPlan')m.view='plan';
 else if(k==='local'||k==='unknown')m.area=k==='local'?'same':'unknown';
 else if(k==='clearArea')m.area='';
 else if(k==='up'||k==='down'){m.price=Math.min(1000,Math.max(0,m.price+(k==='up'?1:-1)));focus=k;}
 else if(k==='quote'||k==='paid'){d.kind=k;d.ack=false;focus=k;}
 else if(k==='editBill'){d.ack=false;m.view='bill-edit';}
 else if(k==='billSave'){if(d.kind==='paid'&&+d.amount>m.cash-m.home&&!d.ack){d.ack=true;}else{m.history.push(m.entry);m.entry={amount:+d.amount,kind:d.kind};const msg=d.kind==='paid'?'paidKept':'quoteKept';go('home');m.msg=msg;}}
 else if(k==='undo'&&m.history.length){m.entry=m.history.pop();m.msg='undone';}
 else if(k==='receive')m.view='voice-scope';
 else if(k==='deny')m.view='voice-denied';
 else if(k==='fail')m.view='voice-failed';
 else if(k==='whole'||k==='each'){d.scope=k;m.view='voice-review';}
 else if(k==='voiceEdit')m.view='voice-edit';render(focus);
}
D.addEventListener('click',e=>{const b=e.target.closest('button[data-act]');if(b&&!b.disabled)act(b.dataset.act);});
D.addEventListener('input',e=>{const keys={cash:'cash',homeMoney:'home',billAmount:'amount',heard:'heard'};if(Object.hasOwn(keys,e.target.id)&&model.draft)model.draft[keys[e.target.id]]=e.target.value;});
D.addEventListener('submit',e=>{e.preventDefault();const k=e.target.dataset.form,d=model.draft;if(!d||model.private)return;model.msg='';
 if(k==='plan'){if(!valid(d.cash,true)||!valid(d.home,true)||+d.home>+d.cash)model.msg='invalid';else model.view='plan-review';}
 if(k==='bill'){if(!valid(d.amount))model.msg='invalidMoney';else{d.ack=false;model.view='bill';}}
 if(k==='voice'){if(!valid(d.heard))model.msg='invalidMoney';else model.view='voice-review';}render();});
$('lang').addEventListener('change',()=>{model.lang=$('lang').value;model.msg='';render('lang');});
render(null);
