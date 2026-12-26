/* Separate tap-only entry. This page never imports the adult fixture/state or opens storage. */
'use strict';
const LTXT={
te:['భాష','సురక్షితమైన స్థానిక ఆట','నోటుపుస్తకాల ఆట','కాగితం మీద చిన్న లెక్క. మైక్, కెమెరా, ఇంటర్నెట్ లేదా నిజమైన వ్యాపార వివరాలు అవసరం లేదు.','మరోసారి లెక్కిద్దాం. అమ్మిన మూడు పుస్తకాలకు వచ్చిన డబ్బు ఎంత?','మళ్లీ ఆడండి','తటస్థ మొదటి పేజీకి వెళ్లండి','ఒక జవాబును ఎంచుకోండి.'],
hi:['भाषा','सुरक्षित स्थानीय खेल','कॉपियों का खेल','कागज़ पर छोटा हिसाब। माइक, कैमरा, इंटरनेट या असली कारोबार का डेटा नहीं चाहिए।','फिर गिनें। बेची गई तीन कॉपियों से कितनी रकम मिली?','फिर खेलें','शुरुआती विकल्पों पर लौटें','एक जवाब चुनें।'],
en:['Language','Protected local lesson','The notebook game','A small paper-and-pencil question. No microphone, camera, internet or real business records.','Try again: how much cash came back from the three notebooks you sold?','Play again','Exit to the welcome page','Choose one answer.']};
let locale=validLang(location.hash.slice(1)),answer=null;
function show(focus){const w=LTXT[locale];document.documentElement.lang=locale;document.title=w[2]+' · SahayakAI';
const amounts=[LESSON.cost_each_paise*LESSON.purchased_units,LESSON.answer_cash_paise,LESSON.price_each_paise];
$('app').innerHTML=shellTop(locale,w[0])+'<main class="frame lesson"><section class="sheet"><span class="tag">'+esc(w[1])+'</span><h1>'+esc(w[2])+'</h1><p>'+esc(w[3])+'</p><div class="notebooks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><p class="quote">'+esc(LESSON.question[locale])+'</p><p>'+esc(w[7])+'</p><div class="actions">'+amounts.map(x=>button('choice:'+x,money(x),answer===x?'selected':'','aria-pressed="'+(answer===x)+'"')).join('')+'</div>'+(answer===null?'':'<p class="callout">'+esc(answer===LESSON.answer_cash_paise?LESSON.explanation[locale]:w[4])+'</p>')+'<div class="rule"></div><div class="actions">'+button('again',w[5])+button('exit',w[6])+'</div></section></main>';if(focus)firstFocus();}
document.addEventListener('change',e=>{if(e.target.id==='lang'){locale=validLang(e.target.value);show(false);$('lang').focus();}});
document.addEventListener('click',e=>{const target=e.target.closest('[data-do]');if(!target)return;
const id=target.dataset.do;if(id==='exit'){answer=null;$('app').replaceChildren();location.replace('index.html#'+locale);return;}
if(id==='again'){answer=null;show(true);return;}
if(id.startsWith('choice:')){const n=Number(id.slice(7));if(![LESSON.cost_each_paise*LESSON.purchased_units,LESSON.answer_cash_paise,LESSON.price_each_paise].includes(n))return;answer=n;show(false);document.querySelector('[data-do="'+id+'"]').focus();announce(n===LESSON.answer_cash_paise?LESSON.explanation[locale]:LTXT[locale][4]);}});
window.addEventListener('pageshow',e=>{if(e.persisted){answer=null;show(true);}});show(false);
