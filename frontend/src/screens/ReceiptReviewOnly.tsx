import type {CoFounderSavedState} from "../app/coFounderStore";
import type {ReceiptDestination} from "../app/signedReceiptNavigation";
import {getDaybookCopy} from "../i18n/daybookCopy";
import type {Language,TranslationBundle} from "../i18n";

export const profitScopeCopy={
 en:["For this approved business","Earlier or not linked to this business"],
 hi:["इस मंज़ूर कारोबार के लिए","पुराना हिसाब या इस कारोबार से जुड़ा नहीं"],
 te:["ఈ ఒప్పుకున్న వ్యాపారం కోసం","పాత లెక్క లేదా ఈ వ్యాపారానికి జత కాలేదు"],
 kn:["ಈ ಒಪ್ಪಿದ ವ್ಯವಹಾರಕ್ಕೆ","ಹಳೆಯ ಲೆಕ್ಕ ಅಥವಾ ಈ ವ್ಯವಹಾರಕ್ಕೆ ಸಂಬಂಧಿಸಿಲ್ಲ"],
 ta:["இந்த உறுதிசெய்த தொழிலுக்கு","முந்தைய கணக்கு அல்லது இந்தத் தொழிலுடன் இணைக்கப்படவில்லை"],
 ml:["ഈ സ്ഥിരീകരിച്ച സംരംഭത്തിന്","മുമ്പത്തെ കണക്ക് അല്ലെങ്കിൽ ഈ സംരംഭവുമായി ബന്ധപ്പെടുത്തിയിട്ടില്ല"]
} as const;
const recordsOnly={
 en:"These are the records already available here. A matching name or amount does not confirm that this save went through.",
 hi:"यहाँ पहले से मौजूद रिकॉर्ड दिख रहे हैं। नाम या रकम मिलने से इस बार सेव होने की पुष्टि नहीं होती।",
 te:"ఇక్కడ ముందే ఉన్న నమోదులు ఇవి. పేరు లేదా మొత్తం ఒకటే అయినా ఈసారి నమోదు అయిందని కాదు.",
 kn:"ಇಲ್ಲಿ ಮೊದಲೇ ಇದ್ದ ದಾಖಲೆಗಳಿವು. ಹೆಸರು ಅಥವಾ ಮೊತ್ತ ಒಂದೇ ಇದ್ದರೆ ಈ ಬಾರಿ ಉಳಿದಿದೆ ಎಂಬ ಖಚಿತತೆ ಇಲ್ಲ.",
 ta:"இங்கு ஏற்கெனவே உள்ள பதிவுகள் இவை. பெயர் அல்லது தொகை பொருந்தினாலும் இப்போது சேமிக்கப்பட்டது என்று பொருளில்லை.",
 ml:"ഇവ ഇവിടെ നേരത്തേയുള്ള രേഖകളാണ്. പേരോ തുകയോ ഒത്തുവന്നാൽ മാത്രം ഇപ്പോൾ സേവ് ആയെന്ന് ഉറപ്പിക്കാനാവില്ല."
};
export function ReceiptReviewOnly({tab,state,t,language,hidden}:{tab:ReceiptDestination["tab"];state:CoFounderSavedState;t:TranslationBundle;language:Language;hidden:boolean}){
  const names=hidden?[]:tab==="plan"?(state.approvedPlan?[state.approvedPlan.offeringName]:[]):tab==="profit"?state.profitChecks.slice(0,3).map(r=>r.scenarioName):state.entries.slice(0,8).map(r=>r.localizedActionLabel);
  return <section className="daybook-paper space-y-2" data-testid="receipt-readonly" role="status">
    <h2>{getDaybookCopy(language).unknownSave}</h2><p>{recordsOnly[language]}</p>
    {hidden?<p>{t.home.summaryVoiceMasked}</p>:names.length>0?<ul>{names.map((name,i)=><li key={i}>{name}</li>)}</ul>:null}
  </section>;
}
