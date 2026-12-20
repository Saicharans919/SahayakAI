/* Tamil copy draft only for the pinned Wave 9 evidence handoff and view.
 * Host announcements and view labels are separate. No runtime activation,
 * verification or native language review is implied by this copy. */
(function install(root, make) {
  const draft = make();
  if (typeof module === "object" && module.exports) module.exports = draft;
  else root.OpenBusinessTamilEvidenceDraft = draft;
})(globalThis, function draftEvidence() {
  "use strict";

  const hostCopy = Object.freeze({
    evidenceOpen: "எதைச் சரிபார்க்க வேண்டும் என்று பாருங்கள்",
    evidenceHint: "ஒரு விஷயத்தைத் தேர்ந்தெடுங்கள். எந்த ஆதாரத்தைப் பார்க்கலாம் என்று இந்தப் பயிற்சி காட்டும். அது உண்மையா என்று இங்கே உறுதி செய்யப்படாது.",
    evidenceCleared: "சரிபார்ப்புப் பட்டியல் நீக்கப்பட்டது. எதுவும் உறுதி செய்யப்படவில்லை.",
    evidenceUnavailable: "சரிபார்ப்புப் பட்டியல் திறக்கவில்லை. மேலே உள்ள பதிலை இன்னும் பார்க்கலாம்.",
  });

  const viewCopy = Object.freeze({
    title: "சரிபார்க்க வேண்டிய ஒரு விஷயம்",
    boundary: "இது ஒரு பயிற்சி மட்டுமே. உண்மையான விலை, விதி, அலுவலகம் அல்லது தகுதி எதுவும் இங்கே உறுதி செய்யப்படவில்லை.",
    chooseTopic: "முதலில் ஒரு விஷயத்தைத் தேர்ந்தெடுங்கள்",
    topicField: "சரிபார்க்க வேண்டிய விஷயம்",
    roleField: "இடம் எதற்கானது?",
    missingTitle: "பகுதி இன்னும் தெரியவில்லை",
    chooseOne: "ஒன்றைத் தேர்ந்தெடுங்கள்",
    rate_evidence: "குறிப்பிட்ட பகுதிக்கான விலை",
    policy_evidence: "தற்போது நடைமுறையில் உள்ள விதி",
    location_evidence: "எந்தப் பகுதிக்குச் சேவை கிடைக்கும்?",
    funding_evidence: "நிதித் திட்டத்தின் வெளியிடப்பட்ட நிபந்தனைகள்",
    topicAction: "எதைப் பார்க்க வேண்டும் எனக் காட்டுங்கள்",
    roleTitle: "இந்தச் சரிபார்ப்பு எந்தப் பகுதியைப் பற்றியது?",
    roleHelp: "விற்கும் இடம், வேலை செய்யும் இடம், பொருட்கள் வந்து சேரும் இடம் மூன்றும் ஒன்றுதான் என்று நினைக்க வேண்டாம்.",
    selling: "விற்கும் அல்லது வாடிக்கையாளரிடம் கொடுக்கும் பகுதி",
    operating: "வேலை செய்யும் பகுதி",
    delivery: "பொருட்கள் வந்து சேர வேண்டிய பகுதி",
    roleAction: "இந்தப் பகுதியின் அடிப்படையில் பாருங்கள்",
    missing_selling: "எங்கே விற்பீர்கள் அல்லது வாடிக்கையாளரிடம் கொடுப்பீர்கள்? அந்த ஊர் அல்லது சந்தைப் பகுதியை மட்டும் தெரிந்துகொள்ளுங்கள்.",
    missing_operating: "எந்த ஊரில் அல்லது சந்தைப் பகுதியில் வேலை செய்வீர்கள்? வேலை நடக்கும் பகுதியை மட்டும் தெரிந்துகொள்ளுங்கள்.",
    missing_delivery: "பொருட்கள் எந்த ஊருக்கு அல்லது சந்தைப் பகுதிக்கு வந்து சேர வேண்டும்? அதுதான் விற்கும் பகுதி என்று நினைக்க வேண்டாம்.",
    leave: "தெரியாவிட்டால் இப்போதைக்கு அப்படியே விடுங்கள்",
    roleUnknown: "பகுதி இன்னும் தெரியவில்லை. எதுவும் உறுதி செய்யப்படவில்லை.",
    change: "வேறொரு விஷயத்தைத் தேர்ந்தெடுங்கள்",
    clear: "சரிபார்ப்புப் பட்டியலை நீக்குங்கள்",
    cleared: "சரிபார்ப்புப் பட்டியல் நீக்கப்பட்டது. எதுவும் உறுதி செய்யப்படவில்லை.",
    unchecked: "உறுதி செய்யப்படவில்லை",
    sourceLabel: "பார்க்க வேண்டிய ஆதார வகை",
    validityLabel: "கவனிக்க வேண்டிய விவரங்கள்",
    designated: "இந்தச் சரிபார்ப்புக்குத் தேர்ந்தெடுத்த இட வகை",
    generic: "எந்தப் பகுதியும் தேர்ந்தெடுக்கப்படவில்லை. இது பொதுவான சரிபார்ப்பு வழிகாட்டல்.",
    dated_local_quote: "ஒவ்வொரு பொருளுக்கும் அல்லது வேலைக்கும் தனித்தனி விலையைக் காட்டும், தேதி உள்ள உள்ளூர் விலை விவரம்",
    current_competent_authority_publication: "பொறுப்புள்ள அதிகார அமைப்பின் தற்போதைய வெளியீடு",
    official_service_area_reference: "சேவை கிடைக்கும் பகுதிகளைச் சொல்லும் அதிகாரப்பூர்வ ஆவணம்",
    current_provider_terms_disclosure: "திட்டத்துக்காக இப்போது வெளியிடப்பட்டுள்ள நிபந்தனைகள்",
    match_exact_item_spec_unit_and_quantity: "உங்களுக்குத் தேவையான பொருள் அல்லது வேலை, அதன் சரியான வகை, அலகு, அளவு ஆகியவை விலை விவரத்தில் பொருந்துகிறதா என்று பாருங்கள்.",
    match_activity_and_governing_area: "நீங்கள் செய்யும் வேலையும் அது நடக்கும் பகுதியும் அந்த வெளியீட்டில் குறிப்பிடப்பட்டுள்ளதா என்று பாருங்கள். இந்தப் பயிற்சியை வைத்து விதி உங்களுக்குப் பொருந்தும் என்று முடிவு செய்யாதீர்கள்.",
    match_activity_and_responsible_service_area: "அதிகாரப்பூர்வ ஆவணத்தில் அதே வேலையும் அதற்குப் பொறுப்பான சேவைப் பகுதியும் குறிப்பிடப்பட்டுள்ளதா என்று பாருங்கள்.",
    identify_published_scheme_scope_without_selecting_a_provider: "திட்டத்தின் வெளியிடப்பட்ட நிபந்தனைகளில் எந்த வகை வேலை சேர்க்கப்பட்டுள்ளது என்று பாருங்கள். இது எந்த நிறுவனத்தையும் தேர்வு செய்வதோ விண்ணப்பிப்பதோ அல்ல.",
    rateDetails: "விலை விவரம் கொடுத்த தேதி, அது எந்தத் தேதி வரை செல்லும், அலகு, அளவு, பொருட்கள் வந்து சேரும் இடம், வரி, போக்குவரத்துச் செலவு ஆகியவற்றைப் பாருங்கள். கட்டணம் குறிப்பிடப்படவில்லை என்றால் அது பூஜ்ஜியம் என்று நினைக்க வேண்டாம்.",
    policyDetails: "விதி நடைமுறைக்கு வரும் தேதி, பொறுப்புள்ள அதிகார அமைப்பு, வேலை, பகுதி ஆகியவற்றைப் பாருங்கள். தகுதியோ அனுமதியோ இங்கே முடிவு செய்யப்படுவதில்லை.",
    locationDetails: "ஆவணத்தின் தேதி, சேவையின் வகை, சேவை கிடைக்கும் பகுதி ஆகியவற்றைப் பாருங்கள். அஞ்சல் குறியீட்டை மட்டும் வைத்து யார் பொறுப்பு என்று முடிவு செய்யாதீர்கள்.",
    fundingDetails: "நடைமுறைக்கு வரும் தேதி, குறிப்பிடப்பட்ட நிபந்தனைகள், திட்டம் எதற்குப் பொருந்தும், வெளியிடப்பட்ட கட்டணங்கள் ஆகியவற்றைப் பாருங்கள். ஒப்புதலோ தகுதியோ இங்கே மதிப்பிடப்படுவதில்லை.",
  });

  const unavailable = Object.freeze({ status: "unavailable", text: null });
  function lookup(surface, key) {
    const copy = surface === "host" ? hostCopy : surface === "view" ? viewCopy : null;
    return copy !== null && typeof key === "string" && Object.hasOwn(copy, key)
      ? Object.freeze({ status: "draft_text", text: copy[key] }) : unavailable;
  }

  return Object.freeze({
    locale: "ta", surface: "open-business-evidence", scope: "wave9_evidence_copy_only",
    baselineRevision: "34aa9ede99c0995cf18471111c4ddb78ca053a25",
    sourceRevision: "9f67ceaec6ffe31c3366af4a26f682a8fc1a1202",
    status: "unreviewed_copy_draft", hostCopy, viewCopy, lookup,
  });
});
