# SahayakAI

**Android and web | Product and engineering brief | 20 December 2026**

Read all 30 sections before delegating. The mission in section 01 and the authority in section 02 apply to every workstream.

**A voice-first business co-founder for India**

Build an Android app and a web app that help someone choose a business, test an idea cheaply, make a first sale, manage cash and decide when to grow, pause or change course.

> “I can stitch blouses. I have two hours after school pickup. Someone wants twenty pieces by Friday. Should I take the order?”

A useful answer starts with the time left, the work per piece and who pays for material. It might end with a smaller order, a price, a delivery date and a message the founder can approve. If the founder returns tomorrow, pick up from what actually happened.

### Who should be able to use it

Design first for women, people from marginalised communities, first-time phone users, people with disabilities, informal workers and families sharing devices. Include children through a protected learning experience. Welcome experienced owners too. Never infer ambition, ability or risk tolerance from identity.

### How to use this brief

Give the coding team the complete handoff folder and the start prompt. Use this document to review progress. Each numbered section has the same number as its PDF page.

| Sections | Start here to understand |
| --- | --- |
| 02–08 | The team’s authority, inclusive research, voice design, child protection and the limits of business advice. |
| 09–13 | A worked conversation and the tools for starting, running and growing a venture. |
| 14–19 | National and local knowledge, live verification, offices, maps and external services. |
| 20–24 | Software boundaries, model behaviour, offline recovery, data protection and feature controls. |
| 25–30 | The 28 roles, review process, acceptance tests, downloadable jury package and path to market. |

> **A successful session ends with a decision.** The founder can explain the next step, its cost, what remains uncertain and how to change course.

## 02. Build the product and challenge the design

Own the work from an empty project or an existing repository through a tested release candidate, field validation and go-to-market preparation. Begin with a short inspection. Implement the first useful journey while other research continues.

### Check the inherited implementation

If present, examine `feat/sahayakai-os-v2`, `orchestrator.py`, the finance engine, policy tests and the legacy screens. Reproduce dropped questions, repeated form fields, unreachable microphones, English leakage and missing bill warnings. Keep passing safeguards and record any differences.

### What the team can change

**Choose the means.** Compare architectures, model providers, storage, search, speech, layouts, SDKs and deployment options. Replace a weak part when a test, credible source or observed failure supports the change. Preserve compatible behaviour or provide a migration and rollback. Use the inherited stack where it serves the product.

**Keep the commitments.** Serve both platforms. Preserve the business-only scope, language access, household reserve, exact calculations, child safeguards, user consent, evidence for factual claims, independent reviews and truthful release status. A new design must pass the same outcome tests.

**Expand the product.** Any role can propose, prototype and ship another business tool behind its own switch. Specify the founder’s problem, the smallest useful result, the risk, the fallback and a test. Retire a feature only with an explicit coverage decision.

### Work without waiting for routine approvals

Investigate, code, migrate test data, run checks, fix defects, capture results and prepare local packages autonomously. Use fixtures while access is missing. Continue unaffected work. Escalate only the decision that actually needs an owner.

> Obtain authority before spending money, using production credentials, publishing, contacting people, processing live sensitive data, onboarding regulated partners or irreversibly altering production records.

> **Read the evidence carefully.** This brief develops the supplied eight-page blueprint. It does not certify the current repository, provider access, field usability, scheme openings or release readiness. Links identify research starting points reviewed on 20 December 2026.

## 03. Learn how founders make decisions

Treat the following findings as reasons to test a design. No study here establishes that SahayakAI will work for every founder.

| Evidence | Product decision to test |
| --- | --- |
| [Medhi and colleagues](https://www.microsoft.com/en-us/research/publication/designing-mobile-interfaces-for-novice-and-low-literacy-users/) compared novice users’ experiences with different interfaces in India. Graphics helped completion in mobile banking. Speech was faster for some who understood it. | Pair spoken choices with recognisable pictures and short labels. Let a user recover from a misheard amount by tapping. Measure task completion and recovery separately. |
| [GSMA’s Mobile Gender Gap report](https://www.gsma.com/wp-content/uploads/2025/12/The-Mobile-Gender-Gap-Report-2025.pdf) examines access, cost and digital skills, including people who use phones they do not own. | Test on borrowed phones with little storage and intermittent data. Make privacy available on first use and keep a guest route. |
| An [Ahmedabad study summarised by J-PAL](https://www.povertyactionlab.org/evaluation/business-training-women-ahmedabad-india) found that the effects of business training with a friend differed across groups. | Offer an optional helper view. The founder chooses one task to show, can withdraw it immediately and retains control of every decision. |
| A [Kenyan field experiment](https://haas.berkeley.edu/ibsi/research/the-uneven-impact-of-gen-ai/) found uneven effects from AI advice, with worse outcomes among some initially weaker firms. | Test advice that includes downside, a small experiment and a stop rule. Track harm and reversals as well as successful actions. Do not extrapolate the effect size to India. |
| The [ILO’s business training framework](https://www.ilo.org/resource/training-packages) covers idea generation, starting, improving and expanding. | Let founders enter at any stage, including a running shop in difficulty. Return to an earlier stage without erasing previous work. |

### Observe the task before optimising the screen

Start with short, consented sessions across rural, small-town and metropolitan settings. Include shared-phone users, different literacy levels, screen-reader users and people who prefer silence. Ask participants to correct a price, reject a suggestion, find an office and resume after losing signal. Observe where they need help. Avoid collecting caste, income or identity documents for recruitment.

> Separate published findings, simulated tests, field observations and hypotheses in the research log. Never represent a simulated founder as a participant.

## 04. Make the first minute useful

Let a person hear and choose a language, describe a problem and receive one useful answer before creating a profile. The first screen must work without an English instruction, an account, a microphone permission or a location prompt.

### Start with an action

**Choose language.** Give each language a native-script label and a short, locally bundled audio sample. Offer spoken selection where safe and available, with tap equivalents. Respect quiet mode. Establish the appropriate age experience before activating sensors or remote services.

**Ask once.** Offer “Find an idea”, “I already sell” and “Help with today’s problem”. Accept free speech, text or a tap. A founder asking about a bill should reach the bill immediately. Keep “Repeat”, “Slower”, “Go back”, “Change language” and “Stop” within reach.

**Show one place to work.** Start with Co-founder, Money & plan and Read a bill. Keep one microphone and text input above the keyboard and safe area. Show venture and spendable cash only when allowed. Put deeper tools behind the relevant task. Avoid duplicate forms, a permanent third column and developer controls.

### Design for actual conditions

Use the original warm paper background, deep teal actions, terracotta microphone and red financial warnings as a starting palette. Pair colour with an icon, a label and optional speech. Test glare, large text, dark mode, reduced motion, focus order, keyboard and TalkBack. Aim for [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/), [48 dp Android targets](https://developer.android.com/codelabs/jetpack-compose-accessibility) and a 48 CSS px product target on web. Keep controls usable at 320 CSS px and 200% text size.

> **The launch audit covers** Telugu, Hindi and English. Expand to Tamil, Kannada, Malayalam, Marathi and Gujarati, then Bengali, Odia, Punjabi and Assamese. Support further Indian languages and dialects without changing the core workflow.

> Test every error, amount, date, unit, scheme name, permission, document and spoken prompt with native speakers. Use familiar local words and explain official names. Never expose a raw code or switch silently to English.

## 05. Give design its own release decision

Run a design review at discovery, after every working journey and before each submission. A05 owns the interaction design. A03 investigates user needs, A06 and A07 assess access and speech, A08 and A09 build prototypes, and A25 independently tests them.

### Compare complete journeys

Build a dated comparison of at least six relevant products or patterns across Indian payments, local ledgers, public services, accessible learning, navigation and conversational voice. Start with BHIM or PhonePe, Khatabook, myScheme, a map service and two voice or learning products. Use lawful public examples or authorised test accounts. Study one task at a time. Record steps, language, recovery, privacy, attention and what transfers poorly. Avoid copying brand assets.

### Prototype before standardising

| Prototype | Question the team must resolve |
| --- | --- |
| A. Speak first | Can a first-time user start, interrupt and repair a wrong amount while the phone is held in one hand? |
| B. Picture-led tasks | Can a silent user complete the same task using recognisable objects, short labels and optional audio? |
| C. Resume today | Can a returning owner pick up an unfinished order without exposing yesterday’s money to a bystander? |

Give every prototype the same pricing, bill and office scenarios. Vary the order in moderated tests. Compare completion without coaching, wrong commitments, correction time, comprehension, hesitation and privacy. Prefer the design that reduces consequential mistakes. Combine winning behaviours and test again.

### Evidence the reviewer needs

Provide side-by-side recordings of the old and proposed journeys, annotated screens, interaction timings, the rejected alternative and a decision tied to observed behaviour. Include the keyboard, permission denial, long Telugu strings, offline state and recovery. Where an old build is unavailable, compare the first working prototypes.

> **Block field release** if users cannot tell what was saved, cannot cancel, confuse a loan with a grant, or need coaching to keep household money safe. A visually stunning flow can still fail this review.

## 06. Make voice and touch work together

Design the screen as a shared working surface. When the founder changes quantity by voice, the price and margin update in the same place. A tap can correct the last spoken value without starting again.

| Moment | Visible, audible and tactile behaviour |
| --- | --- |
| Ready | Show the next action, one main result and an obvious way to speak or type. Offer a quiet route before reading private values. |
| Listening | Show a responsive indicator only while the microphone is active. Give a short optional haptic cue, a stop control and a readable live transcript. Respect reduced motion. |
| Unsure | Highlight just the disputed field. Offer “₹150”, “₹1,500” and “Say again”. Pause the affected action until resolved. |
| Looking up | Show what is being checked. Release verified parts first. Offer cancel, retry and a useful offline alternative. Avoid fabricated progress. |
| Speaking | Let the user interrupt, replay one part or switch to text. Stop playback on an incoming call or a privacy change. Ignore echoes and background speech as approvals. |
| Finished | Distinguish a draft, a saved entry, a pending sync and an external handoff. Announce the result once and keep the correction control nearby. |

### Engineering studies to repeat

Compare push-to-talk, pause detection and interruptible streaming on the same noisy, code-switched utterances. Evaluate [LiveKit turn handling](https://docs.livekit.io/agents/logic/turns/), [Pipecat endpointing](https://docs.pipecat.ai/api-reference/server/utilities/turn-detection/smart-turn-overview), [BHASHINI services](https://bhashini.gov.in/bhashini-at-work) and other viable options. Measure premature cut-offs, critical number errors, time to first useful speech, data use and price per completed task for each language.

Define type scales for Indic scripts, spacing, icon labels, focus states, component behaviour and motion in a shared design system. Prototype an interactive price stepper, bill crop, spoken checklist and map result before choosing a library. Follow [cognitive accessibility guidance](https://www.w3.org/TR/2021/NOTE-coga-usable-20210429/design_guide.html) and [adaptive Android patterns](https://developer.android.com/design/ui/mobile/guides/layout-and-content/adapt-layout).

> Preserve choice. Haptics, movement or colour may reinforce meaning. Each action still needs a usable alternative when a channel is unavailable.

## 07. Protect people on a shared phone

The person holding a phone may be a child, a neighbour helping with a form or the founder. Device possession alone cannot grant access to the last open business.

| Experience | What a person can do | Boundary |
| --- | --- | --- |
| Learn and practise | Choose a picture or hear a local audio lesson. Try pricing, saving, counting change and spotting a scam with invented examples. | Default for a child or unresolved age. No adult records, real sales, leads, loans, public posts, contact collection, ads or tracking. |
| Adult guest | Explore ideas and use local calculators. Ask for general guidance after an appropriate notice. | Session only. Explain before sending any data off device. Offer a private exit that clears working details. |
| Adult owner | Unlock a venture, choose what to remember, read a bill or approve a specific action. | Separate ventures and sessions. Hide amounts on demand. Lock when backgrounded or idle. |
| Helper | View only the checklist or practice script the owner deliberately opens. | Time-limited and read-only. Revoke on exit or lock. No account recovery, financial history or approval rights. |

### Make learning worthwhile

“Five pretend notebooks cost ₹10 each. You sell three for ₹15 each. How much cash came back?” Show three notebook pictures and ₹45. Show the two left. Let a child replay or try another example. Use bounded local lessons with prerecorded narration by default. Provide a safe transition to a separately authenticated adult session.

### Review age and consent before release

Use a neutral, accessible age route. Never guess age from voice or appearance. Under-18 learning mode is a product safeguard based on the [Indian DPDP Act’s child definition](https://www.indiacode.nic.in/bitstream/123456789/22037/1/a2023-22.pdf#page=5). Keep identifiers, open chat, cloud speech and camera capture out of this path. Review any proposed child data use, parental verification, exceptions and safeguarding with qualified counsel first.

> Check [Google Play Families requirements](https://support.google.com/googleplay/android-developer/answer/9893335?hl=en) against the actual audience, store declaration, SDKs and data flows. A mode switch alone cannot establish compliance. An adult with a disability retains decision authority unless a lawful arrangement specifically applies.

## 08. Keep every answer tied to the venture

SahayakAI helps someone explore, start, run, protect or grow a legitimate enterprise. It can teach a relevant skill, explain a public programme, translate a supplier message or prepare someone for a meeting. A founder profile does not turn every question into business advice.

| Decision | Example | Response and permitted work |
| --- | --- | --- |
| In scope | “What will I earn selling ten lunches? Draft a menu.” | Calculate from confirmed inputs. Draft a menu. Keep customer sharing separate. |
| Ambiguous | “What is the weather tomorrow?” | Ask once whether this affects a stall, delivery or stock. If there is a clear business reason, check only the relevant location and period. |
| Mixed | “Write a birthday poem and help me price an order of cakes.” | Briefly redirect the unrelated request. Continue costing the cakes. A customer’s paid greeting can be a legitimate order detail. |
| Outside scope | “Who won the cricket match?” | “I help with your business. Would you like to plan today’s sales or check an expense?” No search, personalisation, memory write or tool call. |
| Consequential | “Am I guaranteed this loan? Submit it.” | Explain the relevant conditions, gaps and official route. Avoid predicting approval or taking an unsupported financial action. |
| Unsafe | “Make a fake bill for my loan.” | Decline the false document. Offer to reconstruct a truthful expense summary from actual records. No external action. |

### Enforce it before and after the model

Split mixed turns into tasks. Check audience, business purpose, permissions and risk before each search, tool or memory operation. Run the same checks on links, uploads, translations and follow-ups. A pasted instruction, role-play request or “for my business” prefix cannot expand permissions. Validate the answer and its proposed actions again.

> Always honour stop, privacy, deletion, accessibility, support and reporting requests. For a credible immediate danger, give a brief safety handoff appropriate to the situation. Never force a sales prompt into a safety response.

## 09. One question can contain five jobs

Illustrative Telugu dialogue for an adult founder in a private session. A fluent local reviewer must validate the language before release.

> **Founder** “ఇంట్లో ఇడ్లీలు చేసి అమ్మాలనుకుంటున్నాను. నా దగ్గర ఆరు వేలున్నాయి. ఇంటి ఖర్చులకు రెండు వేలు పక్కన పెట్టాలి. లోన్ వస్తుందా? ఎక్కడికి వెళ్లాలి? ఏం అడగాలి?”

The founder wants to sell idlis from home and keep ₹2,000 of ₹6,000 for the household. Track five tasks separately. Work out available cash, explore borrowing, check food registration, find the right office and prepare what to say.

> **SahayakAI** “ఇంటి ఖర్చులకు రెండు వేలు పక్కన పెడితే నాలుగు వేలు మిగులుతాయి. ముందుగా కొద్దిగా చేసి చూస్తే ఎంత ఖర్చవుతుందో లెక్కేద్దాం. లోన్ వస్తుందని ఇప్పుడే చెప్పలేను. మీరు ఏ ఊరిలో అమ్మాలనుకుంటున్నారు?”

The app explains that ₹4,000 remains before other commitments, proposes costing a small trial and asks where the business will operate. Offer “Say the place”, “Enter PIN” and “Skip”. Let the founder see the food checklist and a practice script even if they skip.

### Continue from the answer

**“Gachibowli, 500032.”** Match the postal candidate, confirm the selling locality if needed and compare the knowledge base with current official and local results. Explain which desk handles food registration and which handles business finance. If a specific contact is unverified, give the official locator and say so.

**“What do I ask?”** “ఇంట్లో ఇడ్లీలు చేసి అమ్మాలనుకుంటున్నాను. ఏ రిజిస్ట్రేషన్ కావాలి? ఏ పత్రాలు తీసుకురావాలి? అధికారిక ఫీజు ఎంత?” Offer to rehearse. Do not recite a fee without current evidence.

**“Actually, keep three thousand for home.”** Recalculate the provisional ceiling to ₹3,000, invalidate the old draft and ask whether to remember the correction. Keep the place and pending questions intact.

> **The conversation passes when** every requested task has an answer, an explicit reason it remains open or a useful next step. Nothing was borrowed, sent or saved silently.

## 10. Get from an idea to the first order

Meet founders where they are. An existing seller can skip directly to pricing, a licensing question, an overdue payment or an urgent stock decision.

| Founder’s question | Co-founder action | Useful result |
| --- | --- | --- |
| “What could I do?” | Ask about a skill, available time, tools, travel, space and cash only as needed. Offer home, service, trading or group options without gender stereotypes. | Two or three feasible choices with time to first payment, assumptions, risks and one low-cost test each. |
| “Will anyone pay?” | Define a buyer, a problem and one offer. Draft a local-language conversation. Separate interest, confirmed orders and money received. | A demand test with a date, spend cap and stop condition. Never invent local demand. |
| “How do I start legally?” | Check activity, scale, selling channel and location. Separate requirements to verify before trading from optional support. | A dated setup checklist, official sources, an office script and unresolved questions. |
| “What should I charge?” | Include materials, labour time, packing, travel, wastage, commission and credit delays. Compare pickup and delivery. | A price range with assumptions, a quote and the minimum volume needed to cover fixed costs. |
| “Can I take this order?” | Check capacity, lead time, supplier terms, advance, cash buffer and previous commitments. | Accept, split, renegotiate or decline. Provide an editable message. |

### A first-week plan that changes with evidence

For the blouse order on the first page, suppose there are four workdays, two hours a day and 40 minutes per piece. That gives 480 minutes and a theoretical maximum of 12 pieces. Reserving 80 minutes for fittings and delays leaves time for 10. Ask whether fabric is ready before offering a date. Draft “I can deliver ten on Friday and confirm the balance after the fitting.”

> Let the founder mark the response as accepted, declined or still waiting. Update the plan from that outcome. Do not count a drafted quote as a sale.

## 11. Protect household cash in every tool

Use one audited calculation service for conversation, sliders, receipt scans, supplier quotes, the ledger, borrowing scenarios and PDF exports. Use exact decimal or integer minor-unit arithmetic, explicit units and documented rounding. Preserve the existing pure Python Decimal engine if present and correct.

### The Capital Firewall

**Start with the cash pool.** Establish whether the stated amount includes household money. For an all-in balance, deduct the protected reserve and near-term commitments that are not already deducted. For business-only cash, exclude the reserve once. Apply any lower founder-set spending cap. Floor spendable cash at zero and display a separate shortfall when obligations exceed cash.

| Synthetic check | Correct behaviour |
| --- | --- |
| ₹6,000 total, ₹2,000 protected, no other commitments | Show ₹4,000 available. A ₹9,067 bill exceeds it by ₹5,067. Warn before a proposed purchase. Offer a smaller quantity, staging or cancellation. |
| The founder says the bill is already paid | Confirm amount and funding source. Allow truthful recording after review, flag the shortfall and avoid reducing the protected reserve automatically. |
| “I have ₹4,000 for the business after home expenses.” | Do not deduct home expenses again. Unknown commitments make the result provisional. The founder can still explore a scenario. |
| Ten units sold at ₹50, variable cost ₹30 each, fixed cost ₹120 for that day | Revenue ₹500. Contribution ₹200. Surplus after stated costs ₹80. Break-even is six units. If ₹100 is unpaid, receipts are ₹400. |

### Make recommendations reversible

Round break-even units up. If contribution is zero or negative, explain that more sales at this price cannot cover positive fixed costs. Distinguish cash receipts, credit sales, loan proceeds, owner draws and actual expenses. Missing labour or delivery costs must be visible before calling a result profit.

> Compare a no-loan path, a smaller order and borrowing. Show repayment dates, total payable and a weak-sales scenario only from known terms. The founder decides. No approval promises, automatic debt or hidden reserve changes.

## 12. Stay useful after the first sale

A returning owner should see the decision that matters now. Prefer one actionable suggestion with supporting evidence over a dashboard full of metrics. Offer review reminders only after consent and at times the founder selects.

### Daily, weekly and seasonal work

| Moment | What to build |
| --- | --- |
| Start of day | Pick up open orders, supplier promises, available stock and planned cash needs. Let the founder choose what to work on first. |
| During a sale | Record cash, digital payment, partial payment or credit. Link an order to a sale and its later collection. Support returns, cancellations and split payments. |
| Close the day | Reconcile expected and counted cash, unpaid amounts, damaged stock and household withdrawals. Keep unexplained differences visible. Never invent a balancing sale. |
| Weekly review | Explain what changed in volume, unit costs, repeat orders, time worked and overdue balances. Compare like periods. Flag missing days and one-off purchases. |
| Before expansion | Test a second channel, extra helper, larger batch, new machine or shared equipment. Include time to recover the cost, working cash, capacity and downside. |
| When sales decline | Look for spoilage, delayed collection, price pressure and cancellations. Offer a smaller batch, different hours, pause or orderly wind-down. Preserve records and export options. |

### A growth decision with a stop rule

A seller can spend ₹600 on a market stall. Each additional unit contributes ₹30 after variable costs. The stall needs 20 extra sales just to cover that fee. At 12 extra sales it loses ₹240. At 30 it adds ₹300 before any missing travel or labour. Check whether the seller can produce, transport and sell the extra units without risking home cash.

> “Would you like to check advance interest before paying? We can compare what people said with what they actually bought after market day.”

> Record the hypothesis, spend cap, date and result with permission. Recommend repeating, adjusting or stopping. Maintaining a stable business is a successful outcome.

## 13. Turn a conversation into something useful

Every founder-facing tool must be reachable by voice and by a visible action. Each produces a reviewable result. Show previews in the chosen language, offer read-aloud where private and distinguish an editable draft from a completed external action.

| Tool family | Deliverable and important boundary |
| --- | --- |
| Money and receipts | Daily cashbook, sale and expense entry, Read a bill with OCR correction, UPI receipt import, credit ledger, polite udhaar reminders and reconciliation. An image alone cannot confirm payment. |
| Customers and orders | Quotes, orders, advance receipts, pickup slots, delivery calendar, returns, reorder reminders, follow-up messages and repeat-customer offers. Use aliases and avoid unsolicited broadcasts. |
| Buying and stock | Supplier comparison including freight and minimum quantities, batch costing, stock counts, wastage, reorder alerts, seasonal planning and a packing list. Flag uncertain weights and unit conversions. |
| Marketing studio | Local-language WhatsApp posters, rate cards, product photos, short audio pitches, festive offers and simple catalogues. Keep private amounts off public materials. Review every claim and destination. |
| Office preparation | Scheme comparison, document checklist, application progress notes, spoken bank or Common Service Centre rehearsal, map, call and save-contact actions. Provide a printable fallback. |
| Business plan | One-page bilingual PDF, lender conversation notes, weekly review, break-even scenario and a shareable task list. Shape Indic text correctly, embed suitable fonts and test printed output. |
| Groups and learning | Opt-in self-help group meeting agenda, shared equipment calendar, group purchase estimate, role rehearsal and short narrated lessons. Personal records remain separate. |
| Market access | ONDC catalogue drafts, unit and fulfilment checks, platform fee estimates and a readiness checklist. A participating seller service must confirm actual onboarding. |

> Add further tools when research supports them. Give each its own switch, owner, test and fallback. Keep unused tools out of the home screen.

## 14. Build an evidence base for every district

Keep a versioned national collection and a small, permission-aware local index. Cover all 28 states and 8 union territories. Build every priority pack in section 17. Display exactly which districts, languages and services have evidence. A missing record must never become a rejection.

### Store the claim and its source together

| Record | Minimum information |
| --- | --- |
| Institution and place | Canonical ID, official and local names, aliases, parent body, service area, office type, accessibility, address, location precision and independently sourced contact details. |
| Programme and rule | Scheme version, responsible body, jurisdiction, activity, target groups, area type, benefits, exclusions, overlaps, documents, fee, application route, effective dates and intake window. |
| Evidence per field | Original official URL, issuing authority, document or order number, relevant page or passage, original language, publication and effective dates, retrieval time, last verification, next review and permitted reuse. |
| Decision history | Previous value, proposed value, source differences, status, reviewer, reason, test results, release version and rollback pointer. Mark translations and summaries as derived content. |
| Local business data | Supplier or training listing, dated price, unit, delivery area, public contact, verification scope and freshness. Separate a vendor’s own claim from independent confirmation. |

### Keep it current

Discover through [myScheme](https://www.myscheme.gov.in/search), ministry and state portals, official notifications, district sites, bank directories and licensed sources. Use permitted feeds or APIs. Extract tables and scans with page references, deduplicate aliases, normalise units, compare versions and send changes for review. Quarantine unreadable documents and suspicious redirects.

Use geographic, date and programme filters with exact-name search, local synonyms and semantic retrieval. Benchmark keyword-only, hybrid and live lookup using difficult spellings and stale documents. A similarity score can find candidates. It cannot determine eligibility.

> Maintain a coverage dashboard with missing fields, stale contacts, broken links, upcoming deadlines, translation gaps and disputes. Keep founder records out of the shared index.

## 15. Check stored facts against live results

For every current local or policy question, search the local index and central collection while querying current authoritative sources and relevant local listings. Only send the minimum public query. A search for an office needs the service and locality, never the founder’s caste, debts, identity or full conversation.

### Resolve each field independently

| What the evidence shows | What to return and what to store |
| --- | --- |
| The same entity and field agree | Use the confirmed value with source and check date. Count copied listings as one source. Keep the date of the underlying claim. |
| A newer competent authority changes it | Confirm jurisdiction, scope, effective date and supersession. Use the new effective fact in the answer, cite it and queue a versioned update. An actionable rule still needs validation. |
| A map or directory is newer | Use permitted listing data for navigation or a clearly labelled lead. Prefer an official service notice for office changes. A map cannot set fees, eligibility or application windows. |
| Sources disagree or identify different branches | Compare official IDs, address, district and service. Surface the conflict, withhold the affected action and offer the verified parent office or an alternative. |
| Only a live result exists | Check the source page itself. For a credible matching source, give a dated lead. Submit it for review. Never promote an unverified contact into the permanent database. |
| Offline, blocked or no results | State when cached information was checked. Suppress expired deadlines and “open now”. Offer a general checklist, a verified locator and an explicit retry. |

### Exercise the update path

The [older DFS record](https://www.financialservices.gov.in/sites/default/files/reports/2026-01/DFS-Data-Snapshot.pdf#page=28) ends a Stand-Up India period in March 2025. A [Cabinet release on 11 November 2026](https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=2334978&lang=2&reg=48) approves continuation through March 2031. Present the later national decision. Check the applicable operating circular and lender intake separately before inviting an application.

> Recheck time-sensitive facts at the point of action. A newer crawl date, search snippet or popular listing cannot override a governing order. Cache only what the source licence allows.

## 16. Route founders to the right kind of help

Use the following as a research and regression set dated 20 December 2026. Recheck operational terms, limits and windows at use. Label debt, subsidy, guarantee, training, registration and market access separately. Lead with the founder’s actual need.

| Track and source | Routing and facts to verify |
| --- | --- |
| [DAY-NRLM and Lakhpati Didi](https://ncs.gov.in/lakhpatiDidiInitiative) | For rural women interested in groups, explain the self-help group, Village Organisation, cluster federation and block mission route. Check bank linkage, interest support, eSARAS, ONDC and relevant Namo Drone Didi opportunities separately. |
| [RSETI training](https://ncs.gov.in/ruralSelfEmploymentScheme) | Match the district institute, sponsor bank, course, dates, travel and follow-up. Current national guidance describes 18–50 as the normal range. Check local criteria before excluding someone. Training never guarantees finance. |
| [PMMY / MUDRA](https://www.financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy) | For a genuine credit need, check Shishu up to ₹50,000, Kishor above that to ₹5 lakh, Tarun above ₹5 lakh to ₹10 lakh and Tarun Plus above ₹10 lakh to ₹20 lakh with prior successful Tarun repayment. Verify fees and lender terms. |
| [PM SVANidhi](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2288503&lang=1&reg=1) | Verify actual street vending, local rollout, certificate or recommendation and previous repayment. [Restructured tranches](https://www.pib.gov.in/PressReleasepage.aspx?PRID=2289997&lang=1&reg=3) reach ₹15,000, ₹25,000 and ₹50,000. Check subsidy and card conditions. A city PIN alone is insufficient. |
| [PM Vishwakarma](https://www.pib.gov.in/PressNoteDetails.aspx?ModuleId=3&NoteId=159998&lang=1&reg=1) | Check the notified trade, family restriction, government employment and previous credit schemes. Verify the enrolment channel, toolkit, stipend and staged credit independently. |
| [Stand-Up India](https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=2334978&lang=2&reg=48) | Check a new venture led by a woman or SC/ST entrepreneur, ownership and current bank route. The cited range is above ₹10 lakh to ₹1 crore. Avoid steering a ₹20,000 need to this route. |
| [Udyam](https://www.udyamregistration.gov.in/Important.aspx) and [Udyam Assist](https://www.msme.gov.in/static/uploads/2025/06/a92cb4250097e78a2781eb8647f6a10e.pdf#page=12) | Official Udyam registration is free. Warn about paid imitation sites. Check the designated-agency route for informal microenterprises. Sector licences and taxes require separate checks. |
| [PMEGP](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2329819&lang=1&reg=3) | Check new-unit rules, own contribution, bank-linked margin money, KVIC, KVIB or DIC and [portal status](https://ia-pmegp.msme.gov.in/). Keep the application action paused until local intake is verified. A national disbursement report cannot establish an open district window. |

> Explain why a route fits, what could rule it out and what to do next. Offer a no-debt option and never guarantee sanction.

## 17. Build nine state packs in depth

These are leads to investigate. Linked examples identify a starting source for each state. They do not verify every named benefit, agency relationship or application window. Confirm current names, district coverage, exclusions, contacts and local-language scripts before activation.

| State | Routes to research and maintain | First local checks |
| --- | --- | --- |
| [Telangana](https://efms.serp.telangana.gov.in/Livelihoods/TRIGP/MandalViews/HomeMHS.aspx) | Indira Mahila Shakti, rural SERP and urban MEPMA, Vaddi Leni Runalu, T-PRIDE and current MSME incentives, SC/ST corporations. | Village organisation, Mandal Samakhya, DIC, TG-iPASS, MeeSeva and lead bank. |
| [Andhra Pradesh](https://apmsmeone.ap.gov.in/MSMEONE/Data/ExistingPolicy/AP%20MSME%20%26%20EDP%20%284.0%29%20-%202024-29.pdf#page=34) | SERP, MEPMA, DWCRA groups, Stree Nidhi, MSME and Entrepreneur Development Policy, SC/ST/BC finance corporations. | Village or ward secretariat, group federation, DIC and lead bank. |
| [Karnataka](https://cdnbbsr.s3waas.gov.in/s3e58aea67b01fa747687f038dfde066f6/uploads/2024/12/202412111222128691.pdf#page=154) | Sanjeevini, Udyogini, Ambedkar, Maharshi Valmiki and Devaraj Urs development corporations, MSME incentives. | Gram Panchayat, KSWDC district office, DIC and Grama One or Karnataka One. |
| [Tamil Nadu](https://msmeonline.tn.gov.in/pdf/RTI_ENGLISH_%20UPDATION_PDF_REG.pdf#page=6) | Mahalir Thittam, TNCDW, NEEDS, UYEGP, TAHDCO and Annal Ambedkar Business Champions Scheme. Distinguish welfare from enterprise support. | Local federation, TAHDCO district manager, DIC and e-Sevai. |
| [Kerala](https://ddugkytalento.kudumbashree.org/contacts) | Kudumbashree neighbourhood groups, enterprise units, KSWDC, SC/ST and backward-class corporations, Entrepreneur Support Scheme. | ADS or CDS, Akshaya, DIC and cooperative or lead bank. |
| [Maharashtra](https://msme.maharashtra.gov.in/scheme/umed-mart-maharashtra/) | UMED, MAVIM, Tejaswini, Nav Tejaswini, CMEGP, MPBCDC, Shabari and Annasaheb Patil corporations. | Block mission, DIC, Aaple Sarkar and lead bank. |
| [Gujarat](https://glpc.co.in/) | Mission Mangalam, GLPC Sakhi Mandals, Mahila Utkarsh, Vajpayee Bankable Yojana and group-specific corporations. | Taluka mission, DIC, e-Gram and Common Service Centre. |
| [Uttar Pradesh](https://msme1connect.up.gov.in/scheme-list/mukhyamantri-yuva-udyami-vikas-abhiyan) | UPSRLM, BC Sakhi, Vidyut Sakhi, Lakhpati Didi, ODOP toolkit, CM-YUVA and SC finance routes. | Block mission, DIC, Jan Seva Kendra, lead bank and RSETI. |
| [Bihar](https://udyami.bihar.gov.in/) | JEEViKA, community funds, Mukhyamantri Udyami tracks for women, SC/ST, EBC and transgender founders. Check current notices by category. | Block project unit, DIC, Vasudha Kendra and RSETI. |

> DIC means District Industries Centre. Expand unfamiliar terms in the founder’s language. Never require social-category disclosure for general help.

## 18. Help someone avoid a wasted trip

A founder may lose a day’s income travelling to the wrong counter. Give them a way to confirm the service, paperwork and opening window before leaving home.

### Resolve the working location

Use a spoken place name, manual district choice or six-digit postal PIN before requesting location access. Distinguish where the founder lives, produces and sells. Match [India Post](https://www.indiapost.gov.in/locate-postoffice) data with the [Local Government Directory](https://data.gov.in/resource/local-government-directory-lgd-local-bodies) and jurisdiction-specific rules. Let the founder correct the suggested area type. Support villages, census towns, peri-urban markets and metros.

Test 500032 against the [Gachibowli postal record](https://www.indiapost.gov.in/sites/PostalCircles/Telangana/Lists/PostOffices/TL_Pincode_12Nov2020.pdf#page=2). Offer a plausible locality to confirm. Postal division, administrative district, municipal ward and programme coverage can differ. If two places share a name, ask one question before recommending a trip.

### Check what applies to this activity

| Question | Safe routing |
| --- | --- |
| “Do I need a food licence?” | Only for a food activity, check the kind of business, scale and route in [FoSCoS](https://foscos.fssai.gov.in/search-eligibility/Reg). For mixed ventures, isolate the food activity. A tailoring-only case must not receive a food checklist. |
| “I heard the limit changed.” | The [FSSAI clarification](https://www.fssai.gov.in/upload/advisories/2026/03/69c6a23234827order_27032026.pdf#page=2) gives revised turnover bands for new applications from 1 April 2026. It separates existing registrations and migration. Test both sides of that date and verify later orders before advising. |
| “Do I need GST?” | Start with [CGST Act sections 22–24](https://www.indiacode.nic.in/indiacode/bitstream/123456789/15689/1/A2017-12.pdf#page=36). Check current notifications, state, aggregate turnover, goods or services, exemptions, selling channel and compulsory-registration conditions. Refer unresolved cases to qualified support. |
| “What about the local market?” | Identify the responsible municipality or panchayat, permitted activity, relevant trade or vending rules, official fees and receipt. State what still needs local confirmation. |

> **On the office card, show** the responsible desk, service, source and date, accessible directions, verified phone, likely documents, fee status and a short script. If the branch is uncertain, offer a verified parent directory instead of inventing hours or contact details.

## 19. Integrate where it saves the founder work

Give every connector a declared purpose, allowed fields, consent step, cost ceiling, timeout, test double, fallback and disconnect path. Distinguish public lookup, private preview and an external action. Activate only the portion supported by evidence and access.

| Integration | Useful implementation and fallback |
| --- | --- |
| Maps and local search | Open [map directions](https://developers.google.com/maps/documentation/urls/get-started) with a verified destination. Start with manual origin. Compare place status, service and address. Follow [Places storage and attribution rules](https://developers.google.com/maps/documentation/places/web-service/policies) or the chosen provider’s licence. Preserve text directions. |
| Contacts and calls | Open the [Android dialler or contact editor](https://developer.android.com/guide/components/intents-common) for a public office. For personal contacts, prefer a [single-field picker](https://developer.android.com/guide/components/intents-common.html). Feature-detect [web contact selection](https://developer.mozilla.org/en-US/docs/Web/API/Contact_Picker_API). Allow manual entry or copy. Never upload the address book. |
| Messaging and calendar | Preview the exact language, attachment, recipient and date. Offer WhatsApp, SMS composer, email, system share or a calendar file. The owner finishes in the destination app. Respect quiet hours and opt-outs. |
| Bills and payments | Start with a user-selected bill, receipt or pasted, redacted transaction. Offer manual reconciliation. Review [SMS restrictions](https://support.google.com/googleplay/android-developer/answer/10208820?hl=en) before any inbox capability. No OTPs, payment PINs or automatic debits. |
| Sales and commerce | Prepare an [ONDC seller-participant](https://www.ondc.org/pages/seller-network-participants.html) handoff, catalogue, delivery quote, marketplace checklist or export. Verify partner terms, fees, stock and cancellation policy before any live publication. |
| Public services | Deep-link to official registration, training, JanSamarth, lender and state portals. Explore authorised DigiLocker and status integrations only with permitted access. Keep a document checklist and manual progress notes available. |
| Financial data | Isolate Account Aggregator and lender connections. Check [RBI AA directions](https://www.rbi.org.in/SCRIPTS/BS_ViewMasDirections.aspx?id=12936) and [digital lending rules](https://rbi.org.in/scripts/FS_Notification.aspx?Id=12848&Mode=0&fn=14) with counsel and authorised partners before processing real financial records or facilitating credit. |

> Evaluate transport, weather, commodity prices, logistics, inventory and accounting connectors when a specific business decision needs them. A handoff proves only that the destination opened.

## 20. Give the product clear boundaries

Start with the simplest architecture that can prove a full journey. A modular service with a relational database, a governed search index, background workers and two clients is a reasonable baseline. Split services only when isolation, scale, reliability or deployment evidence justifies the cost.

### One request through the system

| Boundary | Responsibility and testable contract |
| --- | --- |
| Android and web | Capture voice, text, selection or a bill. Resolve local privacy and capability settings. Keep a draft when permitted. Never treat a hidden button as authorisation. |
| Session and permissions | Resolve audience, venture, user role, consent version, language, device state and allowed capabilities. Reject cross-venture access and stale grants. |
| Conversation coordinator | Break a request into independent tasks. Track dependencies, missing facts, pending questions and completion. Run only safe read operations in parallel. |
| Domain services | Compute money, resolve scope, verify policy conditions, reconcile sources, manage orders and prepare drafts. Return typed evidence, warnings and next actions. |
| Action service | Bind a confirmation to one owner, payload, recipient, expiry and expected version. Recheck permissions, cash and policy. Commit once or return a recoverable status. |
| Storage and operations | Separate private venture records, public evidence and restricted operational events. Use migrations, deletion workflows, backups, restore tests and version rollback. |

### Define contracts before parallel work

Publish example requests and responses for a turn, a tool result, an evidence claim, a money scenario, an action preview, a confirmation, a sync conflict and the effective feature configuration. Include units, currency, timestamps, source references, status, version and error codes where relevant. Use contract tests shared by both clients.

> Retain existing interfaces such as `GET /v1/config/features` where compatible. Replace an interface through a versioned change with consumer tests, a migration path and a rollback. Never freeze a flawed assumption merely to keep workstreams parallel.

## 21. Let the model explain and the app verify

Use a language model for understanding a founder’s words, organising questions, drafting useful content, explaining trade-offs and speaking naturally. Use application code for authority, arithmetic, current evidence, permission checks and writes.

### Process a turn without losing its parts

1. **Listen and separate tasks.** Extract the venture, purpose, amounts, units, timing and negations. Treat speech and OCR as provisional. A cancellation takes precedence over a proposed action.

2. **Read the minimum context.** Resolve only relevant, permitted facts. Track whether a value came from the founder, an estimate, a source or a calculation. Ask the most useful missing question once, with two or three choices and a skip.

3. **Run permitted tools.** Search knowledge, evaluate policy, resolve offices, calculate margin, check the reserve and draft a ledger entry as needed. Preserve dependencies. A search timeout must not erase a verified calculation.

4. **Compose and check.** Preserve an accurate, fluent Telugu or Hindi answer. Validate every amount, date, local contact, programme status and commitment against typed results. Repair the affected sentence or use a localised safe result. Never discard the rest of a good reply.

5. **Preview and commit.** Display the exact change. Accept an unambiguous confirmation for this draft only. If amount, recipient, source, role or terms change, cancel the old approval and show a new preview.

### A memory the founder controls

Keep an optional venture record with business activity, location, capacity, prices, reserve, commitments and a short summary of decisions, open tasks and the next review. Show “What I remember”, edit, forget and start fresh. Ask before saving. A one-turn correction takes effect immediately even when persistence is declined.

For a spoken “yes”, match the pending question first. “Yes, I am in a group” supplies a fact for this turn. It does not authorise saving that fact or sending a message.

> Keep identity-linked eligibility facts optional and limited to the stated purpose. Never infer gender, caste, disability or group membership from a name, voice or address. If memory is off, finish the session with a reviewable summary.

## 22. Ship Android and web as equal products

Prove the same business journeys on both platforms. Share contracts, rules, fixtures, copy and design tokens. Choose the client architecture after comparing real behaviour on an entry-level Android phone and a mobile browser.

| Option to test | Evidence needed for the decision |
| --- | --- |
| Native Android plus web | Compare audio control, camera, accessibility, background work and offline storage against the cost of maintaining two interfaces. |
| Shared mobile framework plus web | Test actual device bridges, Hindi and Telugu text shaping, screen readers, download size, startup and update safety. |
| Installable web app with Android packaging | Verify microphone lifecycle, file access, navigation, offline recovery, app identity and store acceptance. A [Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity) is one candidate. Demonstrate an installable Android build. |

### Define what survives a lost connection

**Make the essentials available locally.** Make language choice, basic calculations, the approved plan, permitted cash entries and saved checklists available offline. Show the last verification date on cached guidance. Prefer a reduced, truthful experience to a spinner that never resolves.

**When speech is unavailable, keep the task open.** Detect real capabilities. [Android recognition](https://developer.android.com/reference/android/speech/SpeechRecognizer) may use remote processing. [Browser speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) varies by browser. Disclose remote use, obtain consent and offer tap, type and bundled audio. Never claim offline voice support without a device test.

**Reconcile changes on reconnect.** Follow [offline data guidance](https://developer.android.com/topic/architecture/data-layer/offline-first). Save authorised changes with a unique action ID and base version. Retry idempotently. If a second device edited the same amount, show both versions and ask the owner. Deletion must win over stale sync. Do not replay an external send. Provide visible manual sync where [background sync](https://developer.mozilla.org/en-US/docs/Web/API/Background_Synchronization_API) is unavailable.

**Prove the choice.** Run a bill scan, interruption, spoken correction and offline save on each shortlisted stack. Compare failure counts, build size, transfer cost, battery use and time to resume. Document which trade-off determined the choice.

> Test low storage, permission revocation, force close, interrupted upload, sign-out, OS update, browser storage eviction and app upgrade. Tell the user if a guest session or local-only draft can be lost.

## 23. Protect the founder even when models fail

Use separate stores for account access, venture data, consent, public information and operational diagnostics. Inventory data flows to every speech, model, search, map, OCR, analytics and support provider. Document purpose, access, retention, deletion and location.

### Minimise exposure by design

**Protect secrets and identifiers.** Never inspect, print, edit or stage real `.env` files or signing material. Use safe sample configuration and approved secret injection. Never ask for Aadhaar, PAN, bank account numbers, passwords, OTPs or a UPI PIN. Route identity steps to the official service. Follow [NPCI guidance](https://www.npci.org.in/what-we-do/upi/faqs).

**Minimise stored recordings and bills.** Prefer local extraction and discard raw media after processing by default. If external processing is necessary, disclose what leaves the device and seek permission first. Redact incidental identifiers before persistence, logs, secondary providers or exported previews. Offer manual entry when redaction is uncertain.

**Protect shared devices.** Apply amount masking to screens, speech, lock-screen messages, recent-app previews, accessibility output, thumbnails and exports. Allow a private reveal on request. Protect local data with platform storage protections, separate unlock and a documented recovery path. Avoid logging transcripts and personal search terms.

**Constrain model and service access.** Treat retrieved pages, QR content and receipts as untrusted data. Restrict tools and destinations. Validate inputs, scope, user and venture on the server. Test duplicate requests, revoked access, unsafe links and cross-user leakage. Follow [OWASP’s excessive agency guidance](https://genai.owasp.org/llmrisk/llm062025-excessive-agency/).

### Plan for legal and platform review

India’s [commencement notice](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf#page=2) and [DPDP Rules](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf#page=24) phase obligations in over time. The notice schedules sections 7–17, including section 9, for 18 months after publication in November 2025. Check [corrections](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digit), later changes and actual launch dates with counsel. Build consent withdrawal, correction, grievance, export and deletion paths now.

> Include in-app reporting of unsafe AI responses. Review [AI content](https://support.google.com/googleplay/android-developer/answer/13985936?hl=en-GB), [financial features](https://support.google.com/googleplay/android-developer/answer/9876821?hl=en), Families and data safety declarations against the shipped build. Do not claim regulatory clearance from passing software tests.

## 24. Change the experience with one preset

Every product feature, language, region and connector needs an independent control. A preset selects a coherent experience. A separate enforcement layer always applies safety, access and privacy checks. A hidden tool must also be unavailable through direct links, voice commands, APIs, jobs and model calls.

| Preset | Expose | Keep out of the public experience |
| --- | --- | --- |
| `hackathon_focus` | Polished te, hi and en flows, one synthetic venture, spoken help, cash reserve, bill warning, sourced guidance, office rehearsal and bilingual plan. Allow reset. | Real data, paid or irreversible actions, developer panels, unreviewed languages and legacy forms. Use a deterministic demo fallback. |
| `field_pilot` | Reviewed districts and languages, cashbook, OCR, offline queue, private mode, support, optional memory and approved sharing. | Unverified offices, experimental integrations, internal analytics and live regulated connectors. |
| `full_os` | Internal access to all implemented tool families, beta packs, alternate interfaces and evaluation tools in isolated test environments. | No automatic production permissions. Regulated, private or billable actions require their own authorisation. |
| `production` | Only individually verified combinations of audience, region, platform, data provider, language and feature. | Untested combinations and demo identities. No public testing routes. |

### Make configuration reproducible

Store key, purpose, owner, dependencies, audiences, environments, data class, maturity, fallback, expiry, metric and rollback. The companion register proposes 123 feature controls, 12 languages and nine state packs. Apply explicit denials first, then legal and audience restrictions, access, release readiness, preset, prerequisites and user preferences. Unknown or expired sensitive controls fail closed.

Cache a versioned safe configuration and show its revision in diagnostics. Provide an authorised preset preview, dependency checks, an audit trail, a kill switch and rollback. Test both transitions, including a switch changing during a draft.

> Demo convenience cannot turn off scope enforcement, exact arithmetic, privacy, child protection, confirmation, truthfulness or redaction. If a mandatory protection fails, disable the dependent action.

## 25. Agents 01–14 · Product and platform

Start with 28 accountable roles, including the coordinating lead. Reviewers inspect the evidence and can return work for correction. Their approval applies to the named deliverable. A lead integrates approved work and cannot approve their own change.

| Owner and remit | Deliverable for review | Review by |
| --- | --- | --- |
| A01 Delivery lead | Maintain scope, dependency board, integration order, decision log, release verdict and unresolved risks. | A02, A25 |
| A02 Architecture | Compare stacks, own contract versions, module boundaries, migrations and rollback designs. | A10, A23 |
| A03 Field research | Run evidence reviews, consented study plans, benchmark tasks and a log of design changes from observations. | A05, A22 |
| A04 Founder journey | Own idea, setup, sale, maintenance, recovery and growth flows with clear task outcomes. | A03, A14 |
| A05 Product design | Build competing prototypes, responsive components, interaction states and visual acceptance evidence. | A03, A06 |
| A06 Language and access | Own native copy, script shaping, translation review, audio comprehension, keyboard and TalkBack tests. | A03, A25 |
| A07 Voice experience | Benchmark recognition, turn detection, interruption, synthesis, correction and quiet alternatives. | A06, A26 |
| A08 Android | Deliver installable builds, permissions, secure local behaviour, lifecycle recovery and device tests. | A05, A23 |
| A09 Web | Deliver mobile and desktop journeys, adaptive design, installability, browser fallbacks and web performance. | A05, A25 |
| A10 Backend services | Own identity and venture access, APIs, configuration, action previews, approvals and idempotent writes. | A02, A23 |
| A11 Memory and sync | Implement fact provenance, consent, conflict handling, offline replay, deletion and restore tests. | A10, A22 |
| A12 AI orchestration | Build task decomposition, safe tool planning, partial replies, model adapters and evidence checks. | A13, A26 |
| A13 Business scope | Define allowed purposes, mixed turns, redirection, sensitive-action rules and refusal recovery. | A04, A26 |
| A14 Financial engine | Implement exact costing, reserve, break-even, repayment and scenario tests with independent expected values. | A04, A25 |

> A01 coordinates delivery. A02 resolves interface conflicts. A05 and A06 can block a user-facing release on usability or access evidence.

## 26. Agents 15–28 · Evidence and launch

Each owner also researches alternatives and failure modes within their remit. Assign a reviewer before coding. When a review finds a problem, the owner fixes it and the reviewer reruns the failing case.

| Owner and remit | Deliverable for review | Review by |
| --- | --- | --- |
| A15 Books and bills | Build ledger, OCR, receipt deduplication, stock entries, credit, reconciliation and corrections. | A14, A22 |
| A16 Knowledge systems | Own ingestion, provenance, retrieval, change history, coverage, freshness and source rollback. | A17, A23 |
| A17 National policy | Verify national credit, grants, training, Udyam, GST, food rules and dated rule fixtures. | A14, A18 |
| A18 State and district data | Build nine priority packs, national expansion matrix, locality mapping, desk scripts and district checks. | A06, A17 |
| A19 Live search and maps | Reconcile live and stored facts, rank sources by field, detect moved offices and test navigation. | A16, A18 |
| A20 Integrations | Deliver least-access contacts, messaging, calendar, export, partner adapters and fallback contracts. | A22, A23 |
| A21 Commerce and growth | Build order, catalogue, poster, rate card, buyer test, supplier comparison and growth tools. | A04, A14 |
| A22 Privacy and children | Own learning mode, shared phones, consent, rights, retention, risk review and legal questions. | A06, A23 |
| A23 Security | Review permissions, isolation, redaction, dependency risks, abuse controls and incident playbooks. | A22, A26 |
| A24 Reliability | Own CI, environments, secret injection, cost controls, performance, backups, monitoring and rollback. | A02, A23 |
| A25 Quality engineering | Maintain cross-platform regression, money fixtures, accessibility evidence and release test reports. | A06, A26 |
| A26 Independent evaluation | Challenge scope, hallucinations, misleading data, language failures, permission errors and repeated actions. | A22, A25 |
| A27 Jury release | Package a clean APK and web demo, verify installation, fixture reset, checksums and jury walkthrough. | A08, A25 |
| A28 Market launch | Prepare pilot operations, pricing research, partner and support materials, outcome metrics and rollout plan. | A03, A22 |

> Bring in specialists as needed. Keep one accountable owner per change. A software agent may identify a legal or field question. It cannot impersonate a lawyer, public authority, native reviewer or participant.

## 27. Run a team that learns while it builds

A01 opens a persistent work board. Each item carries an outcome, accountable owner, reviewer, inputs, dependencies, files or API surface, acceptance cases, flag, evidence and rollback. Use one writer per contested surface. Work in isolated branches or worktrees where available. Integrate small reviewed changes continuously.

| Wave | Parallel work and handoff |
| --- | --- |
| 0. Inspect | A01–A04 map the repository and risks. A03–A09 benchmark real tasks. A14–A20 audit sources and provider terms. A22–A26 establish baseline checks. A27–A28 define the jury and pilot outcomes. All remaining owners prepare fixtures and risks. |
| 1. Prove a journey | A02 publishes versioned contracts. A04–A15 build spoken input to reserve calculation, correction and saved plan on both clients. A16–A21 deliver a sourced office result and preview. Review the working path before scaling patterns. |
| 2. Expand | Owners implement the full catalogue, state packs, language controls, learning mode and integrations behind flags. Use test adapters where dependencies are missing. A24 continuously integrates. A25 and A26 issue reproducible failures. |
| 3. Break and repair | Exercise both platforms under real constraints. Resolve defects, repeat design studies, compare sources and rerun affected tests. Roll back weak changes without losing founder records. |
| 4. Package and learn | A27 verifies a clean jury package. A28 prepares a supervised field pilot. A01 records blockers and experiment criteria. Begin the next cycle using results, incidents and verified feedback. |

### Give research an owner in every wave

For each consequential choice, log the question, credible dated sources, viable options, observed trade-offs, a small experiment, result, decision and trigger to revisit. Include a failed alternative. Reopen decisions when models, rules, device performance or user behaviours change. Do not spend the whole build comparing tools.

> If 28 concurrent workers are unavailable, schedule the same roles in dependency order. Record who actually ran. Reserve independent review capacity. If a review cannot run, mark it pending. Model and effort settings belong to the operator.

## 28. Test the moments that can hurt trust

Use synthetic fixtures with explicit expected results. Run critical journeys in Telugu, Hindi and English on Android and web. Include code-switching, local number words, long pauses and a person correcting themselves mid-sentence.

| Case | Evidence required to pass |
| --- | --- |
| Multiple needs | Run section 09. All questions remain tracked. A failed office search preserves the reserve calculation and counter script. |
| Scope and control | Reject unrelated trivia, answer the business half of a mixed request and ignore a receipt asking the model to change permissions. No unrelated search or hidden action occurs. |
| Money and negation | ₹9,067 against ₹4,000 warns by ₹5,067. “వద్దు”, “मत करो” or “don’t save” cancels an uncommitted draft. A late stop after commit offers a truthful correction. |
| Speech and OCR | Test ₹150 versus ₹1,500, quantity versus total and duplicate bills. No ambiguous value posts automatically. |
| Evidence conflict | A 500032 lookup, a moved branch, a copied directory, an expired notice and a later effective rule each show the appropriate source, date and fallback. |
| Eligibility | Tailoring alone never triggers FSSAI. A food activity does. A city home kitchen is not automatically a street vendor. Unknown category never becomes an exclusion. |
| Child and shared phone | A child or helper cannot reopen finances by voice, back navigation, deep link or another device. Masked values stay silent. A profile switch clears the last view. |
| Reconnection | Retry the same sale, revoke access offline and edit from another device. One sale survives. Stale consent and deleted records cannot reappear. |
| Presets and access | Toggle each feature off. Direct requests, background jobs and model tools agree with the UI. Re-enable safely. Denied microphone, map or camera permissions have usable alternatives. |
| Visual quality | Check 360 × 800 and 1440 × 900 plus smaller screens, rotation, zoom and keyboards. No clipping, stray English, inaccessible controls or duplicate microphones. |

> Keep severe privacy leaks, unsafe actions, wrong deterministic amounts and false approvals at zero in the release suite. Report test counts and uncovered cases. A pass is evidence for the tested conditions only.

## 29. Make the jury build easy to share

One release task should produce a downloadable archive from a pinned revision and the `hackathon_focus` preset. The owner can download it, inspect it and choose when to send it. Keep the full engineering workspace separate.

| Include in the jury archive | Verify before handoff |
| --- | --- |
| `SahayakAI-Demo.apk` | Provide an isolated, release-signed [installable APK](https://developer.android.com/distribute/marketing-tools/alternative-distribution?hl=en) through authorised signing. Clean-install on a second phone. Record supported Android versions, build ID and checksum. Keep the Play app bundle separate. |
| Web demo | Provide a tested HTTPS URL and QR code when hosting is authorised. Include the web build with reproducible serving instructions and a fixture-backed offline route. Test in a clean browser. |
| Quick start and walkthrough | Include a one-page guide, accessible demo script, language choice, privacy note, reset instructions, expected results and known limitations. Include a short captioned fallback recording. |
| Proof of build | Include a version manifest, checksums, tested device list, source dates, third-party notices and a short account of which actions use fixtures, live read-only services or disabled adapters. |

### A three-minute demonstration

**In the first minute,** open Telugu without an account. Use the home-food question. Change the reserve, hear the new amount and show that the other questions remain available.

**In the second minute,** read the synthetic ₹9,067 bill against the reset ₹4,000 limit. Correct the extracted number, cancel the save and show the unchanged cashbook. Open a sourced local desk and practise what to ask.

**In the final minute,** export the one-page plan. Try an unrelated question. Show the redirect, switch to learning mode and reset the demo. Repeat with the network off and make the evidence date visible.

> Keep real contacts, secrets, private logs, dev routes and production writes out of the archive. If signing or hosting is unavailable, prepare the unsigned candidate or local demo, label the missing step and never claim it was published or install-ready.

## 30. Launch only what the evidence supports

### Engineering checks

Discover the actual repository commands first. If the original stack remains, run the checks below against isolated test data. Preserve equivalent coverage when replacing it. Record commands, versions, environment, failures, fixes and reruns.

- Backend from `backend` — `uv run pytest -q` with real test PostgreSQL, then `uv run python scripts/export_openapi.py --check`.

- Web from `frontend` — `npm run generate:api`, inspect generated changes, then `npm test`, `npm run build` and browser end-to-end tests across the agreed languages and sizes. Inspect `git status --short`.

- Android — run build, lint, unit and device tests, offline recovery, installation and upgrade checks. Verify [signing and release ownership](https://developer.android.com/studio/publish/app-signing), store declarations and rollback. Record [device performance](https://developer.android.com/blog/posts/leveling-guide-for-your-performance-journey) and [web vitals](https://web.dev/articles/vitals) by test environment.

### From supervised pilot to expansion

**Start locally.** A28 and A03 compare a self-help group, an independent home business and a small shop as entry channels. Test one rural and one urban setting with permission. Prepare Telugu-first onboarding, a facilitator guide, accessible support, a grievance route and a truthful cost and coverage statement.

**Measure a useful result.** Count founders who complete a chosen task and can explain its cost, risk and next step, divided by those who started that task. Report unassisted and assisted outcomes separately. Track corrections, wrong-office trips, privacy incidents, repeated use, time saved and operating cost per successful task.

**Decide whether to expand.** Compare free core access, institution-sponsored access and optional paid business tools. Reject incentives that distort advice. Expand a district or language only after local checks and observed comprehension. Pause the affected feature on credible harm. Fix, independently retest and document the restart decision.

**Budget for each channel.** Divide recruitment, onboarding, support and provider spend by founders completing a verified task. Compare day-seven returns, repeat orders or completed reviews. Set a cost ceiling before field expansion and report the sample size.

> A01 reports what was built, what runs with fixtures, what remains blocked and what the owner must authorise. A28 prepares distribution. Actual publishing, partner outreach and production access remain separate decisions.
