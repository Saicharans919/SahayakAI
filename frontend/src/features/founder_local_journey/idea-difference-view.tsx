import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { CanvasLocale } from "../founder_canvas/model";
import { ideaFrictions, initialIdeaDifference, observationOptions, observationScopeOptions, proposalOptions,
  reviewIdeaDifference, sameIdeaDifferenceScope, type IdeaDifferenceContext, type IdeaDifferenceDraft,
  type IdeaDifferenceResult, type IdeaFriction } from "./idea-difference";

type Copy = Readonly<{
  open: string; close: string; title: string; boundary: string;
  missing: Record<"review" | "sellingArea" | "channel" | "day", string>;
  offer: string; area: string; channel: string; day: string; direct: string; marketplace: string;
  friction: string; observed: string; scope: string; review: string; result: string;
  frictions: Record<IdeaFriction, string>; claim: Record<IdeaFriction, string>;
  observation: Record<typeof observationOptions[number], string>;
  observedScope: Record<typeof observationScopeOptions[number], string>;
  proposal: Record<typeof proposalOptions[number], string>;
  observe: Record<Extract<IdeaDifferenceResult, { kind: "observe" }>["reason"], string>;
  revise: Record<Extract<IdeaDifferenceResult, { kind: "revise" }>["reason"], string>;
  paper: Record<IdeaFriction, string>;
}>;

const copy: Record<CanvasLocale, Copy> = {
  en: {
    open: "Check what might make this idea different", close: "Close without keeping this check", title: "Compare one problem with your idea",
    boundary: "Use only what you personally noticed about what people do now. Your proposed improvement is an idea to test, not demand, a promise or a reason to spend. No names, searches or messages.",
    missing: { review: "Review this offer first.", sellingArea: "Review the selling area first; work, supply and delivery locations do not count here.",
      channel: "Review a specific selling route first. If you are unsure, leave this comparison open for later.",
      day: "Review a case date first. This check does not guess when an observation happened." },
    offer: "Your reviewed offer", area: "Selling area", channel: "Selling route", day: "Reviewed case date", direct: "Direct", marketplace: "Marketplace",
    friction: "Which one problem are you comparing?", observed: "Did you personally see that problem in what people do now?",
    scope: "Was it for the same selling area and route on the reviewed day above?",
    review: "Review the comparison", result: "Your no-spend next step",
    frictions: { wait: "Waiting", access: "Hard to get or use", rework: "Having to do a step again" },
    claim: { wait: "Does this offer aim to reduce that same wait?", access: "Does this offer aim to remove that same obstacle?",
      rework: "Does this offer aim to avoid repeating that same step?" },
    observation: { seen: "I saw it", notSeen: "I did not see it", unsure: "I'm not sure" },
    observedScope: { same: "Same area, route and day", different: "Different area, route or day", unsure: "I'm not sure they match" },
    proposal: { yes: "Yes, as a hypothesis", no: "No, it does not", unsure: "I'm not sure" },
    observe: {
      stale: "Review the current offer and its selling details again before comparing.",
      chooseFriction: "Pick just one obstacle to look for in what people already do.",
      notSeen: "Don't claim this fixes a problem you didn't see. Note one step in the current way that you can check without spending.",
      notKnown: "First note where a real wait, obstacle or repeated step happened in what people already do. If you don't know, leave the claim open.",
      differentScope: "That observation belongs to another context. Check the same area, route and day before using it to compare.",
      scopeUnknown: "Check whether the observation was for this area, route and day before making a comparison.",
    },
    revise: {
      notAddressed: "Change the idea to address that exact problem, or leave out the claim that it solves it.",
      proposalUnknown: "Write down which step this idea changes. If you can't name the change, don't use it as a reason to choose the idea.",
    },
    paper: {
      wait: "On paper, list the steps from asking to receiving for both options. If your offer removes no waiting step, or adds one, drop the shorter-wait claim.",
      access: "On paper, trace how someone would get or use each option with the same obstacle in mind. If the obstacle remains or a new one appears, drop the easier-access claim.",
      rework: "On paper, mark the step people had to repeat. Sketch that exact step for your offer. If it still needs doing again, drop the less-rework claim.",
    },
  },
  te: {
    open: "ఈ ఆలోచనలో ఏం తేడా ఉండొచ్చో చూసుకోండి", close: "ఈ లెక్క ఉంచకుండా మూసేయండి", title: "ఒక సమస్యను మీ ఆలోచనతో పోల్చండి",
    boundary: "ప్రజలు ఇప్పుడు చేసే పనిలో మీరు స్వయంగా గమనించినదే వాడండి. మీ మార్పు ఒక ఊహ మాత్రమే. ఇది డిమాండ్, హామీ లేదా ఖర్చు చేయడానికి కారణం కాదు. పేర్లు, వెతుకులాట, సందేశాలు వద్దు.",
    missing: { review: "ముందు ఈ ఆఫర్‌ను చూసుకోండి.", sellingArea: "ముందు అమ్మే ప్రాంతాన్ని చూసుకోండి. పని చేసే, సరుకు తెచ్చే లేదా అందించే ప్రాంతాన్ని ఇక్కడ వాడకండి.",
      channel: "ముందు ఎలా అమ్మాలనుకుంటున్నారో చూసుకోండి. తెలియకపోతే ఈ పోలిక తర్వాత చేయండి.", day: "ముందు ఈ ఆఫర్‌కు చూసుకున్న తేదీ రాయండి. మీరు ఎప్పుడు చూశారో ఊహించము." },
    offer: "మీరు చూసుకున్న ఆఫర్", area: "అమ్మే ప్రాంతం", channel: "అమ్మే విధానం", day: "ఆఫర్ చూసుకున్న తేదీ", direct: "నేరుగా", marketplace: "మార్కెట్‌ప్లేస్ ద్వారా",
    friction: "ఏ ఒక్క సమస్యను పోల్చాలనుకుంటున్నారు?", observed: "ప్రజలు ఇప్పుడు చేసే పనిలో ఈ సమస్యను మీరు స్వయంగా చూశారా?",
    scope: "పైన ఉన్న అదే అమ్మే ప్రాంతంలో, అదే విధానంలో, అదే రోజు చూశారా?",
    review: "పోలిక చూసుకోండి", result: "ఖర్చు లేని మీ తర్వాతి అడుగు",
    frictions: { wait: "వేచి ఉండటం", access: "దొరకడం లేదా వాడటం కష్టం", rework: "ఒక దశను మళ్లీ చేయాల్సి రావడం" },
    claim: { wait: "మీ ఆఫర్ అదే వేచి ఉండే సమస్యను తగ్గించాలనుకుంటున్నదా?", access: "మీ ఆఫర్ అదే అడ్డంకిని తొలగించాలనుకుంటున్నదా?",
      rework: "మీ ఆఫర్ అదే దశను మళ్లీ చేయాల్సిన అవసరం తగ్గించాలనుకుంటున్నదా?" },
    observation: { seen: "చూశాను", notSeen: "చూడలేదు", unsure: "ఖచ్చితంగా తెలియదు" },
    observedScope: { same: "అదే ప్రాంతం, విధానం, రోజు", different: "వేరే ప్రాంతం, విధానం లేదా రోజు", unsure: "అవేనా తెలియదు" },
    proposal: { yes: "అవును, ఇది ఒక ఊహ", no: "కాదు", unsure: "ఖచ్చితంగా తెలియదు" },
    observe: {
      stale: "పోల్చే ముందు ఇప్పటి ఆఫర్, అమ్మే వివరాలు మళ్లీ చూసుకోండి.",
      chooseFriction: "ప్రజలు ఇప్పుడు చేసే పనిలో చూడటానికి ఒక్క అడ్డంకి ఎంచుకోండి.",
      notSeen: "మీరు చూడని సమస్యను ఇది తీర్చుతుందని చెప్పకండి. ఇప్పుడు చేసే పనిలో ఖర్చు లేకుండా చూసుకోగల ఒక దశ రాసుకోండి.",
      notKnown: "ఇప్పుడు చేసే పనిలో ఎక్కడ వేచి ఉండాల్సి వచ్చిందో, ఏ అడ్డంకి ఉందో లేదా ఏది మళ్లీ చేయాల్సి వచ్చిందో ముందుగా రాయండి. తెలియకపోతే వదిలేయండి.",
      differentScope: "మీరు చూసింది వేరే సందర్భంలో జరిగింది. పోల్చే ముందు ఇదే ప్రాంతం, విధానం, రోజు చూసుకోండి.",
      scopeUnknown: "పోల్చే ముందు అది ఇదే ప్రాంతం, విధానం, రోజుకి సంబంధించినదో చూసుకోండి.",
    },
    revise: {
      notAddressed: "అదే సమస్యను తీర్చేలా ఆలోచన మార్చండి. లేదా సమస్య తీరుతుందనే మాట వదిలేయండి.",
      proposalUnknown: "మీ ఆలోచన ఏ దశను మారుస్తుందో రాయండి. చెప్పలేకపోతే దాన్ని ఈ ఆలోచన ఎంచుకోవడానికి కారణంగా వాడకండి.",
    },
    paper: {
      wait: "అడిగినప్పటి నుంచి అందేవరకు రెండు దారుల్లో దశలు కాగితంపై రాయండి. మీ ఆఫర్ ఏ వేచి ఉండే దశనూ తీసేయకపోతే, లేదా మరో దశ చేరితే, వేచి ఉండటం తగ్గుతుందనే మాట వదిలేయండి.",
      access: "అదే అడ్డంకిని గుర్తుంచుకుని రెండు దారుల్లో దొరకడానికి లేదా వాడటానికి ఏం చేయాలో కాగితంపై రాయండి. అడ్డంకి అలాగే ఉంటే లేదా కొత్తది వస్తే, సులభమనే మాట వదిలేయండి.",
      rework: "ప్రజలు మళ్లీ చేయాల్సి వచ్చిన దశకు కాగితంపై గుర్తు పెట్టండి. మీ ఆఫర్‌లో అదే దశను గీయండి. ఇంకా మళ్లీ చేయాల్సి వస్తే, మళ్లీ చేయాల్సిన పని తగ్గుతుందనే మాట వదిలేయండి.",
    },
  },
  hi: {
    open: "देखें, यह विचार कैसे अलग हो सकता है", close: "यह जाँच रखे बिना बंद करें", title: "एक दिक्कत की तुलना अपने विचार से करें",
    boundary: "लोग अभी जो करते हैं, उसमें आपने खुद जो देखा है, सिर्फ वही लें। आपका बदलाव जाँचने की एक सोच है, माँग, वादा या खर्च का कारण नहीं। कोई नाम, खोज या संदेश नहीं।",
    missing: { review: "पहले इस पेशकश को जाँचें।", sellingArea: "पहले बिक्री का इलाका जाँचें। काम, सामान लेने या सामान पहुँचाने की जगह यहाँ नहीं चलेगी।",
      channel: "पहले बिक्री का एक तरीका तय करके जाँचें। पता न हो तो तुलना बाद के लिए छोड़ें।", day: "पहले समीक्षा की तारीख लिखें। आपने कब देखा, इसका अनुमान नहीं लगाया जाएगा।" },
    offer: "आपकी जाँची हुई पेशकश", area: "बिक्री का इलाका", channel: "बिक्री का तरीका", day: "समीक्षा की तारीख", direct: "सीधे", marketplace: "मार्केटप्लेस से",
    friction: "किस एक दिक्कत की तुलना करनी है?", observed: "लोग अभी जो करते हैं, उसमें क्या आपने यह दिक्कत खुद देखी?",
    scope: "क्या आपने ऊपर लिखे उसी बिक्री इलाके, तरीके और दिन में यह देखा?",
    review: "तुलना जाँचें", result: "बिना खर्च आपका अगला कदम",
    frictions: { wait: "इंतज़ार", access: "पाना या इस्तेमाल करना मुश्किल", rework: "एक कदम फिर से करना" },
    claim: { wait: "क्या आपकी पेशकश उसी इंतज़ार को कम करने के लिए है?", access: "क्या आपकी पेशकश उसी रुकावट को हटाने के लिए है?",
      rework: "क्या आपकी पेशकश उसी कदम को फिर से करने से बचाने के लिए है?" },
    observation: { seen: "मैंने देखा", notSeen: "मैंने नहीं देखा", unsure: "पक्का नहीं" },
    observedScope: { same: "वही इलाका, तरीका और दिन", different: "अलग इलाका, तरीका या दिन", unsure: "पक्का नहीं कि वही हैं" },
    proposal: { yes: "हाँ, यह एक अंदाज़ा है", no: "नहीं", unsure: "पक्का नहीं" },
    observe: {
      stale: "तुलना से पहले अभी की पेशकश और बिक्री की बातें दोबारा देखें।",
      chooseFriction: "लोगों के मौजूदा तरीके में देखने के लिए एक ही रुकावट चुनें।",
      notSeen: "जो दिक्कत नहीं देखी, उसे दूर करने का दावा न करें। मौजूदा तरीके में एक ऐसा कदम लिखें जिसे बिना खर्च जाँच सकें।",
      notKnown: "पहले लिखें कि मौजूदा तरीके में कहाँ इंतज़ार, रुकावट या दोबारा काम दिखा। पता न हो तो दावा छोड़ दें।",
      differentScope: "जो देखा, वह दूसरे संदर्भ का है। तुलना करने से पहले उसी इलाके, तरीके और दिन को जाँचें।",
      scopeUnknown: "तुलना से पहले देखें कि यह उसी इलाके, तरीके और दिन पर देखा था या नहीं।",
    },
    revise: {
      notAddressed: "इसी समस्या को हल करने के लिए विचार बदलें, या यह दावा हटा दें।",
      proposalUnknown: "लिखें कि विचार किस कदम को बदलता है। बदलाव पता न हो तो इसे विचार चुनने की वजह न बनाएँ।",
    },
    paper: {
      wait: "कागज़ पर दोनों तरीकों में पूछने से पाने तक के कदम लिखें। आपका तरीका इंतज़ार का कोई कदम नहीं हटाता या नया जोड़ता है, तो कम इंतज़ार का दावा छोड़ें।",
      access: "उसी रुकावट को ध्यान में रखकर कागज़ पर लिखें कि दोनों तरीकों में चीज़ कैसे मिलेगी या इस्तेमाल होगी। रुकावट रहे या नई आए, तो आसानी का दावा छोड़ें।",
      rework: "जिस कदम को फिर से करना पड़ा, उस पर निशान लगाएँ। अपनी पेशकश का वही कदम कागज़ पर बनाएँ। वह फिर से करना पड़े तो कम दोबारा काम का दावा छोड़ें।",
    },
  },
};

export function ideaDifferenceNext(locale: CanvasLocale, outcome: IdeaDifferenceResult): string {
  const c = copy[locale];
  return outcome.kind === "paperCheck" ? c.paper[outcome.friction]
    : outcome.kind === "revise" ? c.revise[outcome.reason] : c.observe[outcome.reason];
}

type Frame = Readonly<{ open: boolean; draft: IdeaDifferenceDraft | null; result: IdeaDifferenceResult | null }>;
const closed: Frame = Object.freeze({ open: false, draft: null, result: null });
const id = (suffix: string) => "local-founder-idea-difference-" + suffix;
const btn = "min-h-[48px] max-w-full rounded-xl border border-borderStrong bg-surfaceRaised px-3 py-2 text-left font-semibold break-words";

export function IdeaDifferenceReview({ context, locale, isCurrent, renderBasis }: {
  context: IdeaDifferenceContext; locale: CanvasLocale; isCurrent: () => boolean;
  renderBasis: (result: IdeaDifferenceResult | null) => ReactNode;
}) {
  const c = copy[locale], scope = "scope" in context ? context.scope : null;
  const [stored, setStored] = useState<Frame>(closed);
  const frame = stored.draft && (!scope || !sameIdeaDifferenceScope(scope, stored.draft.scope)) ? closed : stored;
  const lease = useRef<Frame | null>(null);
  useLayoutEffect(() => {
    lease.current = frame;
    return () => { lease.current = null; };
  }, [frame]);

  function update(project: () => Frame) {
    if (!isCurrent() || lease.current !== frame) return;
    const next = project();
    if (next === frame) return;
    lease.current = next;
    setStored(next);
  }
  const draft = frame.draft;
  function edit(patch: Partial<Omit<IdeaDifferenceDraft, "scope">>) {
    if (draft) update(() => ({ ...frame, draft: { ...draft, ...patch }, result: null }));
  }
  function choices<K extends string>(group: string, title: string, options: readonly K[], labels: Readonly<Record<K, string>>,
      value: K | null, choose: (next: K) => void) {
    return <fieldset className="max-w-full min-w-0 space-y-1">
      <legend className="max-w-full min-w-0 whitespace-normal break-words [overflow-wrap:anywhere] font-semibold">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(next => <button className={btn} key={next} type="button" data-testid={id(group + "-" + next)}
          aria-pressed={value === next} onClick={() => { if (next !== value) choose(next); }}>{labels[next]}</button>)}
      </div>
    </fieldset>;
  }
  return <>
    {renderBasis(frame.result)}
    <section className="space-y-3 rounded-xl border border-borderSubtle p-3" data-testid={id("section")}>
      <button type="button" className={btn} data-testid={id("toggle")} aria-expanded={frame.open}
        aria-controls={frame.open ? id("body") : undefined} onClick={() => update(() => frame.open ? { ...closed }
          : { open: true, draft: scope ? initialIdeaDifference(scope) : null, result: null })}>
        {frame.open ? c.close : c.open}
      </button>
      {frame.open && <div className="space-y-3" id={id("body")}>
        <h2 className="font-semibold">{c.title}</h2>
        <p>{c.boundary}</p>
        {"missing" in context && <p role="status" data-testid={id("missing")} data-reason={context.missing}>{c.missing[context.missing]}</p>}
        {scope && draft && <>
          <dl className="space-y-1 break-words text-sm" data-testid={id("scope")}>
            <div><dt className="inline font-semibold">{c.offer}: </dt><dd className="inline whitespace-pre-wrap">{scope.offer}</dd></div>
            <div><dt className="inline font-semibold">{c.area}: </dt><dd className="inline">{scope.sellArea}</dd></div>
            <div><dt className="inline font-semibold">{c.channel}: </dt><dd className="inline">{c[scope.channel]}</dd></div>
            <div><dt className="inline font-semibold">{c.day}: </dt><dd className="inline"><time dateTime={scope.day}>{scope.day}</time></dd></div>
          </dl>
          {choices("friction", c.friction, ideaFrictions, c.frictions, draft.friction,
            friction => edit({ friction, observation: null, observedScope: null, proposal: null }))}
          {draft.friction && <>
            {choices("observation", c.observed, observationOptions, c.observation, draft.observation,
              observation => edit({ observation, observedScope: null }))}
            {draft.observation === "seen" && choices("scope", c.scope, observationScopeOptions, c.observedScope, draft.observedScope,
              observedScope => edit({ observedScope }))}
            {choices("proposal", c.claim[draft.friction], proposalOptions, c.proposal, draft.proposal, proposal => edit({ proposal }))}
          </>}
          <button type="button" className={btn + " bg-primarySoft"} data-testid={id("review")} onClick={() =>
            update(() => ({ ...frame, result: reviewIdeaDifference(scope, draft) }))}>{c.review}</button>
          {frame.result && <div role="status" className="space-y-1" data-testid={id("result")} data-kind={frame.result.kind}
            data-detail={frame.result.kind === "paperCheck" ? frame.result.friction : frame.result.reason}>
            <strong>{c.result}</strong><p>{ideaDifferenceNext(locale, frame.result)}</p>
          </div>}
        </>}
      </div>}
    </section>
  </>;
}
