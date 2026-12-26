# Founder Canvas estimate copy: inactive review draft

Active source pin: `c6bf094ac2a46686a73643a01aefa37f6a96e46a` (`frontend/src/features/founder_canvas/copy.ts`). Comparison pin: `9a95527b0de3d083ccd912f620e6fa491d79d3af`.

Status: **unreviewed copy candidates only**. Await native-speaker review of all nine languages in context. This document is not imported by the app; it enables no language, changes no fallback or arithmetic, and supplies no runtime, device, keyboard/IME, screen-reader, speech, or release-readiness evidence. The note is not a visible app label.

## What changed and why

- Replace six existing `canvas` copy bindings in each inactive draft (54 review bindings across nine languages, no extra runtime keys). All nine existing drafts omit the new count-once instruction. They already distinguish a blank unknown from ASCII `0` and say entries are not local or actual amounts. The new wording states explicitly that the estimate uses the founder’s entries, does not verify a local price, and does not record spending.
- All nine existing `canvas.total` labels used an unqualified total. Five (`as`, `bn`, `pa`, `ml`, `mr`) also describe partial subtotals as known amounts without explicitly saying incomplete; `gu`, `or`, `kn`, and `ta` already express incompleteness but still need an estimate rather than known-cost framing.
- Existing setup and trial labels already describe assumptions or estimates. The candidates may keep equivalent labels (the Tamil and Kannada labels here are unchanged) while tying the review to the new active source. `writtenQuote.total`, quotes and payment status are outside scope. The warning guides the founder, not an automatic duplicate detector.

## Proposed replacements

Each block is a draft for the six existing `canvas` bindings only. `0` is retained as it occurs in these inactive drafts, not a claim about native-digit input.

### Assamese (`as`)

```text
assumption: এই হিচাপটো কেৱল আপুনি লিখা আনুমানিক অংকবোৰ যোগ কৰি কৰা হয়। ইয়াত স্থানীয় দাম পৰীক্ষা কৰা নহয়, সঁচাকৈ খৰচ কৰা টকাও লিখি ৰখা নহয়। প্ৰতিটো খৰচ এবাৰেই লিখক: ওপৰৰ অংকত বা অতিৰিক্ত খৰচ হিচাপে, দুয়োঠাইতে নহয়। খৰচ নাজানিলে খালী ৰাখক। খৰচ নাথাকিলেহে 0 লিখক।
setupSum: আৰম্ভণিৰ আনুমানিক খৰচ
trialSum: চেষ্টাটোৰ আনুমানিক খৰচ
total: আৰম্ভণিৰ খৰচসহ প্ৰথম চেষ্টাৰ আনুমানিক মুঠ খৰচ
partialSetup: এতিয়ালৈকে আৰম্ভণিৰ খৰচৰ অনুমান (অসম্পূৰ্ণ)
partialTrial: এতিয়ালৈকে চেষ্টাটোৰ খৰচৰ অনুমান (অসম্পূৰ্ণ)
```

### Bengali (`bn`)

```text
assumption: এই হিসাব শুধু আপনার লেখা আনুমানিক অঙ্কগুলো যোগ করে। এটি এলাকার দাম যাচাই করে না, আসল খরচও নথিভুক্ত করে না। প্রতিটি খরচ একবারই লিখুন: উপরের অঙ্কে অথবা বাড়তি খরচ হিসেবে, দু’জায়গায় নয়। খরচ জানা না থাকলে ফাঁকা রাখুন। খরচ না থাকলেই শুধু 0 লিখুন।
setupSum: শুরুর আনুমানিক খরচ
trialSum: চেষ্টার আনুমানিক খরচ
total: শুরুর খরচসহ প্রথম চেষ্টার আনুমানিক মোট খরচ
partialSetup: এখন পর্যন্ত শুরুর আনুমানিক খরচ (অসম্পূর্ণ)
partialTrial: এখন পর্যন্ত চেষ্টার আনুমানিক খরচ (অসম্পূর্ণ)
```

### Gujarati (`gu`)

```text
assumption: આ હિસાબ તમે લખેલા અંદાજ પરથી જ થાય છે. એ સ્થાનિક ભાવ ચકાસતો નથી કે ખરેખર થયેલો ખર્ચ નોંધતો નથી. દરેક ખર્ચ એક જ વાર લખો: ઉપરની રકમમાં અથવા વધારાના ખર્ચ તરીકે, બંનેમાં નહીં. ખર્ચ ખબર ન હોય તો ખાલી રાખો. ખર્ચ ન હોય તો જ 0 લખો.
setupSum: શરૂઆતનો અંદાજિત ખર્ચ
trialSum: અજમાયશનો અંદાજિત ખર્ચ
total: શરૂઆતના ખર્ચ સહિત પહેલી અજમાયશનો કુલ અંદાજ
partialSetup: શરૂઆતના ખર્ચનો અત્યાર સુધીનો અંદાજ (અધૂરો)
partialTrial: અજમાયશના ખર્ચનો અત્યાર સુધીનો અંદાજ (અધૂરો)
```

### Odia (`or`)

```text
assumption: ଏହି ହିସାବ କେବଳ ଆପଣ ଲେଖିଥିବା ଆନୁମାନିକ ରାଶିକୁ ଯୋଡ଼େ। ଏହା ସ୍ଥାନୀୟ ଦର ଯାଞ୍ଚ କରେନି କି ପ୍ରକୃତ ଖର୍ଚ୍ଚ ଲେଖି ରଖେନି। ପ୍ରତି ଖର୍ଚ୍ଚ ଥରେ ମାତ୍ର ଲେଖନ୍ତୁ: ଉପର ରାଶିରେ କିମ୍ବା ଅତିରିକ୍ତ ଖର୍ଚ୍ଚ ଭାବେ, ଦୁଇଠି ନୁହେଁ। ଜଣା ନଥିଲେ ଖାଲି ରଖନ୍ତୁ। ଖର୍ଚ୍ଚ ନଥିଲେ ହିଁ 0 ଲେଖନ୍ତୁ।
setupSum: ଆରମ୍ଭ ଖର୍ଚ୍ଚର ଅନୁମାନ
trialSum: ଚେଷ୍ଟା ଖର୍ଚ୍ଚର ଅନୁମାନ
total: ଆରମ୍ଭ ଖର୍ଚ୍ଚ ସହ ପ୍ରଥମ ଚେଷ୍ଟାର ଆନୁମାନିକ ମୋଟ ଖର୍ଚ୍ଚ
partialSetup: ଏଯାଏଁ ଆରମ୍ଭ ଖର୍ଚ୍ଚର ଅନୁମାନ (ଅଧୁରା)
partialTrial: ଏଯାଏଁ ଚେଷ୍ଟା ଖର୍ଚ୍ଚର ଅନୁମାନ (ଅଧୁରା)
```

### Gurmukhi Punjabi (`pa`)

```text
assumption: ਇਹ ਹਿਸਾਬ ਸਿਰਫ਼ ਤੁਹਾਡੇ ਲਿਖੇ ਅੰਦਾਜ਼ੇ ਜੋੜਦਾ ਹੈ। ਇਹ ਸਥਾਨਕ ਭਾਅ ਨਹੀਂ ਪਰਖਦਾ ਤੇ ਨਾ ਹੀ ਅਸਲ ਖ਼ਰਚ ਦਰਜ ਕਰਦਾ ਹੈ। ਹਰ ਖ਼ਰਚ ਸਿਰਫ਼ ਇੱਕ ਵਾਰ ਲਿਖੋ: ਉੱਪਰ ਦਿੱਤੀ ਰਕਮ ਵਿੱਚ ਜਾਂ ਵਾਧੂ ਖ਼ਰਚ ਵਜੋਂ, ਦੋਵਾਂ ਵਿੱਚ ਨਹੀਂ। ਪਤਾ ਨਹੀਂ ਤਾਂ ਖ਼ਾਲੀ ਛੱਡੋ। ਖ਼ਰਚ ਨਾ ਹੋਵੇ ਤਾਂ ਹੀ 0 ਲਿਖੋ।
setupSum: ਸ਼ੁਰੂ ਦੇ ਖ਼ਰਚੇ ਦਾ ਅੰਦਾਜ਼ਾ
trialSum: ਅਜ਼ਮਾਇਸ਼ ਦੇ ਖ਼ਰਚੇ ਦਾ ਅੰਦਾਜ਼ਾ
total: ਸ਼ੁਰੂ ਦੇ ਖ਼ਰਚੇ ਸਮੇਤ ਪਹਿਲੀ ਅਜ਼ਮਾਇਸ਼ ਦੇ ਕੁੱਲ ਖ਼ਰਚੇ ਦਾ ਅੰਦਾਜ਼ਾ
partialSetup: ਸ਼ੁਰੂ ਦੇ ਖ਼ਰਚੇ ਦਾ ਹੁਣ ਤੱਕ ਦਾ ਅੰਦਾਜ਼ਾ (ਅਧੂਰਾ)
partialTrial: ਅਜ਼ਮਾਇਸ਼ ਦੇ ਖ਼ਰਚੇ ਦਾ ਹੁਣ ਤੱਕ ਦਾ ਅੰਦਾਜ਼ਾ (ਅਧੂਰਾ)
```

### Kannada (`kn`)

```text
assumption: ಈ ಲೆಕ್ಕ ನೀವು ಬರೆದ ಅಂದಾಜು ಮೊತ್ತಗಳನ್ನಷ್ಟೇ ಕೂಡಿಸುತ್ತದೆ. ಇದು ಸ್ಥಳೀಯ ಬೆಲೆಗಳನ್ನು ಪರಿಶೀಲಿಸುವುದಿಲ್ಲ, ನಿಜವಾಗಿ ಮಾಡಿದ ಖರ್ಚನ್ನೂ ದಾಖಲಿಸುವುದಿಲ್ಲ. ಪ್ರತಿ ಖರ್ಚನ್ನು ಒಂದೇ ಸಲ ಬರೆಯಿರಿ: ಮೇಲಿನ ಮೊತ್ತದಲ್ಲಿ ಅಥವಾ ಹೆಚ್ಚುವರಿ ಖರ್ಚಾಗಿ, ಎರಡರಲ್ಲೂ ಬೇಡ. ಗೊತ್ತಿಲ್ಲದಿದ್ದರೆ ಖಾಲಿ ಬಿಡಿ. ಖರ್ಚಿಲ್ಲದಿದ್ದರೆ ಮಾತ್ರ 0 ಬರೆಯಿರಿ.
setupSum: ಶುರುವಿನ ಖರ್ಚಿನ ಅಂದಾಜು
trialSum: ಪ್ರಯತ್ನದ ಖರ್ಚಿನ ಅಂದಾಜು
total: ಶುರುವಿನ ಖರ್ಚು ಸೇರಿ ಮೊದಲ ಪ್ರಯತ್ನದ ಒಟ್ಟು ಖರ್ಚಿನ ಅಂದಾಜು
partialSetup: ಶುರುವಿನ ಖರ್ಚಿನ ಈವರೆಗಿನ ಅಂದಾಜು (ಅಪೂರ್ಣ)
partialTrial: ಪ್ರಯತ್ನದ ಖರ್ಚಿನ ಈವರೆಗಿನ ಅಂದಾಜು (ಅಪೂರ್ಣ)
```

### Malayalam (`ml`)

```text
assumption: നിങ്ങൾ എഴുതിയ ഏകദേശ തുകകൾ മാത്രമാണ് ഈ കണക്ക് കൂട്ടുന്നത്. ഇത് നാട്ടിലെ വില പരിശോധിക്കുകയോ യഥാർഥ ചെലവ് രേഖപ്പെടുത്തുകയോ ചെയ്യുന്നില്ല. ഓരോ ചെലവും ഒരിക്കൽ മാത്രം എഴുതൂ: മുകളിലെ തുകയിലോ അധിക ചെലവായോ, രണ്ടിലും വേണ്ട. ചെലവ് അറിയില്ലെങ്കിൽ ഒഴിച്ചിടൂ. ചെലവൊന്നുമില്ലെങ്കിൽ മാത്രം 0 എഴുതൂ.
setupSum: തുടക്കച്ചെലവിന്റെ ഏകദേശ കണക്ക്
trialSum: പരീക്ഷണച്ചെലവിന്റെ ഏകദേശ കണക്ക്
total: തുടക്കച്ചെലവും ചേർത്ത് ആദ്യ പരീക്ഷണച്ചെലവിന്റെ ഏകദേശ മൊത്തം
partialSetup: ഇതുവരെയുള്ള തുടക്കച്ചെലവിന്റെ ഏകദേശ കണക്ക് (പൂർണമല്ല)
partialTrial: ഇതുവരെയുള്ള പരീക്ഷണച്ചെലവിന്റെ ഏകദേശ കണക്ക് (പൂർണമല്ല)
```

### Marathi (`mr`)

```text
assumption: हा हिशेब फक्त तुम्ही लिहिलेल्या अंदाजांवर आहे. यात स्थानिक भाव तपासले जात नाहीत आणि प्रत्यक्ष खर्चाची नोंदही होत नाही. प्रत्येक खर्च एकदाच लिहा: वरच्या रकमेत किंवा जादा खर्च म्हणून, दोन्हीकडे नाही. खर्च माहीत नसेल तर रिकामं सोडा. खर्च नसेल तरच 0 लिहा.
setupSum: सुरुवातीच्या खर्चाचा अंदाज
trialSum: प्रयोगाच्या खर्चाचा अंदाज
total: सुरुवातीच्या खर्चासह पहिल्या प्रयोगाच्या एकूण खर्चाचा अंदाज
partialSetup: सुरुवातीच्या खर्चाचा आतापर्यंतचा अंदाज (अपूर्ण)
partialTrial: प्रयोगाच्या खर्चाचा आतापर्यंतचा अंदाज (अपूर्ण)
```

### Tamil (`ta`)

```text
assumption: நீங்கள் எழுதிய தோராயத் தொகைகளை மட்டுமே இந்தக் கணக்கு கூட்டும். இது உள்ளூர் விலையைச் சரிபார்க்காது; உண்மையில் செய்த செலவையும் பதிவு செய்யாது. ஒவ்வொரு செலவையும் ஒருமுறை மட்டும் எழுதுங்கள்: மேலே உள்ள தொகையில் அல்லது கூடுதல் செலவாக, இரண்டிலும் வேண்டாம். தெரியாவிட்டால் காலியாக விடுங்கள். செலவு இல்லை என்றால் மட்டும் 0 எழுதுங்கள்.
setupSum: தொடக்கச் செலவு மதிப்பீடு
trialSum: முயற்சிச் செலவு மதிப்பீடு
total: தொடக்கச் செலவையும் சேர்த்த முதல் முயற்சியின் மொத்தச் செலவு மதிப்பீடு
partialSetup: இதுவரையிலான தொடக்கச் செலவு மதிப்பீடு (முழுமையில்லை)
partialTrial: இதுவரையிலான முயற்சிச் செலவு மதிப்பீடு (முழுமையில்லை)
```

## Acceptance checks before promoting copy evidence

1. A review-only overlay/test pair should pin exactly `c6bf094ac2a46686a73643a01aefa37f6a96e46a`; mechanically check that these are the six changed shared `canvas` bindings, no keys were added, and the old 196-key inventory and later review overlays remain immutable. Each of the nine locales has the same six keys, no substitutions/fallback across locales, no new placeholders, and no changes to `writtenQuote.total` or the active locale gate.
2. Retain semantic fixtures for each locale: founder-entered estimate, no verification of local prices, no recording of actual spend, one place only (main or extra, not both), unknown stays blank, 0 only means no cost, and both partial labels are explicitly incomplete estimates. Validate exact local script and ASCII `0`; reject missing or replaced wording, replacement characters, and English fallback. A native read-through must separately confirm the same meanings; string assertions are not language validation.
3. Keep arithmetic checks on the existing active UI. With an entered ₹2.00 setup extra and two ₹10.05 units, the subtotal can be shown but an unentered charge keeps the full estimate unknown; setting both missing charges explicitly to 0 allows exactly 2210 paise. Optional written quotes remain separate from estimates and paid status remains untouched.

Read-only baseline receipt at the active source pin: 125 Node tests passed across 21 existing locale-review test files. They validate existing draft evidence, not these proposed translations. All 54 proposed strings were checked in memory only for presence, prohibited placeholder/replacement characters, and retention of ASCII 0 in each assumption.

