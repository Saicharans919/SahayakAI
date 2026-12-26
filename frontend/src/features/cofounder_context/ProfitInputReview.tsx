import {useLayoutEffect,useRef,useState} from "react";
import type {CoFounderProfitProposal} from "../../api/client";
import type {Language,TranslationBundle} from "../../i18n";
import {initialProfitDraft,readProfitDraft,type ConfirmedProfitInputs,type ProfitField} from "./profit-inputs";
const copy={
 en:["Before saving, check the price, cost and quantity. Enter your own hours, daily fixed costs and waste. Enter 0 only if you know it is zero.","Your hours per day","Fixed costs per day (₹)","Expected waste (%)","Review these figures","Figures reviewed. Save only if you want to keep this estimate.","Change these figures"],
 te:["ధర, ఖర్చు, రోజుకు ఎన్ని అనే వివరాలు చూడండి. మీ పని గంటలు, రోజువారీ స్థిర ఖర్చు, వృథా శాతం రాయండి. సున్నా అని తెలిస్తేనే 0 రాయండి.","రోజుకు మీ పని గంటలు","రోజువారీ స్థిర ఖర్చు (₹)","వృథా శాతం (%)","ఈ లెక్కలు చూడండి","లెక్కలు చూశారు. ఈ అంచనా దాచుకోవాలంటేనే సేవ్ చేయండి.","లెక్కలు మార్చండి"],
 hi:["दाम, लागत और गिनती जाँचें। अपने काम के घंटे, रोज़ का तय खर्च और बर्बादी भरें। शून्य हो तभी 0 लिखें।","रोज़ आपके काम के घंटे","रोज़ का तय खर्च (₹)","अनुमानित बर्बादी (%)","ये आँकड़े जाँचें","आँकड़े जाँच लिए। यह अनुमान रखना हो तभी सहेजें।","आँकड़े बदलें"],
 kn:["ಬೆಲೆ, ವೆಚ್ಚ ಮತ್ತು ಸಂಖ್ಯೆಯನ್ನು ಪರಿಶೀಲಿಸಿ. ನಿಮ್ಮ ಕೆಲಸದ ಸಮಯ, ದಿನದ ನಿಗದಿತ ಖರ್ಚು ಮತ್ತು ವ್ಯರ್ಥದ ಪ್ರಮಾಣವನ್ನು ನಮೂದಿಸಿ. ಶೂನ್ಯ ಎಂದು ತಿಳಿದಿದ್ದರೆ ಮಾತ್ರ 0 ಹಾಕಿ.","ದಿನಕ್ಕೆ ನಿಮ್ಮ ಕೆಲಸದ ಗಂಟೆಗಳು","ದಿನದ ನಿಗದಿತ ಖರ್ಚು (₹)","ವ್ಯರ್ಥದ ಪ್ರಮಾಣ (%)","ಈ ಲೆಕ್ಕ ಪರಿಶೀಲಿಸಿ","ಲೆಕ್ಕ ಪರಿಶೀಲಿಸಲಾಗಿದೆ. ಈ ಅಂದಾಜನ್ನು ಉಳಿಸಬೇಕಾದರೆ ಮಾತ್ರ ಉಳಿಸಿ.","ಲೆಕ್ಕ ಬದಲಿಸಿ"],
 ta:["விலை, செலவு, எண்ணிக்கையைச் சரிபாருங்கள். உங்கள் வேலை நேரம், தினசரி நிலையான செலவு, வீணாகும் சதவீதத்தை உள்ளிடுங்கள். பூஜ்யம் என்று தெரிந்தால் மட்டும் 0 இடுங்கள்.","ஒரு நாளில் உங்கள் வேலை நேரம்","தினசரி நிலையான செலவு (₹)","வீணாகும் சதவீதம் (%)","இந்தக் கணக்கைச் சரிபாருங்கள்","கணக்கு சரிபார்க்கப்பட்டது. இந்த மதிப்பீட்டை வைத்துக்கொள்ள விரும்பினால் மட்டும் சேமிக்கவும்.","கணக்கை மாற்றுங்கள்"],
 ml:["വിലയും ചെലവും എണ്ണവും നോക്കുക. നിങ്ങളുടെ ജോലി സമയം, ദിവസത്തെ സ്ഥിരം ചെലവ്, പാഴാകുന്ന ശതമാനം എന്നിവ നൽകുക. പൂജ്യമാണെന്ന് അറിയുമെങ്കിൽ മാത്രം 0 നൽകുക.","ദിവസത്തെ ജോലി സമയം","ദിവസത്തെ സ്ഥിരം ചെലവ് (₹)","പാഴാകുന്ന ശതമാനം (%)","ഈ കണക്കുകൾ പരിശോധിക്കുക","കണക്കുകൾ പരിശോധിച്ചു. ഈ ഏകദേശ കണക്ക് സൂക്ഷിക്കണമെങ്കിൽ മാത്രം സേവ് ചെയ്യുക.","കണക്കുകൾ മാറ്റുക"],
} as const;
const fields=["price","cost","units","hours","overhead","waste"] as const;
export function ProfitInputReview({plan,language,t,approve,cancel}:{plan:CoFounderProfitProposal;language:Language;t:TranslationBundle;approve:(v:ConfirmedProfitInputs)=>Promise<void>;cancel:()=>void}){
 const c=copy[language]??copy.en;
 const [draft,setDraft]=useState(()=>initialProfitDraft(plan));
 const [review,setReview]=useState<ConfirmedProfitInputs|null>(null);
 const [revision,setRevision]=useState(0);
 const active=useRef(true),latest=useRef(0),dispatchLock=useRef(false);
 useLayoutEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
 const current=()=>active.current&&!dispatchLock.current&&latest.current===revision;
 const advance=()=>{latest.current++;setRevision(latest.current);};
 const labels=[t.cofounder.editPrice,t.cofounder.editCost,t.cofounder.editUnits,c[1],c[2],c[3]];
 const values=readProfitDraft(draft);
 function edit(key:ProfitField,value:string){if(!current()||review)return;advance();setDraft({...draft,[key]:value});}
 function check(){if(!current()||!values||review)return;advance();setReview(values);}
 function change(){if(!current()||!review)return;advance();setReview(null);}
 function save(){if(!current()||!review)return;dispatchLock.current=true;advance();void approve(review);}
 function leave(){if(!current())return;dispatchLock.current=true;advance();cancel();}
 return <section className="space-y-3" data-testid="proposal-profit-input-review">
  <p>{review?c[5]:c[0]}</p>
  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{fields.map((k,i)=><label key={k} className="grid gap-1 text-sm font-bold">
   <span>{labels[i]}</span><input data-testid={"proposal-edit-"+k} inputMode={k==="units"?"numeric":"decimal"} className="min-h-[48px] min-w-0 rounded-xl border border-borderStrong bg-surfaceRaised px-3 text-base tabular-nums" value={draft[k]} readOnly={!!review} onChange={e=>edit(k,e.target.value)} />
  </label>)}</div>
  <div className="flex flex-wrap gap-2">{review?<><button className="cf-action" type="button" data-testid="proposal-approve-btn" onClick={save} disabled={dispatchLock.current}>{t.cofounder.approveAndSave}</button><button type="button" className="cf-utility" data-testid="proposal-edit-toggle" onClick={change} disabled={dispatchLock.current}>{c[6]}</button></>:<button className="cf-action" type="button" data-testid="proposal-review-profit" onClick={check} disabled={!values}>{c[4]}</button>}
  <button className="cf-utility" type="button" data-testid="proposal-cancel-btn" disabled={dispatchLock.current} onClick={leave}>{t.cofounder.cancelBtn}</button></div>
 </section>;
}
