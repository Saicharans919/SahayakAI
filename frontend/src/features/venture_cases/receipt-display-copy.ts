/* Presentation aliases for the deterministic receipt's closed/known output.
 * Never mutate the receipt, quote pins, amounts, facts, or verdict. User
 * authored labels and unknown server text remain literal, not guessed.
 */
import type {DecisionReceiptBuildResponse} from "../../api/client";
type Locale="en"|"te"|"hi";
type Receipt=DecisionReceiptBuildResponse["receipt"];
const c={
 en:{quote:"Written price",unknown:"Not known",invalidQuote:"Not known: the required price is no longer valid",original:"Original source text",fields:{founder_skill:"Skills",buyer_observation:"What you saw customers do",work_place:"Work place",sell_place:"Selling place",channel:"How you sell",total_paise:"Total available money",pool:"Which money is for the business?",reserve_paise:"Money set aside for household",remaining_commitments:"Outstanding payments and commitments",scenario_or_facts:"Business facts or a trial estimate"}},
 te:{quote:"రాతలో చెప్పిన ధర",unknown:"ఇంకా తెలియదు",invalidQuote:"ఇంకా తెలియదు: అవసరమైన ధర ఇక వర్తించదు",original:"అసలు సమాచారం",fields:{founder_skill:"మీకు వచ్చే పని",buyer_observation:"కొనేవారి గురించి మీరు చూసింది",work_place:"పని చేసే చోటు",sell_place:"అమ్మే చోటు",channel:"ఎలా అమ్ముతారు",total_paise:"మొత్తం ఉన్న డబ్బు",pool:"ఏ డబ్బు వ్యాపారానికి?",reserve_paise:"ఇంటి ఖర్చుకు పక్కన పెట్టిన డబ్బు",remaining_commitments:"ఇంకా చెల్లించాల్సిన డబ్బు",scenario_or_facts:"వ్యాపార వివరాలు లేదా చిన్న ప్రయత్నం లెక్క"}},
 hi:{quote:"लिखित भाव",unknown:"अभी पता नहीं",invalidQuote:"अभी पता नहीं: ज़रूरी भाव अब मान्य नहीं",original:"मूल जानकारी",fields:{founder_skill:"आपका हुनर",buyer_observation:"ग्राहक के बारे में आपने क्या देखा",work_place:"काम की जगह",sell_place:"बिक्री की जगह",channel:"कैसे बेचते हैं",total_paise:"कुल मौजूद पैसा",pool:"कौन सा पैसा कारोबार के लिए है?",reserve_paise:"घर के खर्च के लिए रखा पैसा",remaining_commitments:"बाकी चुकाने वाले पैसे",scenario_or_facts:"कारोबार की जानकारी या छोटी कोशिश का हिसाब"}}
} as const;
const labels:Record<string,{te:string;hi:string}>={
 "Active written quotes subtotal":{te:"ఇంకా వర్తించే రాత ధరల మొత్తం",hi:"अभी मान्य लिखित भावों का कुल"},
 "Quote-dependent total and cash gap":{te:"ఆ ధరల మీద ఆధారపడిన ఖర్చు, డబ్బు కొరత",hi:"भावों पर निर्भर खर्च और पैसे की कमी"},
 "Confirmed available business cash":{te:"వ్యాపారానికి నిజంగా ఉన్నట్టు చెప్పిన డబ్బు",hi:"कारोबार के लिए पक्का बताया पैसा"},
 "Bill cash gap":{te:"బిల్లు చెల్లించడానికి ఇంకా కావాల్సిన డబ్బు",hi:"बिल चुकाने के लिए कम पड़ने वाले पैसे"},
 "Bill preview total":{te:"బిల్లు మొత్తం అంచనా",hi:"बिल की कुल अनुमानित रकम"},
 "Scenario sales revenue":{te:"ఈ లెక్కలో అమ్మకాల మొత్తం అంచనా",hi:"इस हिसाब की अनुमानित बिक्री"},
 "Scenario cash receipts":{te:"ఈ లెక్కలో అందే డబ్బు అంచనా",hi:"इस हिसाब में मिलने वाले पैसे का अनुमान"},
 "Peak cash shortfall":{te:"అత్యధిక డబ్బు కొరత",hi:"पैसे की सबसे बड़ी कमी"},
 "Lowest projected cash balance":{te:"చేతిలో మిగిలే డబ్బులో అత్యల్ప అంచనా",hi:"बचने वाले पैसे का सबसे कम अनुमान"},
 "MOQ purchase total":{te:"కనీస కొనుగోలు ఖర్చు",hi:"कम से कम खरीद का खर्च"},
 "MOQ cash gap":{te:"కనీస సరుకు కొనడానికి డబ్బు కొరత",hi:"कम से कम सामान खरीदने में पैसे की कमी"}
};
function field(locale:Locale,k:string,fallback:string){return (c[locale].fields as Record<string,string>)[k]??fallback}
function original(locale:Locale,raw:string){return locale==="en"?raw:locale==="te"?"ఈ వివరానికి తెలుగు అనువాదం ఇంకా లేదు. అసలు సమాచారం: "+raw:"इस जानकारी का हिन्दी रूप अभी नहीं है। मूल जानकारी: "+raw}

export function receiptFactLabel(locale:Locale,key:string,label:string){return field(locale,key,original(locale,label))}
export function receiptCalculationLabel(locale:Locale,label:string){
 if(label.startsWith("Quote: "))return c[locale].quote+": "+label.slice(7);
 if(locale==="en")return label;
 const known=labels[label]?.[locale];if(known)return known;
 const day=/^First cash shortfall \(day (\d+)\)$/.exec(label);
 if(day)return locale==="te"?"మొదట డబ్బు తక్కువ అయ్యే "+day[1]+"వ రోజు":"पहली पैसे की कमी, दिन "+day[1];
 const packs=/^MOQ purchase \((\d+) packs, need (\d+)\)$/.exec(label);
 if(packs)return locale==="te"?"కనీసం కొనాల్సిన ప్యాకెట్లు "+packs[1]+" (కావాల్సినవి "+packs[2]+")":"कम से कम "+packs[1]+" पैकेट लेने होंगे (ज़रूरत "+packs[2]+")";
 return original(locale,label);
}
export function receiptDisplayValue(locale:Locale,value:string|undefined|null){
 if(value==="unknown")return c[locale].unknown;
 if(value==="unknown (dependent quote invalidated)"||value==="unknown (required quote invalidated)")return c[locale].invalidQuote;
 if(value==="unknown (quote withdrawn)"||value==="unknown (quote expired)")return c[locale].invalidQuote;
 return value;
}
export function receiptMissingQuestion(locale:Locale,mf:{key:string;question:string}){
 if(locale==="en")return mf.question;
 if(mf.key.startsWith("quote:")){
   const q=/^Provide a valid replacement quote for '(.+)'\.$/.exec(mf.question);
   if(q)return locale==="te"?q[1]+"కి మళ్లీ వర్తించే రాత ధర తీసుకురండి.":"‘"+q[1]+"’ का नया मान्य लिखित भाव लें।";
 }
 if(mf.key==="scope_reverification")return locale==="te"?"పని లేదా అమ్మే చోటు మారింది. మారిన వివరాలు, ధరలు మళ్లీ చూడండి.":"काम या बिक्री की जगह बदली है। बदली जानकारी और भाव फिर जाँचें।";
 if(mf.key==="scenario_or_facts")return locale==="te"?"వ్యాపారం గురించి తెలిసిన వివరాలు లేదా చిన్న ప్రయత్నం లెక్క రాయండి.":"कारोबार की पक्की जानकारी या छोटी कोशिश का हिसाब दें।";
 const f=field(locale,mf.key,"");
 if(f)return locale==="te"?f+" — ఎంత లేదా ఏది అనేది నిర్ధారించండి.":f+" — पक्की जानकारी दें।";
 return original(locale,mf.question);
}
export function receiptRiskText(locale:Locale,risk:string){
 const q=/^Quote '(.+)' \([^)]*\) is (withdrawn|expired); excluded from totals\.$/.exec(risk);
 if(q){if(locale==="en")return "Written price '"+q[1]+"' is no longer valid; it is excluded from totals.";
 return locale==="te"?q[1]+" ధర ఇక వర్తించదు. మొత్తం లెక్కలో చేర్చలేదు.":"‘"+q[1]+"’ का भाव अब मान्य नहीं। कुल हिसाब में नहीं जोड़ा।";}
 if(risk==="Missing required facts block a 'go' recommendation until confirmed.")return locale==="en"?"Check the missing details before deciding to spend.":locale==="te"?"ఖర్చు పెట్టాలా వద్దా అనుకునే ముందు కింద అడిగిన వివరాలు నిర్ధారించండి.":"पैसे लगाने का फैसला करने से पहले नीचे माँगी गई जानकारी पक्की करें।";
 if(risk==="One or more policy/market citations are unverified leads and must be confirmed at the official portal or desk before spending.")return locale==="en"?"Some market or government references are not verified. Check with the official website or office before spending.":locale==="te"?"మార్కెట్ లేదా ప్రభుత్వానికి సంబంధించిన కొంత సమాచారం ఇంకా నిర్ధారించలేదు. ఖర్చు పెట్టే ముందు సంబంధిత అధికారిక వెబ్‌సైట్‌లో లేదా కార్యాలయంలో అడిగి తెలుసుకోండి.":"बाज़ार या सरकारी नियमों से जुड़ी कुछ जानकारी की पुष्टि बाकी है। पैसे लगाने से पहले संबंधित सरकारी वेबसाइट या दफ़्तर में जाँचें।";
 if(locale==="en")return risk;
 if(/^Scope fields changed \(.+\); re-verify dependent quotes and rules\.$/.test(risk))return locale==="te"?"పని లేదా అమ్మే వివరాలు మారాయి. వాటిపై ఆధారపడిన ధరలు, నియమాలు మళ్లీ చూడండి.":"काम या बिक्री की जानकारी बदली। उससे जुड़े भाव और नियम फिर जाँचें।";
 const bill=/^Bill exceeds confirmed available cash by (₹[\d,.]+)\.$/.exec(risk);
 if(bill)return locale==="te"?"బిల్లు చెల్లించడానికి ఇంకా "+bill[1]+" కావాలి.":"बिल चुकाने में "+bill[1]+" कम हैं।";
 const dated=/^Dated cash deficit of (₹[\d,.]+) on day (\d+) \((.+)\)\. Later inflows cannot cover an earlier due date\.$/.exec(risk);
 if(dated){const event=dated[3]==="Stated EMI or commitment"?(locale==="te"?"నెల వాయిదా లేదా చెల్లింపు":"किस्त या तय भुगतान"):dated[3]==="Stated outflow"?(locale==="te"?"చెప్పిన చెల్లింపు":"बताया भुगतान"):dated[3];return locale==="te"?dated[2]+"వ రోజు "+event+" కోసం "+dated[1]+" తక్కువ. తర్వాత వచ్చే డబ్బుతో ముందు చెల్లింపు చేయలేం.":"दिन "+dated[2]+" को ("+event+") "+dated[1]+" कम हैं। बाद में आने वाले पैसे से पहले का भुगतान नहीं हो सकता।";}
 const packs=/^Supplier MOQ binds: ordering (\d+) packs \((\d+) excess\)\.$/.exec(risk);
 if(packs)return locale==="te"?"సరఫరాదారు కనీసం "+packs[1]+" ప్యాకెట్లు కొనమన్నారు. అందులో "+packs[2]+" అదనంగా ఉంటాయి.":"सप्लायर से कम से कम "+packs[1]+" पैकेट लेने होंगे। "+packs[2]+" ज़रूरत से ज़्यादा हैं।";
 const gap=/^MOQ order exceeds confirmed business cash by (₹[\d,.]+)\.$/.exec(risk);
 if(gap)return locale==="te"?"కనీస సరుకు కొనేందుకు ఇంకా "+gap[1]+" కావాలి.":"कम से कम सामान लेने में "+gap[1]+" कम हैं।";
 if(/^Rule '.+' was withdrawn; dependent eligibility invalidated\.$/.test(risk))return locale==="te"?"ఆ నియమానికి సంబంధించిన సమాచారం ఇక చెల్లదు. మీకు పథకం వస్తుందని చెప్పలేం.":"उस नियम की जानकारी अब मान्य नहीं। योजना मिलेगी, ऐसा नहीं कह सकते।";
 return original(locale,risk);
}
export function receiptActionText(locale:Locale,receipt:Receipt,invalidated:boolean){
 // The backend may tighten a verdict after constructing its prose. Render
 // the final checked verdict, never earlier prose as current permission.
 if(locale==="en"){
   if(invalidated)return {summary:"A price you relied on is no longer valid. The total cost and cash gap are not known until a new price is checked.",next:"Get a new written price and review the costs and available money again."};
   const words={
     do_not_spend:{summary:"Do not spend yet. The money or costs need another check.",next:"Check the available money and reduce the cost or size of the trial."},
     needs_more_facts:{summary:"Some required details are missing. We cannot decide to spend yet.",next:"Check the missing details below before making a decision."},
     caution:{summary:"Some important details are not confirmed. Check them before any spending.",next:"Check the facts and costs that are still uncertain."},
     hold:{summary:"Pause. These details are not enough to confirm the next step.",next:"Check the prices and facts, then review again."},
     go:{summary:"These checked figures may fit the stated plan. This is not proof of demand or permission to spend.",next:"Start with a small no-spend customer check, then review what you learn."}
   };
   return words[receipt.verdict]??{summary:"We cannot confirm a decision with these details.",next:"Check the missing details before spending."};
 }
 if(invalidated)return locale==="te"?{summary:"రాత ధరలలో కొన్ని ఇక వర్తించవు. వాటిపై ఆధారపడిన ఖర్చు, డబ్బు కొరత ఇంకా తెలియదు. మీ పని, కొనేవారి గురించి చూసినది మాత్రం అలాగే ఉంటుంది.",next:"ముందు కొత్త రాత ధర తీసుకోండి. అప్పటివరకు డబ్బు ఖర్చు చేయకుండా తెలుసుకోండి."}:{summary:"कुछ लिखित भाव अब मान्य नहीं हैं। उन पर निर्भर खर्च और पैसे की कमी पता नहीं। हुनर और ग्राहक के बारे में देखी बात नहीं बदली।",next:"नया मान्य लिखित भाव लें। तब तक बिना खर्च के पता करें।"};
 const words=locale==="te"?{
 do_not_spend:{summary:"ఇప్పుడే డబ్బు ఖర్చు చేయొద్దు. కింద లెక్కలో ఎక్కడ డబ్బు తక్కువగా ఉందో చూడండి.",next:"పరిమాణం తగ్గించండి లేదా ఆపండి. ముందు కొనేవారిని అడిగి తెలుసుకోండి."},
 needs_more_facts:{summary:"ఇంకా కొన్ని వివరాలు తెలుసుకోవాలి. ఇవి తెలియకుండా ఖర్చు చేయాలని నిర్ణయించొద్దు.",next:"కింద ఉన్న ప్రశ్నలకు జవాబులు కనుక్కొని మళ్లీ లెక్క చూడండి."},
 caution:{summary:"ముందు ఇంకా నిర్ధారించని సమాచారాన్ని చూడాలి. చిన్నగా, ఆపగలిగే ప్రయత్నం మాత్రమే చేయండి.",next:"చిన్న ప్రయత్నంతో నిజంగా డబ్బు వస్తుందో తెలుసుకోండి."},
 hold:{summary:"పాత లెక్క లేదా కొన్ని ప్రశ్నలు ఇంకా నిర్ధారించాలి. అప్పటివరకు వేచి ఉండండి.",next:"మారిన వివరాలు, తెలియని విషయాలు చూసి మళ్లీ లెక్క వేయండి."},
 go:{summary:"ఇప్పటివరకు తెలిసిన వివరాలతో చిన్నగా, ఆపగలిగే ప్రయత్నం గురించి ఆలోచించవచ్చు. ఇది ఖర్చు చేయమనే అనుమతి కాదు.",next:"చిన్న ప్రయత్నం చేసి నిజంగా డబ్బు వస్తుందో తెలుసుకోండి."}
 }:{
 do_not_spend:{summary:"अभी पैसे खर्च न करें। नीचे हिसाब में देखें कहाँ पैसे कम हैं।",next:"मात्रा कम करें या रुकें। पहले ग्राहकों से पूछकर पता करें।"},
 needs_more_facts:{summary:"अभी कुछ बातें पता करनी हैं। इनके बिना खर्च का फैसला न लें।",next:"नीचे दिए सवालों के जवाब जानकर हिसाब फिर देखें।"},
 caution:{summary:"अभी कुछ जानकारी की पुष्टि नहीं है। पहले छोटी, रोक सकने वाली कोशिश करें।",next:"छोटी कोशिश से देखें सच में पैसे मिलते हैं या नहीं।"},
 hold:{summary:"पुरानी जानकारी या कुछ सवाल अभी पक्के करने हैं। तब तक रुकें।",next:"बदली और अधूरी जानकारी देखकर हिसाब फिर लगाएँ।"},
 go:{summary:"अब तक पक्की बातों से छोटी, रोक सकने वाली कोशिश पर विचार कर सकते हैं। यह खर्च की अनुमति नहीं है।",next:"छोटी कोशिश करके जाँचें कि सच में पैसे मिलते हैं या नहीं।"}
 };
 return words[receipt.verdict]??(locale==="te"?{summary:"ఈ లెక్క ఫలితం ఇంకా నిర్ధారించలేదు.",next:"వివరాలు మళ్లీ చూడండి. అప్పటివరకు ఖర్చు చేయొద్దు."}:{summary:"इस हिसाब का नतीजा अभी पक्का नहीं है।",next:"जानकारी फिर जाँचें। तब तक खर्च न करें।"});
}
