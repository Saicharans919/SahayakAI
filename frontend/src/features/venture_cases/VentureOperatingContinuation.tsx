import { useLayoutEffect, useRef, useState } from "react";
import { apiClient, COOKIE_SESSION_SENTINEL, type VentureCaseResponse } from "../../api/client";
import type { components } from "../../api/schema";
import { humanizeOrderStatus } from "../../i18n/humanize";
import { formatPaise } from "../../i18n/localNumbers";
import type { LinkedMaterialLine } from "../f04_operate/material-line-review";
import { admitLinkedOrderContext, linkedOrderNext, type LinkedOrderContext } from "./linked-order-context";
import VentureAddOrder from "./VentureAddOrder";

type Locale = "en" | "te" | "hi";
type Workspace = components["schemas"]["VentureOrderWorkspaceResponse"];
type Choice = components["schemas"]["VentureOrderChoice"];
export type WorkspaceTask = "orders" | "stock" | "cash" | "profit" | "schemes";
export type WorkspaceOrder = Readonly<{ orderId: string; label: string; materialLine?: LinkedMaterialLine }>;
export type WorkspaceCase = Readonly<{ id: string; label: string; revision: number }>;
type EditableField = "work_place" | "sell_place" | "channel";
const words = {
  en: {
    title: "Your business workspace", boundary: "This saved plan is not permission to launch. Orders specifically linked below belong to this plan; other tasks show account-wide records and estimates.",
    next: "One thing to check next", nextNote: "Based only on the details you have saved. Check the reviewed setup plan if you have one; it may contain a more specific next step.",
    work: "Choose where you could do the work; ask about access and permission before spending.", sell: "Choose where to reach a buyer and ask what they use today.",
    channel: "Ask how a possible buyer would normally buy this, before paying for a sales channel.", buyer: "Ask a possible buyer about their current solution and what they would change. Interest is not an order.",
    running: "Check one recorded order and what money was actually received before planning the next purchase.",
    stock: "Check materials", cash: "Check cash and money owed", profit: "Check price and profit", schemes: "Find official rules and help",
    accountWide: "Account-wide check; no business-specific stock, balance or eligibility is assumed.",
    openOrder: "Open this linked order", heldProfile: "This test profile does not link orders to a plan or change existing plan details. The tasks below are account-wide.",
    edit: "Update one saved detail", editField: "Which detail?", workField: "Work place", sellField: "Selling place", channelField: "Selling method",
    editValue: "New detail (area or method, not personal contact details)", editReview: "Review this change", editConfirm: "I confirm this change to the selected business plan.",
    editSubmit: "Save this change", editHeld: "This change could not be verified. Refresh the saved plan before trying again.", editCancel: "Cancel change", unknownDetail:"Not known / cleared",
    open: "Open orders and payments", link: "Link an existing order to this plan", linked: "Orders explicitly linked to this plan",
    select: "Choose a recorded order", review: "Review the order link", confirm: "I confirm this existing order belongs to this business plan.",
    submit: "Confirm order link", noOrders: "No unlinked confirmed orders are available. Open orders and payments when you actually have an order.",
    note: "Only the association is saved. No order, payment, stock or account-wide balance changes. Linking does not approve business setup.",
    busy: "Checking the account…", held: "Could not verify this link. Refresh the list before trying again. Do not create another order.",
    added: "Order saved for this business.", saved: "Order link recorded.", refresh: "Refresh recorded orders", close: "Close order links", limited: "Showing up to 100 recent orders.",
    unspecified: "Date not recorded", noLinks: "No orders linked yet.", reviewLabel: "Selected order", change: "Choose a different order",
  },
  te: {
    title: "మీ వ్యాపారం పనులు", boundary: "ఇది సేవ్ చేసిన ప్లాన్, వ్యాపారం మొదలుపెట్టే అనుమతి కాదు. కింద కలిపిన ఆర్డర్లు మాత్రమే ఈ ప్లాన్‌వి. మిగతా పనులు ఖాతా మొత్తానికి సంబంధించినవి.",
    next: "ఇప్పుడు తెలుసుకోవాల్సిన ఒక విషయం", nextNote: "మీరు సేవ్ చేసిన వివరాల ఆధారంగా సూచన. మీరు చూసిన సెటప్ ప్లాన్ ఉంటే దానిలో తర్వాత పని చూడండి.",
    work: "ఎక్కడ పని చేయాలో ఎంచుకుని, ఖర్చు ముందు ఆ చోటు వాడుకోవచ్చో అడగండి.", sell: "కొనేవారిని ఎక్కడ కలవాలో ఎంచుకుని, వారు ఇప్పుడు ఏది వాడుతున్నారో అడగండి.",
    channel: "అమ్మే పద్ధతికి ఖర్చు చేయకముందే కొనేవారు సాధారణంగా ఎలా కొంటారో అడగండి.", buyer: "కొనే అవకాశం ఉన్నవారిని ఇప్పుడు ఏది వాడుతున్నారు, ఏం మార్చాలనుకుంటున్నారో అడగండి. ఆసక్తి ఆర్డర్ కాదు.",
    running: "మరో కొనుగోలుకు ముందు ఒక ఆర్డర్, నిజంగా అందిన డబ్బు చూడండి.",
    stock: "సరుకు లెక్క", cash: "డబ్బు, రావాల్సిన బాకీ", profit: "ధర, లాభం", schemes: "ప్రభుత్వ నిబంధనలు, సహాయం",
    accountWide: "ఇది ఖాతా మొత్తానికి సంబంధించిన పని; ఈ ప్లాన్‌కే చెందిన సరుకు, డబ్బు లేదా అర్హత అని అనుకోము.",
    openOrder: "కలిపిన ఆర్డర్ తెరవండి", heldProfile: "ఈ పరీక్షలో ఆర్డర్‌ను ప్లాన్‌తో కలపడం లేదా పాత ప్లాన్ మార్చడం లేదు. కింది పనులు ఖాతా మొత్తానివి.",
    edit: "సేవ్ చేసిన ఒక వివరాన్ని మార్చండి", editField: "ఏ వివరాన్ని?", workField: "పని చేసే చోటు", sellField: "అమ్మే చోటు", channelField: "అమ్మే పద్ధతి",
    editValue: "కొత్త వివరాన్ని రాయండి (ప్రాంతం లేదా పద్ధతి మాత్రమే, ఫోన్ లేదా వ్యక్తిగత వివరాలు కాదు)", editReview: "మార్పును సరిచూడండి", editConfirm: "ఎంచుకున్న ప్లాన్‌కు ఈ మార్పును నిర్ధారిస్తున్నాను.",
    editSubmit: "మార్పు సేవ్ చేయండి", editHeld: "మార్పు సేవ్ అయిందో నిర్ధారించలేకపోయాం. ప్లాన్ మళ్లీ తెరిచి చూడండి.", editCancel: "మార్పు వద్దు", unknownDetail:"ఇంకా తెలియదు / తీసేశాం",
    open: "ఆర్డర్లు, చెల్లింపులు తెరవండి", link: "ఉన్న ఆర్డర్‌ను ఈ ప్లాన్‌తో కలపండి", linked: "ఈ ప్లాన్‌తో కలిపిన ఆర్డర్లు",
    select: "నమోదైన ఆర్డర్ ఎంచుకోండి", review: "ఈ ఆర్డర్‌ను ప్లాన్‌తో కలపడం సరిచూడండి", confirm: "ఈ ఆర్డర్ ఈ వ్యాపార ప్లాన్‌కు చెందినదని నిర్ధారిస్తున్నాను.",
    submit: "ఆర్డర్‌ను కలపండి", noOrders: "కలపని నిర్ధారించిన ఆర్డర్లు లేవు. నిజంగా ఆర్డర్ వచ్చినప్పుడు ఆర్డర్లు, చెల్లింపులు తెరవండి.",
    note: "ఆర్డర్, ప్లాన్ మధ్య సంబంధం మాత్రమే సేవ్ అవుతుంది. ఆర్డర్, చెల్లింపు, స్టాక్, ఖాతా డబ్బు మారవు. వ్యాపారం మొదలుపెట్టే అనుమతి కాదు.",
    busy: "ఖాతా చూస్తున్నాం…", held: "ఆర్డర్ కలిసిందో నిర్ధారించలేకపోయాం. మళ్లీ జాబితా చూడండి. మరో ఆర్డర్ సృష్టించవద్దు.",
    added: "ఈ వ్యాపారానికి ఆర్డర్ సేవ్ అయింది.", saved: "ఆర్డర్ ప్లాన్‌తో కలిసింది.", refresh: "నమోదైన ఆర్డర్లు మళ్లీ చూడండి", close: "ఆర్డర్ సంబంధాలు మూసేయండి", limited: "ఇటీవలి 100 ఆర్డర్ల వరకు చూపుతున్నాం.",
    unspecified: "తేదీ నమోదు కాలేదు", noLinks: "ఇంకా ఆర్డర్లు కలపలేదు.", reviewLabel: "ఎంచుకున్న ఆర్డర్", change: "వేరే ఆర్డర్ ఎంచుకోండి",
  },
  hi: {
    title: "आपके कारोबार का काम", boundary: "यह सेव किया प्लान कारोबार शुरू करने की अनुमति नहीं। नीचे जोड़े गए ऑर्डर ही इस प्लान के हैं; अन्य काम पूरे खाते के रिकॉर्ड और अनुमान दिखाते हैं।",
    next: "अब एक बात पता करें", nextNote: "सिर्फ सेव की गई जानकारी पर सुझाव। अगर जाँचा हुआ सेटअप प्लान है, उसमें अगला कदम देखें।",
    work: "काम की जगह चुनकर खर्च से पहले इस्तेमाल और अनुमति के बारे में पूछें।", sell: "ग्राहक से मिलने की जगह चुनें और पूछें कि अभी क्या इस्तेमाल करते हैं।",
    channel: "बिक्री के तरीके पर खर्च से पहले ग्राहक से पूछें कि वह आम तौर पर कैसे खरीदते हैं।", buyer: "संभावित ग्राहक से पूछें कि अभी क्या इस्तेमाल करते हैं और क्या बदलना चाहते हैं। दिलचस्पी ऑर्डर नहीं है।",
    running: "अगली खरीद की योजना से पहले एक दर्ज ऑर्डर और वास्तव में मिले पैसे देखें।",
    stock: "सामान जाँचें", cash: "नकद और बकाया", profit: "कीमत और मुनाफा", schemes: "सरकारी नियम और मदद",
    accountWide: "यह पूरे खाते की जाँच है; इस प्लान का अलग स्टॉक, पैसा या पात्रता नहीं माना गया है।",
    openOrder: "जोड़ा ऑर्डर खोलें", heldProfile: "इस टेस्ट में प्लान से ऑर्डर जोड़ना या पुराने प्लान की जानकारी बदलना नहीं है। नीचे के काम पूरे खाते के हैं।",
    edit: "सेव की एक जानकारी बदलें", editField: "कौन सी जानकारी?", workField: "काम की जगह", sellField: "बिक्री की जगह", channelField: "बेचने का तरीका",
    editValue: "नई जानकारी (इलाका या तरीका, निजी संपर्क की जानकारी नहीं)", editReview: "बदलाव जाँचें", editConfirm: "मैं चुने कारोबार प्लान में इस बदलाव की पुष्टि करता हूँ।",
    editSubmit: "बदलाव सेव करें", editHeld: "बदलाव सत्यापित नहीं हुआ। फिर से प्लान खोलकर देखें।", editCancel: "बदलाव रद्द करें", unknownDetail:"अभी पता नहीं / हटाया",
    open: "ऑर्डर और भुगतान खोलें", link: "मौजूदा ऑर्डर इस प्लान से जोड़ें", linked: "इस प्लान से जोड़े गए ऑर्डर",
    select: "दर्ज ऑर्डर चुनें", review: "ऑर्डर जोड़ने की जाँच करें", confirm: "मैं पुष्टि करता हूँ कि यह मौजूदा ऑर्डर इस कारोबार प्लान का है।",
    submit: "ऑर्डर जोड़ने की पुष्टि करें", noOrders: "कोई बिना जुड़ा हुआ पक्का ऑर्डर उपलब्ध नहीं। ऑर्डर मिलने पर ऑर्डर और भुगतान खोलें।",
    note: "सिर्फ संबंध सेव होगा। ऑर्डर, भुगतान, स्टॉक या खाते की रकम नहीं बदलेगी। यह कारोबार शुरू करने की मंज़ूरी नहीं है।",
    busy: "खाता जाँच रहे हैं…", held: "ऑर्डर का जुड़ना सत्यापित नहीं हुआ। फिर सूची देखें। दूसरा ऑर्डर न बनाएँ।",
    added: "इस कारोबार का ऑर्डर सेव हुआ।", saved: "ऑर्डर प्लान से जुड़ा।", refresh: "दर्ज ऑर्डर फिर देखें", close: "ऑर्डर जोड़ना बंद करें", limited: "हाल के 100 तक ऑर्डर दिखाए गए हैं।",
    unspecified: "तारीख़ दर्ज नहीं", noLinks: "अभी कोई ऑर्डर नहीं जुड़ा।", reviewLabel: "चुना गया ऑर्डर", change: "दूसरा ऑर्डर चुनें",
  },
} as const;

const orderWords={
 en:{status:"Recorded order status",unknownStatus:"Status not confirmed",check:"Check this order and its payments",source:"Only the recorded entries for this linked order, not account cash or stock.",received:"Recorded net money received",advance:"Received advance before handover",owed:"Recorded credit still owed",notOwed:"No receivable established in the ledger before handover. Do not treat the unpaid order amount as confirmed credit.",total:"Order amount",noEvents:"No payment events have been recorded in this ledger yet.",handover:"Handover recorded",notHandover:"No handover recorded in this ledger",legacy:"Older payment fields also exist. We cannot safely combine them with the event ledger, so received/owed totals are held.",unbalanced:"The order ledger could not be confirmed. Totals are held.",held:"The selected order has changed or cannot be verified. Refresh recorded orders before checking again.",reviewLedger:"Review the order ledger before recording money.",reviewCancelled:"Review the cancellation or refund before taking another payment.",reviewHandover:"Check the order and record the actual handover when it happens.",reviewCredit:"Check the recorded outstanding amount before collecting or recording payment.",reviewSettled:"No recorded credit remains. Check the order history before another payment.",materials:"Material checks for this order's recorded lines",materialNote:"Stock rows are still your account's recorded stock. A line selection does not reserve stock or verify a recipe.",materialOpen:"Check materials for this line",noLines:"No confirmed, dated, admissible line for a material check is available."},
 te:{status:"నమోదైన ఆర్డర్ స్థితి",unknownStatus:"స్థితి నిర్ధారణ కాలేదు",check:"ఈ ఆర్డర్, చెల్లింపులు చూడండి",source:"ఇవి ఈ ప్లాన్‌తో కలిపిన ఆర్డర్ నమోదులు మాత్రమే, ఖాతా మొత్తం డబ్బు లేదా సరుకు కాదు.",received:"నమోదైన నికరంగా అందిన డబ్బు",advance:"సరుకు ఇచ్చే ముందు అందిన అడ్వాన్స్",owed:"నమోదైన రావాల్సిన బాకీ",notOwed:"అందజేత నమోదు ముందు రావాల్సిన బాకీ నిర్ధారణ కాలేదు. చెల్లించని మొత్తాన్ని పక్కా బాకీ అనుకోకండి.",total:"ఆర్డర్ మొత్తం",noEvents:"ఈ ఆర్డర్ లెక్కల్లో చెల్లింపు నమోదు ఇంకా లేదు.",handover:"సరుకు అందజేత నమోదైంది",notHandover:"ఈ ఆర్డర్ లెక్కల్లో అందజేత నమోదు లేదు",legacy:"పాత చెల్లింపు వివరాలు కూడా ఉన్నాయి. రెండు లెక్కలు కలపలేం; అందిన డబ్బు, బాకీ ఇప్పుడు నిర్ధారించము.",unbalanced:"ఆర్డర్ లెక్క నిర్ధారణ కాలేదు. మొత్తాలు చూపము.",held:"ఎంచుకున్న ఆర్డర్ మారింది లేదా నిర్ధారించలేకపోయాం. జాబితా మళ్లీ చూడండి.",reviewLedger:"డబ్బు నమోదు చేసే ముందు ఆర్డర్ లెక్క చూడండి.",reviewCancelled:"మరో చెల్లింపుకు ముందు రద్దు లేదా తిరిగి ఇచ్చిన డబ్బు చూడండి.",reviewHandover:"ఆర్డర్ చూసి నిజంగా సరుకు ఇచ్చిన తర్వాత నమోదు చేయండి.",reviewCredit:"డబ్బు వసూలు లేదా నమోదు చేసే ముందు రావాల్సిన బాకీ చూడండి.",reviewSettled:"నమోదైన రావాల్సిన బాకీ లేదు. మరో చెల్లింపుకు ముందు పాత లెక్క చూడండి.",materials:"ఈ ఆర్డర్‌లోని వస్తువుకు సరుకు లెక్క",materialNote:"సరుకు నిల్వ మీ ఖాతా మొత్తానికి సంబంధించినది. ఒక వస్తువును ఎంచుకుంటే సరుకు నిల్వ కేటాయింపు కాదు, నిష్పత్తి నిర్ధారణ కాదు.",materialOpen:"ఈ వస్తువుకు సరుకు లెక్క చూడండి",noLines:"సరుకు లెక్కకు నిర్ధారించిన తేదీ, పరిమాణం ఉన్న వస్తువు ఏదీ అందుబాటులో లేదు."},
 hi:{status:"दर्ज ऑर्डर की स्थिति",unknownStatus:"स्थिति पक्की नहीं",check:"इस ऑर्डर और भुगतान को जाँचें",source:"सिर्फ इस जुड़े ऑर्डर की दर्ज एंट्री, पूरे खाते का पैसा या स्टॉक नहीं।",received:"दर्ज शुद्ध प्राप्त पैसा",advance:"सुपुर्दगी से पहले मिला अग्रिम",owed:"दर्ज बाकी उधार",notOwed:"सुपुर्दगी से पहले लेज़र में बकाया तय नहीं हुआ। ऑर्डर की बाकी रकम को पक्का उधार न मानें।",total:"ऑर्डर की रकम",noEvents:"इस ऑर्डर लेज़र में अभी भुगतान दर्ज नहीं है।",handover:"सुपुर्दगी दर्ज हुई",notHandover:"इस लेज़र में सुपुर्दगी दर्ज नहीं",legacy:"पुरानी भुगतान जानकारी भी है। उसे इवेंट लेज़र से सुरक्षित रूप से नहीं जोड़ सकते; प्राप्त और बाकी रकम अभी नहीं दिखती।",unbalanced:"ऑर्डर का हिसाब पक्का नहीं हुआ। रकम नहीं दिखती।",held:"चुना ऑर्डर बदल गया है या पुष्ट नहीं हुआ। पहले दर्ज ऑर्डर की सूची फिर देखें।",reviewLedger:"पैसे दर्ज करने से पहले ऑर्डर लेज़र जाँचें।",reviewCancelled:"दूसरा भुगतान लेने से पहले रद्द या वापस किए पैसे की जाँच करें।",reviewHandover:"ऑर्डर जाँचें और असली सुपुर्दगी होने पर दर्ज करें।",reviewCredit:"वसूली या भुगतान दर्ज करने से पहले दर्ज बकाया जाँचें।",reviewSettled:"कोई दर्ज उधार बाकी नहीं। दूसरा भुगतान लेने से पहले ऑर्डर का हिसाब देखें।",materials:"इस ऑर्डर की दर्ज चीज़ों के लिए सामान जाँच",materialNote:"स्टॉक पूरे खाते का दर्ज स्टॉक है। चीज़ चुनने से स्टॉक आरक्षित या अनुपात पक्का नहीं होता।",materialOpen:"इस चीज़ के लिए सामान जाँचें",noLines:"सामान जाँच के लिए पक्की तारीख़ और मान्य मात्रा वाली चीज़ उपलब्ध नहीं है।"},
} as const;
const stageWords={
 en:{unread:"First open the linked orders below to see whether you have work to finish.",choose:"You have a linked order. Choose an order below to see what needs doing next.",held:"We couldn't verify this order. Refresh its record before preparing goods or collecting money.",scope:"Based only on this selected linked order.",prepare:"Check the materials and quantity you need to finish this recorded order. Record the actual handover only when it happens.",prepareAdvance:"An advance is recorded for this order. Check what materials you need to finish it, then record the actual handover when it happens.",handover:"Check the order details and actual handover before recording another payment.",credit:"The order has been handed over. Check the recorded amount still owed before collecting or recording a payment.",settled:"No recorded money is still owed for this order. Check the order history before making another purchase.",cancelled:"Check the recorded cancellation or refund before taking another payment.",ledger:"The payment record needs checking first. Do not assume you have received money.",material:"Check the materials for",order:"Open the selected order"},
 te:{unread:"ముందుగా కింద కలిపిన ఆర్డర్లు తెరిచి పూర్తి చేయాల్సిన పని ఉందో చూడండి.",choose:"మీ ప్లాన్‌తో ఆర్డర్ కలిపారు. ఇప్పుడు చేయాల్సిన పని తెలుసుకోవడానికి కింద ఆర్డర్ ఎంచుకోండి.",held:"ఈ ఆర్డర్ నిర్ధారించలేకపోయాం. సరుకు తయారు చేయడానికి లేదా డబ్బు తీసుకోవడానికి ముందు మళ్లీ ఆర్డర్ చూడండి.",scope:"ఎంచుకున్న ఈ ఆర్డర్ నమోదుల ఆధారంగా మాత్రమే.",prepare:"ఈ ఆర్డర్ పూర్తి చేయడానికి ఎంత సరుకు కావాలో చూడండి. నిజంగా ఇచ్చిన తర్వాతే సరుకు ఇచ్చినట్టు నమోదు చేయండి.",prepareAdvance:"ఈ ఆర్డర్‌కు అడ్వాన్స్ నమోదైంది. పూర్తి చేయడానికి ఎంత సరుకు కావాలో చూడండి. నిజంగా ఇచ్చిన తర్వాతే నమోదు చేయండి.",handover:"మరో చెల్లింపు నమోదు ముందు ఆర్డర్ వివరాలు, నిజంగా సరుకు ఇచ్చారో చూడండి.",credit:"సరుకు ఇచ్చినట్టు నమోదైంది. డబ్బు వసూలు లేదా నమోదు ముందు రావాల్సిన బాకీ చూడండి.",settled:"ఈ ఆర్డర్‌కు రావాల్సిన బాకీగా ఏమీ నమోదు లేదు. మరో కొనుగోలు ముందు ఆర్డర్ వివరాలు చూడండి.",cancelled:"మరో చెల్లింపు తీసుకునే ముందు రద్దు లేదా తిరిగి ఇచ్చిన డబ్బు చూడండి.",ledger:"ముందు చెల్లింపు లెక్క సరిచూడండి. డబ్బు వచ్చినట్టు అనుకోకండి.",material:"దీనికి కావాల్సిన సరుకు చూడండి",order:"ఎంచుకున్న ఆర్డర్ తెరవండి"},
 hi:{unread:"पहले नीचे जुड़े ऑर्डर खोलें और देखें कोई काम पूरा करना बाकी है या नहीं।",choose:"इस प्लान में ऑर्डर जुड़ा है। अगला काम देखने के लिए नीचे ऑर्डर चुनें।",held:"इस ऑर्डर की पुष्टि नहीं हो सकी। सामान तैयार करने या पैसे लेने से पहले रिकॉर्ड फिर देखें।",scope:"सिर्फ़ इसी चुने हुए जुड़े ऑर्डर के रिकॉर्ड पर आधारित।",prepare:"इस दर्ज ऑर्डर को पूरा करने के लिए कितना सामान चाहिए, जाँचें। सामान वास्तव में देने के बाद ही सुपुर्दगी दर्ज करें।",prepareAdvance:"इस ऑर्डर का अग्रिम दर्ज है। पूरा करने के लिए ज़रूरी सामान जाँचें, फिर वास्तव में सामान देने पर ही दर्ज करें।",handover:"दूसरा भुगतान दर्ज करने से पहले ऑर्डर और असली सुपुर्दगी जाँचें।",credit:"सामान दिया जा चुका है। पैसे लेने या दर्ज करने से पहले दर्ज बकाया देखें।",settled:"इस ऑर्डर का कोई दर्ज बकाया नहीं है। अगली खरीद से पहले ऑर्डर का हिसाब देखें।",cancelled:"दूसरा भुगतान लेने से पहले रद्द ऑर्डर या लौटाए पैसे जाँचें।",ledger:"पहले भुगतान का रिकॉर्ड जाँचें। पैसे मिलने का अनुमान न लगाएँ।",material:"इसके लिए सामान जाँचें",order:"चुना ऑर्डर खोलें"},
} as const;
export function recordedOrderNext(context:LinkedOrderContext):"prepare"|"prepareAdvance"|"handover"|"credit"|"settled"|"cancelled"|"ledger" {
  const next=linkedOrderNext(context),p=context.detail.projection;
  if(next==="reviewLedger"||!p)return "ledger";
  if(next==="reviewCancelled")return "cancelled";
  if(next==="reviewCredit")return "credit";
  if(next==="reviewSettled")return "settled";
  if(context.detail.order.order_status!=="confirmed")return "handover";
  return p.advance_liability_paise>0?"prepareAdvance":"prepare";
}
type Props={locale:Locale; token:string; ownerId:string; venture:VentureCaseResponse; allowLink:boolean; currentVisit:()=>boolean; onOpenOperating:(task:WorkspaceTask,order?:WorkspaceOrder)=>void; onUpdated:(row:VentureCaseResponse)=>void};
const validId=(s:unknown):s is string=>typeof s==="string"&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(s);
const positive=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0;
function admitted(value:Workspace, venture:VentureCaseResponse):boolean{
  if(!value||value.venture_id!==venture.venture_id||value.case_revision!==venture.case_revision||typeof value.limited!=="boolean"||
     !Array.isArray(value.available_orders)||!Array.isArray(value.linked_orders))return false;
  const rows=[...value.available_orders,...value.linked_orders];
  return rows.length<=100&&new Set(rows.map(x=>x?.order_id)).size===rows.length&&rows.every(x=>x&&validId(x.order_id)&&
    typeof x.customer_label==="string"&&typeof x.order_status==="string"&&positive(x.order_version)&&
    (x.scheduled_for===null||typeof x.scheduled_for==="string"&&/^\d{4}-\d{2}-\d{2}$/u.test(x.scheduled_for)))&&
    value.available_orders.every(x=>x.linked_case_revision===null&&["confirmed","fulfilled"].includes(x.order_status))&&
    value.linked_orders.every(x=>positive(x.linked_case_revision)&&x.linked_case_revision<=value.case_revision);
}
const css="min-h-[48px] w-full rounded-xl border border-borderStrong px-3 py-2 font-semibold";
function csrfValue(){
  try{const found=document.cookie.split(";").map(x=>x.trim()).filter(x=>x.startsWith("sahayak_csrf="));return found.length===1?decodeURIComponent(found[0].slice("sahayak_csrf=".length))||null:null;}catch{return null;}
}
export function workspaceNext(venture:VentureCaseResponse):"work"|"sell"|"channel"|"buyer"|"running"{
  return !venture.work_place?.trim()?"work":!venture.sell_place?.trim()?"sell":!venture.channel?.trim()?"channel":venture.entry_mode==="existing_operator"?"running":"buyer";
}
const safeDetail=(v:string,max:number)=>v.trim().length<=max&&!/[\p{Cc}\p{Cf}]|https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|\p{Nd}{7,}/u.test(v.trim());
export default function VentureOperatingContinuation({locale,token,ownerId,venture,allowLink,currentVisit,onOpenOperating,onUpdated}:Props){
  const w=words[locale],ow=orderWords[locale],sw=stageWords[locale],alive=useRef(false),request=useRef<AbortController|null>(null),lease=useRef<object>({});
  const current=useRef(currentVisit);useLayoutEffect(()=>{current.current=currentVisit},[currentVisit]);
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[workspace,setWorkspace]=useState<Workspace|null>(null);
  const [choice,setChoice]=useState(""),[checked,setChecked]=useState(false),[review,setReview]=useState<Choice|null>(null);
  const [message,setMessage]=useState<"held"|"saved"|"added"|null>(null);
  const [addOrder,setAddOrder]=useState(false);
  const [orderDetail,setOrderDetail]=useState<{choice:Choice; context:LinkedOrderContext|null}|null>(null);
  function clearOrderDetail(){setOrderDetail(null);}
  const [editField,setEditField]=useState<EditableField|null>(null),[editValue,setEditValue]=useState(""),[editReview,setEditReview]=useState(false),[editConfirmed,setEditConfirmed]=useState(false),[editHeld,setEditHeld]=useState(false);
  const witness=useRef<string|null>(null);
  function resetEdit(){setEditField(null);setEditValue("");setEditReview(false);setEditConfirmed(false);setEditHeld(false);}
  function clearPrivate(){retire();witness.current=null;setAddOrder(false);setOpen(false);setBusy(false);setWorkspace(null);setMessage(null);clearOrderDetail();resetChoice();resetEdit();}

  const retire=()=>{lease.current={};request.current?.abort();request.current=null};
  useLayoutEffect(()=>{
    alive.current=true;
    const check=()=>{if(witness.current!==null&&(document.visibilityState!=="visible"||csrfValue()!==witness.current))clearPrivate()};
    const pagehide=()=>clearPrivate();document.addEventListener("visibilitychange",check);window.addEventListener("pagehide",pagehide);const timer=window.setInterval(check,500);
    return()=>{alive.current=false;retire();witness.current=null;document.removeEventListener("visibilitychange",check);window.removeEventListener("pagehide",pagehide);window.clearInterval(timer)};
  },[token,ownerId,venture,locale,allowLink]);
  const live=()=>alive.current&&current.current()&&document.visibilityState==="visible";
  const valid=(c:AbortController)=>live()&&request.current===c&&!c.signal.aborted&&witness.current!==null&&csrfValue()===witness.current;
  async function ownerChecked(c:AbortController){const profile=await apiClient.getMe(token,c.signal);if(!valid(c)||profile.id!==ownerId||profile.practice_mode_enabled!==false)throw Error("Held");}
  const renderLease=lease.current;
  const begin=()=>{if(!live()||request.current||token!==COOKIE_SESSION_SENTINEL)return null;const csrf=csrfValue();if(!csrf||(witness.current&&witness.current!==csrf))return null;witness.current=csrf;const c=new AbortController();request.current=c;setBusy(true);return c};
  function resetChoice(){setChoice("");setChecked(false);setReview(null)}
  async function load(){
    if(!allowLink)return;
    const c=begin();if(!c)return;lease.current={};setOpen(true);setWorkspace(null);setMessage(null);clearOrderDetail();resetChoice();resetEdit();
    try{await ownerChecked(c);const response=await apiClient.getVentureOrderWorkspace(venture.venture_id,token,c.signal);await ownerChecked(c);
      if(valid(c)){if(!admitted(response,venture))throw Error("Held");setWorkspace(response)}
    }catch{if(valid(c))setMessage("held")}
    finally{if(valid(c)){request.current=null;setBusy(false)}}
  }
  async function submit(){
    if(!allowLink||!checked||!review||!workspace||lease.current!==renderLease||!workspace.available_orders.includes(review))return;
    const c=begin();if(!c)return;lease.current={};setChecked(false);setReview(null);setMessage(null);clearOrderDetail();
    try{
      await ownerChecked(c);const result=await apiClient.linkExistingVentureOrder(venture.venture_id,{order_id:review.order_id,expected_case_revision:venture.case_revision,
        expected_order_version:review.order_version,founder_confirmed:true},token,c.signal);
      if(valid(c)){
        if(!result||result.venture_id!==venture.venture_id||result.order_id!==review.order_id||
           result.linked_case_revision!==venture.case_revision||typeof result.already_linked!=="boolean")throw Error("Held");
        await ownerChecked(c);const confirmed=await apiClient.getVentureOrderWorkspace(venture.venture_id,token,c.signal);await ownerChecked(c);
        if(!valid(c)||!admitted(confirmed,venture)||!confirmed.linked_orders.some(o=>o.order_id===review.order_id&&o.linked_case_revision===result.linked_case_revision))throw Error("Held");
        setWorkspace(confirmed);setChoice("");setMessage("saved");
      }
    }catch{if(valid(c)){setWorkspace(null);setMessage("held")}}
    finally{if(valid(c)){request.current=null;setBusy(false)}}
  }
  async function readLinkedOrder(choice:Choice){
    if(!allowLink||!workspace?.linked_orders.includes(choice)||witness.current!==csrfValue())return;
    const c=begin();if(!c)return;lease.current={};clearOrderDetail();
    try{
      await ownerChecked(c);
      const raw=await apiClient.getVentureLinkedOrderDetail(venture.venture_id,choice.order_id,token,c.signal);
      await ownerChecked(c);
      if(valid(c))setOrderDetail({choice,context:admitLinkedOrderContext(raw,venture,choice)});
    }catch{if(valid(c))setOrderDetail({choice,context:null});}
    finally{if(valid(c)){request.current=null;setBusy(false);}}
  }
  function orderStatus(o:Choice){return ["draft","confirmed","fulfilled","cancelled","refunded"].includes(o.order_status)?humanizeOrderStatus(o.order_status,locale):ow.unknownStatus}
  function orderContext(context:LinkedOrderContext,choice:Choice){
    const p=context.detail.projection;
    const next=linkedOrderNext(context);
    return <div className="space-y-2 rounded-lg border border-borderSubtle p-3" data-testid={"venture-linked-order-detail-"+choice.order_id}>
      <p className="text-sm text-inkMuted">{ow.source}</p>
      {p?<><p>{ow.total}: <strong data-testid="venture-order-total">{formatPaise(p.order_total_paise,locale)}</strong></p>
        <p>{p.handover_completed?ow.received:ow.advance}: <strong data-testid="venture-order-received">{formatPaise(p.physical_cash_received_paise+p.digital_received_paise,locale)}</strong></p>
        {!p.event_count&&<p role="note">{ow.noEvents}</p>}
        <p>{p.handover_completed?ow.handover:ow.notHandover}</p>
        {p.handover_completed?<p>{ow.owed}: <strong data-testid="venture-order-owed">{formatPaise(p.outstanding_credit_paise,locale)}</strong></p>:
          <p data-testid="venture-order-owed-unestablished">{ow.notOwed}</p>}
      </>:<p role="status" data-testid="venture-order-ledger-held">{context.detail.ledger_basis==="legacy_payment_fields_held"?ow.legacy:ow.unbalanced}</p>}
      <p className="font-semibold" data-testid="venture-order-next-action">{ow[next]}</p>
      {context.lines.length>0?<div className="space-y-2"><h6 className="font-semibold">{ow.materials}</h6><p className="text-sm text-inkMuted">{ow.materialNote}</p>
        {context.lines.map(line=><button type="button" key={line.index} data-testid={"venture-order-material-line-"+line.index} disabled={busy} className={css+" text-start"} onClick={()=>navigate("stock",choice,line)}>{ow.materialOpen}: {line.item} · {line.quantity} {line.unit}</button>)}</div>:
        <p className="text-sm text-inkMuted">{ow.noLines}</p>}
    </div>
  }
  function label(o:Choice){return o.customer_label+" · "+(o.scheduled_for??w.unspecified)}
  function navigate(task:WorkspaceTask,linked?:Choice,line?:LinkedMaterialLine){
    if(!live()||request.current||token!==COOKIE_SESSION_SENTINEL||!csrfValue())return;
    if(linked&&(!workspace?.linked_orders.includes(linked)||witness.current!==csrfValue()))return;
    if(line&&(task!=="stock"||!linked||orderDetail?.choice!==linked||!orderDetail.context?.lines.includes(line)))return;
    onOpenOperating(task,linked?{orderId:linked.order_id,label:label(linked),...(line?{materialLine:line}:{})}:undefined);
  }
  function startEdit(){
    if(!allowLink||!live()||request.current)return;
    const csrf=csrfValue();if(!csrf)return;witness.current=csrf;lease.current={};resetChoice();setEditField("work_place");setEditValue(venture.work_place??"");setEditReview(false);setEditConfirmed(false);setEditHeld(false);
  }
  const editableMax=editField==="channel"?80:120;
  const canEdit=!!editField&&safeDetail(editValue,editableMax)&&(editValue.trim()||null)!==(venture[editField]??null);
  async function saveEdit(){
    if(!allowLink||!editReview||!editConfirmed||!canEdit||!editField||lease.current!==renderLease)return;
    const c=begin();if(!c)return;lease.current={};setEditConfirmed(false);setEditReview(false);
    const field=editField,value=editValue.trim()||null;
    try{
      await ownerChecked(c);const updated=await apiClient.updateVentureCase(venture.venture_id,{expected_case_revision:venture.case_revision,[field]:value},token,c.signal);
      await ownerChecked(c);if(!valid(c))return;
      if(updated.venture_id!==venture.venture_id||updated.id!==venture.id||updated.case_revision!==venture.case_revision+1||updated.status!==venture.status||updated[field]!==value||updated.label!==venture.label||updated.entry_mode!==venture.entry_mode||updated.business_category!==venture.business_category||updated.authored_text!==venture.authored_text||(["work_place","sell_place","channel"] as const).some(k=>k!==field&&(updated[k]??null)!==(venture[k]??null)))throw Error("Held");
      onUpdated(updated);
    }catch{if(valid(c)){setEditHeld(true);setWorkspace(null);clearOrderDetail();setOpen(false);}}
    finally{if(valid(c)){request.current=null;setBusy(false);}}
  }
  if(addOrder&&allowLink)return <VentureAddOrder locale={locale} token={token} ownerId={ownerId} venture={venture} currentVisit={currentVisit}
    onClose={()=>{setAddOrder(false);void load()}} onVerified={(ws,chosen,detail)=>{if(!live()||!admitted(ws,venture)||!ws.linked_orders.includes(chosen)||!csrfValue())return;witness.current=csrfValue();setAddOrder(false);setOpen(true);setWorkspace(ws);setOrderDetail({choice:chosen,context:detail});setMessage("added");}}/>;
  return <section className="rounded-xl border border-primary/40 bg-surfaceRaised p-3 space-y-2" data-testid="venture-operating-continuation">
    <h5 className="font-extrabold">{w.title}</h5><p>{w.boundary}</p>
    <div className="space-y-2 rounded-xl border border-borderSubtle bg-canvas p-3" data-testid="venture-current-next-check"><p className="font-bold">{w.next}</p>
      {allowLink&&orderDetail?.context&&workspace?.linked_orders.includes(orderDetail.choice)?<>
        <p className="font-semibold" data-testid="venture-next-recorded-order">{sw[recordedOrderNext(orderDetail.context)]}</p>
        <p className="text-sm text-inkMuted">{sw.scope}</p>
        {orderDetail.context.lines.map(line=><button type="button" key={line.index} disabled={busy} className={css+" text-start"} data-testid={"venture-next-material-line-"+line.index} onClick={()=>navigate("stock",orderDetail.choice,line)}>{sw.material}: {line.item} · {line.quantity} {line.unit}</button>)}
        <button type="button" disabled={busy} className={css+" bg-primary text-primaryInk"} data-testid="venture-next-open-selected-order" onClick={()=>navigate("orders",orderDetail.choice)}>{sw.order}</button>
      </>:allowLink&&orderDetail? <p role="status">{sw.held}</p>:
        allowLink&&workspace?.linked_orders.length?<p>{sw.choose}</p>:
        allowLink&&!workspace?<p>{message==="held"?sw.held:sw.unread}</p>:
        <><p>{w[workspaceNext(venture)]}</p><p className="text-sm text-inkMuted">{w.nextNote}</p></>}
    </div>
    {!allowLink&&<p role="note" className="text-sm text-inkMuted" data-testid="venture-workspace-profile-boundary">{w.heldProfile}</p>}
    {allowLink&&<button type="button" className={css+" bg-primary text-primaryInk"} data-testid="venture-add-order-open" disabled={busy} onClick={()=>{if(live()&&!request.current&&csrfValue()){clearPrivate();setAddOrder(true)}}}>{({en:"Add an order for this business",te:"ఈ వ్యాపారానికి ఆర్డర్ రాయండి",hi:"इस कारोबार के लिए ऑर्डर लिखें"})[locale]}</button>}
    <button type="button" className={css+" bg-primary text-primaryInk"} data-testid="venture-operating-open" disabled={busy} onClick={()=>navigate("orders")}>{w.open}</button>
    <div className="grid gap-2 sm:grid-cols-2" data-testid="venture-workspace-tasks">
      {(["stock","cash","profit","schemes"] as const).map(task=><button type="button" key={task} className={css+" text-start"} data-testid={"venture-workspace-task-"+task} disabled={busy} onClick={()=>navigate(task)}>{w[task]}</button>)}
      <p className="text-sm text-inkMuted sm:col-span-2">{w.accountWide}</p>
    </div>
    {allowLink&&(!editField?<button type="button" className={css} disabled={busy} data-testid="venture-workspace-edit" onClick={startEdit}>{w.edit}</button>:
      <section className="space-y-2 border rounded-xl p-3" data-testid="venture-workspace-edit-panel">
        {editHeld?<p role="status">{w.editHeld}</p>:<><label className="block">{w.editField}<select className={css} disabled={busy||editReview} data-testid="venture-workspace-edit-field" value={editField} onChange={e=>{const key=e.target.value as EditableField;lease.current={};setEditField(key);setEditValue(venture[key]??"");setEditReview(false);setEditConfirmed(false)}}><option value="work_place">{w.workField}</option><option value="sell_place">{w.sellField}</option><option value="channel">{w.channelField}</option></select></label>
        <label className="block">{w.editValue}<input className={css} data-testid="venture-workspace-edit-value" disabled={busy||editReview} maxLength={editableMax} value={editValue} onChange={e=>{lease.current={};setEditValue(e.target.value);setEditConfirmed(false)}}/></label>
        {editReview?<><p>{editValue.trim()||w.unknownDetail}</p><label className="flex min-h-[48px] gap-2 items-center"><input type="checkbox" data-testid="venture-workspace-edit-confirm" disabled={busy} checked={editConfirmed} onChange={e=>{lease.current={};setEditConfirmed(e.target.checked)}}/>{w.editConfirm}</label><button type="button" data-testid="venture-workspace-edit-submit" className={css+" bg-primary text-primaryInk"} disabled={!editConfirmed||busy} onClick={()=>void saveEdit()}>{w.editSubmit}</button></>:
        <button type="button" className={css} disabled={!canEdit||busy} data-testid="venture-workspace-edit-review" onClick={()=>{lease.current={};setEditReview(true);setEditConfirmed(false)}}>{w.editReview}</button>}</>}
        <button type="button" className={css} disabled={busy} onClick={()=>{lease.current={};resetEdit()}}>{w.editCancel}</button>
      </section>)}
    {allowLink&&(!open?<button type="button" className={css} data-testid="venture-order-links-open" onClick={()=>void load()}>{w.link}</button>:
    <div className="space-y-3" data-testid="venture-order-link-panel">
      <p>{w.note}</p>{busy&&<p role="status">{w.busy}</p>}
      {message&&<p role="status" data-testid="venture-order-link-status">{w[message]}</p>}
      <button type="button" className={css} disabled={busy} onClick={()=>void load()}>{w.refresh}</button>
      {workspace&&<><h6 className="font-semibold">{w.linked}</h6>
        {workspace.linked_orders.length?<ul className="space-y-2">{workspace.linked_orders.map(o=><li key={o.order_id} className="space-y-2 border rounded-xl p-3"><strong>{label(o)}</strong>
          <p>{ow.status}: {orderStatus(o)}</p>
          <button type="button" className={css+" bg-primarySoft text-primary"} data-testid={"venture-linked-order-check-"+o.order_id} disabled={busy} onClick={()=>void readLinkedOrder(o)}>{ow.check}</button>
          {orderDetail?.choice===o&&(orderDetail.context?orderContext(orderDetail.context,o):<p role="status" data-testid="venture-order-detail-held">{ow.held}</p>)}
          <button type="button" className={css} data-testid={"venture-linked-order-"+o.order_id} disabled={busy} onClick={()=>navigate("orders",o)}>{w.openOrder}</button></li>)}</ul>:<p>{w.noLinks}</p>}
        {workspace.limited&&<p>{w.limited}</p>}
        {workspace.available_orders.length===0?<p>{w.noOrders}</p>:review?
          <div className="space-y-2 border rounded-xl p-3" data-testid="venture-order-link-review">
            <p>{w.reviewLabel}: <strong>{label(review)}</strong></p>
            <label className="flex min-h-[48px] items-center gap-2"><input type="checkbox" data-testid="venture-order-link-confirm" checked={checked} disabled={busy} onChange={e=>{lease.current={};setChecked(e.target.checked)}}/>{w.confirm}</label>
            <button type="button" className={css+" bg-primary text-primaryInk"} disabled={!checked||busy} data-testid="venture-order-link-submit" onClick={()=>void submit()}>{w.submit}</button>
            <button type="button" className={css} disabled={busy} onClick={()=>{lease.current={};resetChoice()}}>{w.change}</button>
          </div>:<><label className="block">{w.select}<select className={css} data-testid="venture-order-link-select" disabled={busy} value={choice} onChange={e=>{lease.current={};setChoice(e.target.value);setChecked(false)}}><option value="">{w.select}</option>{workspace.available_orders.map(o=><option key={o.order_id} value={o.order_id}>{label(o)}</option>)}</select></label>
          <button type="button" className={css} data-testid="venture-order-link-review-button" disabled={busy||!choice} onClick={()=>{if(live()&&!request.current){lease.current={};setReview(workspace.available_orders.find(o=>o.order_id===choice)??null);setChecked(false)}}}>{w.review}</button></>}
      </>}
      <button type="button" className={css} onClick={clearPrivate}>{w.close}</button>
    </div>)}
  </section>
}
