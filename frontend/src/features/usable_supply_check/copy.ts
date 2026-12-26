import type { CanvasLocale } from "../founder_canvas/model";
import type { StockField, SupplyResult } from "./model";
type Strings = {
  open: string; close: string; title: string; intro: string; item: string; unit: string; needed: string; accept: string;
  edit: string; invalidReq: string; same: string; counts: Record<StockField, string>;
  piles: string; unconfirmed: string; separate: string; overlap: string; review: string;
  requirement: (item:string,n:string,unit:string)=>string; available: (n:string,unit:string)=>string;
  shortBy: (n:string,unit:string)=>string; status: Record<SupplyResult["kind"], string>;
};
export const supplyCopy: Record<CanvasLocale, Strings> = {
  en: { open:"Check what I already have", close:"Close this check", title:"Do I have enough of one input?",
    intro:"Optional. Use this for something you can count in one unit. If this trial needs no material, skip it. This does not change stock, money or an order.",
    item:"Material or supply needed (not what you sell)",unit:"One unit to count in",needed:"Whole units needed for this trial",
    accept:"Use this requirement",edit:"Change the material or quantity",invalidReq:"Enter one material, a unit and a positive whole number. Don’t mix or convert units here.",
    same:"All three counts are for this same material and unit.",counts:{onHand:"Total on hand, including both groups below",reserved:"Already set aside for other work",unusable:"Not usable"},
    piles:"Did you count anything as both set aside and unusable?",unconfirmed:"Not sure",separate:"No, they are separate",overlap:"Yes, they overlap",review:"Compare my counts",
    requirement:(i,n,u)=>`For this trial you said you need ${n} ${u} of “${i}”.`,
    available:(n,u)=>`Usable from the count you entered: ${n} ${u}.`,shortBy:(n,u)=>`Short by ${n} ${u} for this trial.`,
    status:{fits:"Your count covers this one input. Other costs and supplies still need their own check.",short:"Try a smaller quantity on paper or pause. No purchase has been suggested.",
      different:"First check that the material and the unit match. Do not compare different pack sizes.",missing:"Leave the result unknown until you count each group, including any zero, and check that they are separate.",
      invalid:"Use whole numbers in one unit. Don’t round a partial unit.",overlap:"The same units were counted twice. Separate the groups before comparing.",overcount:"The groups exceed the total on hand. Recount before using this result."}},
  te: {open:"నా దగ్గర ఉన్న సరుకు చూసుకుందాం",close:"ఈ తనిఖీ మూసేయండి",title:"ఈ పనికి ఒక సరుకు సరిపోతుందా?",
    intro:"ఇది మీ ఇష్టం. ఒకే యూనిట్‌లో లెక్కపెట్టగల సరుకుకే దీన్ని వాడండి. సరుకు అవసరం లేకపోతే దాటవేయండి. దీనితో నిల్వ, డబ్బు, ఆర్డర్ మారవు.",
    item:"పనికి కావలసిన సరుకు (అమ్మే వస్తువు కాదు)",unit:"లెక్కపెట్టే యూనిట్",needed:"ఈ ప్రయత్నానికి కావలసిన పూర్తి యూనిట్లు",accept:"ఈ అవసరాన్ని తీసుకోండి",edit:"సరుకు లేదా పరిమాణం మార్చండి",
    invalidReq:"ఒక సరుకు పేరు, యూనిట్, సున్నా కంటే ఎక్కువ పూర్ణ సంఖ్య ఇవ్వండి. వేర్వేరు యూనిట్లు కలపవద్దు.",
    same:"మూడు లెక్కలూ ఇదే సరుకువి, ఒకే యూనిట్‌లో ఉన్నాయి.",counts:{onHand:"కింద ఉన్న రెండు గుంపులతో కలిపి దగ్గరున్న మొత్తం",reserved:"వేరే పనికి పక్కన పెట్టినవి",unusable:"వాడలేనివి"},
    piles:"ఏవైనా యూనిట్లు రెండు గుంపుల్లోనూ లెక్కపెట్టారా?",unconfirmed:"తెలియదు",separate:"లేదు, రెండూ వేర్వేరు",overlap:"అవును, రెండింటిలోనూ ఉన్నాయి",review:"నా లెక్కలు పోల్చండి",
    requirement:(i,n,u)=>`ఈ ప్రయత్నానికి “${i}” ${n} ${u} కావాలని చెప్పారు.`,available:(n,u)=>`మీ లెక్క ప్రకారం వాడగలిగేవి: ${n} ${u}.`,shortBy:(n,u)=>`ఈ ప్రయత్నానికి ${n} ${u} తక్కువ.`,
    status:{fits:"ఈ ఒక్క సరుకుకి మీ లెక్క సరిపోతోంది. ఇతర ఖర్చులు, సరుకులు విడిగా చూసుకోవాలి.",short:"కాగితం మీద తక్కువ పరిమాణంతో ప్రయత్నించండి లేదా ఆపండి. కొనుగోలు చేయమని ఇది చెప్పదు.",
      different:"మూడూ ఒకే సరుకు, ఒకే యూనిట్‌కి సంబంధించిన లెక్కలేనో చూడండి. వేర్వేరు ప్యాక్ పరిమాణాలను పోల్చవద్దు.",missing:"సున్నా అయితే సున్నా రాయండి. ప్రతి గుంపు లెక్క, రెండూ వేర్వేరు అన్న విషయం తెలియకపోతే ఫలితం తెలియదు.",
      invalid:"ఒకే యూనిట్‌లో పూర్ణ సంఖ్యలు ఇవ్వండి. భాగాన్ని పూర్ణ సంఖ్యగా మార్చవద్దు.",overlap:"కొన్ని యూనిట్లు రెండుసార్లు లెక్కలో పడ్డాయి. గుంపులు వేరు చేసి లెక్కించండి.",overcount:"రెండు గుంపుల లెక్క దగ్గరున్న మొత్తం కంటే ఎక్కువ. మళ్లీ లెక్కించండి."}},
  hi: {open:"मेरे पास कितना सामान है?",close:"यह जाँच बंद करें",title:"क्या एक ज़रूरी सामान पर्याप्त है?",
    intro:"यह ज़रूरी नहीं है। ऐसे सामान का हिसाब लें जिसे एक ही इकाई में गिन सकें। सामान की ज़रूरत नहीं है तो इसे छोड़ दें। इससे स्टॉक, पैसा या ऑर्डर नहीं बदलता।",
    item:"काम के लिए ज़रूरी सामान (बेची जाने वाली चीज़ नहीं)",unit:"गिनती की एक इकाई",needed:"इस कोशिश के लिए ज़रूरी पूरी इकाइयाँ",accept:"इस ज़रूरत की पुष्टि करें",edit:"सामान या मात्रा बदलें",
    invalidReq:"एक सामान, एक इकाई और शून्य से बड़ी पूरी संख्या दें। यहाँ इकाइयाँ मिलाएँ या बदलें नहीं।",
    same:"तीनों गिनतियाँ इसी सामान की, इसी इकाई में हैं।",counts:{onHand:"नीचे के दोनों हिस्सों समेत कुल मौजूद सामान",reserved:"दूसरे काम के लिए अलग रखा हुआ",unusable:"इस्तेमाल के लायक नहीं"},
    piles:"क्या कुछ इकाइयाँ अलग रखे और बेकार, दोनों में गिनी गई हैं?",unconfirmed:"पता नहीं",separate:"नहीं, दोनों अलग हैं",overlap:"हाँ, दोनों में गिनी गई हैं",review:"मेरी गिनती की तुलना करें",
    requirement:(i,n,u)=>`आपने कहा कि इस कोशिश के लिए “${i}” की ${n} ${u} चाहिए।`,available:(n,u)=>`आपकी गिनती के हिसाब से इस्तेमाल कर सकते हैं: ${n} ${u}।`,shortBy:(n,u)=>`इस कोशिश के लिए ${n} ${u} कम हैं।`,
    status:{fits:"आपकी गिनती में यह एक सामान पर्याप्त है। बाकी खर्च और सामान अलग से जाँचें।",short:"कागज़ पर कम मात्रा आज़माएँ या रुकें। यह खरीदने की सलाह नहीं है।",
      different:"पहले जाँचें कि सभी गिनतियाँ उसी सामान और उसी इकाई की हैं। अलग आकार के पैक न मिलाएँ।",missing:"हर हिस्से की गिनती लिखें, शून्य भी। अगर गिनती या दोनों के अलग होने का पता नहीं है, तो नतीजा भी पता नहीं है।",
      invalid:"एक इकाई में पूरी संख्याएँ दें। अधूरी इकाई को पूरी न मानें।",overlap:"कुछ इकाइयाँ दो बार गिनी गई हैं। पहले दोनों हिस्से अलग करके गिनें।",overcount:"दोनों हिस्सों की गिनती कुल से ज़्यादा है। फिर से गिनें।"}},
};