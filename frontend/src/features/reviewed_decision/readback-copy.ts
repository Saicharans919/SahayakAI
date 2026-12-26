
import type {Next} from "../f03_money/lotDecisionWire";
import type {IdeaUnknown} from "./currentReadback";
type Words=readonly [string,string,string];
export const readbackCopy={
 why:["Why this check","ఈ తనిఖీ ఎందుకు","यह जाँच क्यों"],
 basis:["Based on what you reported and reviewed. No market evidence was established.","మీరు చెప్పి చూసుకున్న వివరాల ఆధారమే. మార్కెట్ గురించి ఆధారం నిర్ధారించలేదు.","यह आपके बताए और जाँचे विवरण पर आधारित है। बाज़ार का कोई प्रमाण स्थापित नहीं हुआ।"],
 adopt:["Keep this as my next check","దీన్ని నా తదుపరి తనిఖీగా ఉంచు","इसे अपनी अगली जाँच बनाएँ"],
 pause:["Pause without taking action","ఏ చర్య తీసుకోకుండా ఆగు","बिना कार्रवाई किए रुकें"],
 adopted:["Your chosen next check for this visit.","ఈ సందర్శనలో మీరు ఎంచుకున్న తదుపరి తనిఖీ.","इस बार के लिए आपकी चुनी अगली जाँच।"],
 unresolvedAction:["I tried this check but still do not know","తనిఖీ చేశాను, ఇంకా తెలియదు","जाँच की, फिर भी पता नहीं चला"],
 unresolved:["You reported trying the check, but there is no new answer. The original facts and unknowns have not changed.","తనిఖీ చేశానని చెప్పారు, కానీ కొత్త జవాబు లేదు. ముందు వివరాలు, తెలియని విషయాలు మారలేదు.","आपने जाँच की बात बताई, लेकिन कोई नया जवाब नहीं है। पहले के तथ्य और अनजान बातें नहीं बदलीं।"],
 paused:["Paused. No decision was applied to your business.","ఆపారు. మీ వ్యాపారానికి ఏ నిర్ణయం వర్తించలేదు.","रुक गए। आपके कारोबार पर कोई फैसला लागू नहीं हुआ।"],
 unsent:["Private reminder for this visit only. Nothing was sent or saved by choosing this next step.","ఈ సందర్శనలో మీకు మాత్రమే. ఏమీ పంపలేదు, దాచలేదు.","सिर्फ़ इस बार के लिए निजी याद। कुछ भेजा या सहेजा नहीं गया।"],
 revise:["Return to the details for a fresh review","కొత్త తనిఖీ కోసం వివరాలకు తిరిగి వెళ్ళు","नई जाँच के लिए फिर विवरण देखें"],
 noAttempt:["This path is to pause, not to try or spend.","ఇది ఆగడానికి, ప్రయత్నం లేదా ఖర్చు చేయడానికి కాదు.","यह रुकने का रास्ता है, आज़माने या खर्च करने का नहीं।"],
 reported:["What you reported","మీరు చెప్పినది","आपने जो बताया"],
 proposed:["Proposed change only, not tested","అనుకున్న మార్పు మాత్రమే, పరీక్షించలేదు","सिर्फ प्रस्तावित बदलाव, परखा नहीं गया"],
 missing:["What is still unknown","ఇంకా తెలియాల్సింది","अभी क्या पता करना है"],
 switchLabel:["What could change this decision","ఈ నిర్ణయం మార్చగల విషయం","किस बात से फैसला बदल सकता है"],
} as const satisfies Record<string,Words>;
export const ideaUnknownCopy={
 switching_benefit:["What benefit would make switching from the current alternative worthwhile?","ఇప్పుడున్న మార్గం నుంచి మారేంత ప్రయోజనం ఏది?","मौजूदा तरीके से बदलना किस फ़ायदे के लिए सही होगा?"],
 benefit_of_change:["Would the proposed small change help with the reported need?","చెప్పిన అవసరానికి చిన్న మార్పు సహాయపడుతుందా?","क्या छोटा बदलाव बताई गई ज़रूरत में मदद करेगा?"],
 different_friction:["Is there a different step with a real difficulty?","వేరే ఏ దశలో నిజంగా ఇబ్బంది ఉందా?","क्या किसी दूसरे कदम पर असली दिक्कत है?"],
 performance_with_change:["What happens when that one step is changed?","ఆ ఒక్క దశ మార్చినప్పుడు ఏమవుతుంది?","उस एक कदम को बदलने पर क्या होता है?"],
 specific_buyer_example:["What concrete example can the person give?","ఆ వ్యక్తి చెప్పగల నిర్దిష్ట ఉదాహరణ ఏది?","वह व्यक्ति कौन सा ठोस उदाहरण दे सकता है?"],
 specific_process_step:["What happens in the particular step to be observed?","గమనించాల్సిన నిర్దిష్ట దశలో ఏమవుతుంది?","जिस खास कदम को देखना है उसमें क्या होता है?"],
 no_new_finding:["A new check has not been completed.","కొత్త తనిఖీ పూర్తి కాలేదు.","नई जाँच पूरी नहीं हुई है।"],
 proposed_change_untried:["The proposed change has not been checked yet.","అనుకున్న మార్పును ఇంకా తనిఖీ చేయలేదు.","प्रस्तावित बदलाव की अभी जाँच नहीं हुई है।"]
} as const satisfies Record<IdeaUnknown,Words>;

export const lotReasonCopy={
 "review_paid_record": [
  "You marked the original lot as already paid, so the open question is what record you have, not whether to pay it again.",
  "మొదటి లాట్‌కు ఇప్పటికే చెల్లించానన్నారు. ఇప్పుడు చూడాల్సింది మీ దగ్గర ఉన్న రికార్డు, మళ్లీ చెల్లించడం కాదు.",
  "आपने बताया कि पहले लॉट का भुगतान हो चुका है। अब उसका रिकॉर्ड देखना है, दोबारा भुगतान नहीं करना।"
 ],
 "seek_current_terms": [
  "The original amount was not confirmed as an unpaid quote.",
  "మొదటి మొత్తం ఇంకా చెల్లించాల్సిన కొటేషన్ అని నిర్ధారించలేదు.",
  "पहली रकम को अभी चुकाने वाले कोटेशन के रूप में पक्का नहीं किया गया।"
 ],
 "check_smaller_quote": [
  "You have not reviewed a separate quote for fewer units.",
  "తక్కువ యూనిట్లకు వేరే కొటేషన్ ఇంకా చూడలేదు.",
  "कम इकाइयों का अलग कोटेशन अभी नहीं देखा है।"
 ],
 "verify_original_cash": [
  "The original unpaid quote has no matching confirmed cash for its payment date.",
  "మొదటి కొటేషన్ చెల్లించే తేదీకి ఎంత డబ్బు పక్కన ఉందో నిర్ధారించలేదు.",
  "पहले कोटेशन की भुगतान तारीख के लिए अलग रखी रकम पक्की नहीं है।"
 ],
 "verify_smaller_cash": [
  "There is a separate smaller quote, but no confirmed cash matched to its payment date.",
  "చిన్న లాట్‌కి వేరే కొటేషన్ ఉంది. దాని చెల్లింపు తేదీకి పక్కన ఉన్న డబ్బు నిర్ధారించలేదు.",
  "छोटे लॉट का अलग कोटेशन है, लेकिन उसकी तारीख के लिए अलग रखी रकम पक्की नहीं है।"
 ],
 "review_original_quote": [
  "The money you reported setting aside covers the original quote on its date. That makes a further check possible, not a purchase.",
  "మీరు పక్కన పెట్టానన్న డబ్బు మొదటి కొటేషన్ తేదీకి సరిపోతోంది. ఇంకా తనిఖీ చేయవచ్చు, కొనాలనే నిర్ణయం కాదు.",
  "आपने जितनी रकम अलग रखने की बात कही, वह पहली तारीख के कोटेशन को पूरा करती है। आगे जाँच हो सकती है, यह खरीद का फैसला नहीं है।"
 ],
 "review_smaller_quote": [
  "You reviewed a separate price for fewer units; it does not have to be estimated from the original lot.",
  "తక్కువ యూనిట్లకు మీరు వేరే ధర చూశారు. మొదటి లాట్ ధర నుంచి దాన్ని ఊహించాల్సిన అవసరం లేదు.",
  "आपने कम इकाइयों का अलग दाम देखा है। पहले लॉट से उसका अनुमान लगाने की जरूरत नहीं है।"
 ],
 "seek_terms_or_pause": [
  "At least one reviewed quote exceeds the stated spending limit or the cash set aside for it.",
  "చూసిన కొటేషన్లలో కనీసం ఒకటి చెప్పిన ఖర్చు పరిమితిని లేదా దానికోసం పక్కన పెట్టిన డబ్బును మించుతోంది.",
  "देखे गए कोटेशन में कम से कम एक बताई गई खर्च की सीमा या उसके लिए अलग रखी रकम से अधिक है।"
 ],
 "check_capacity_or_margin": [
  "The time or cost assumptions behind the estimate need another look.",
  "అంచనాలో వాడిన సమయం లేదా ఖర్చు వివరాలను మళ్లీ చూడాలి.",
  "अनुमान में माने गए समय या लागत को फिर से देखना है।"
 ],
 "pause_no_spend": [
  "Nothing in this comparison requires you to spend. You can leave the checks open.",
  "ఈ పోలిక వల్ల మీరు ఖర్చు చేయాల్సిన అవసరం లేదు. తనిఖీలను తర్వాత చూసుకోవచ్చు.",
  "इस तुलना के कारण खर्च करना जरूरी नहीं है। जाँच बाद के लिए छोड़ सकते हैं।"
 ]
} as const satisfies Record<Next,Words>;
