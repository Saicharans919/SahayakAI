import type { ComponentProps } from "react";
import {cleanup, fireEvent, render, screen, within} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CoFounderBusinessOption, CoFounderProposal, CoFounderSchemeMatch } from "../api/client";
import {EMPTY_COFOUNDER_STATE} from "../app/coFounderStore";
import {CoFounderWorkspace, coFounderHistory, type CoFounderTurnEntry} from "../screens/CoFounderWorkspace";
import {getTranslations, type Language} from "../i18n";
import {audioController} from "../voice/audioController";
import {CoFounderProposalCard} from "./CoFounderProposalCard";
import {retainedBusinessNarrative,retainedPolicyCopy} from "../features/cofounder_context/retainedPolicyView";

const langs = ["en", "te", "hi"] as const;
const privateClaim = "LEGACY_GRANT pay a fee and apply for MUDRA now";
const row: CoFounderSchemeMatch = {rule_code:"PMEGP_KVIC_STATUS",scheme_name:privateClaim,outcome:"applicable",matched_tier:privateClaim,summary:privateClaim,next_step:privateClaim,source_url:"https://test.gov.in/"};
const base: CoFounderProposal = {proposal_id:"scheme",intent:"check_schemes",title:privateClaim,summary:privateClaim,schemes:[row],can_approve:true};
const noop = () => {};
function entry(p = base): CoFounderTurnEntry {
  return {userText:"Paper example",status:"pending",turn:{turn_id:"synthetic-turn",assistant_reply:privateClaim,spoken_reply:privateClaim,next_suggestions:[privateClaim],language_code:"en",resolved_area_type:"metro",intent:p.intent,workflow_stage:"S1_IDEA_SETUP",completed_stages:[],transcript:"",provider:"fixture",proposal:p}} as CoFounderTurnEntry;
}
function workspace(item:CoFounderTurnEntry, language: Language, props: Partial<ComponentProps<typeof CoFounderWorkspace>> = {}) {
  return <CoFounderWorkspace language={language} t={getTranslations(language)} silentMode slowVoice={false} hideAmounts={false} authToken={null} authenticated={false} practiceMode={true}
    businessCategory="custom" offeringName="" dailyHours={null} capitalFirewall={null} fallbackBusinessLimitInr={0} fallbackHouseholdReserveInr={0} savedState={EMPTY_COFOUNDER_STATE} turns={[item]} onTurnsChange={noop} onBusinessApproved={noop} onProfitApproved={noop} onMoneyApproved={noop} onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop} {...props}/>;
}
function card(p:CoFounderProposal, language:Language, quick=vi.fn()) {
  return render(<CoFounderProposalCard proposal={p} language={language} t={getTranslations(language)} hideAmounts={false} status="pending"
    onApproveBusiness={vi.fn()} onApproveProfit={vi.fn()} onApproveMoney={vi.fn()} onCancel={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onQuickReply={quick}/>);
}
afterEach(()=>{cleanup();vi.restoreAllMocks();});
describe("retained rows and containing transcript are not a source of current policy",()=>{
  it.each(langs)("cleans card, envelope, next chip, listening, assistant history and mixed-turn titles in %s", language=>{
    const listen=vi.spyOn(audioController,"playServerTts").mockResolvedValue({spoke:false,text:"",provider:"fixture"});
    const caption=vi.fn();
    const old=entry(); old.extraProposals=[{...base,proposal_id:"extra"}];
    old.officialResources=[{record_id:"reviewed_synthetic",title:"Source directory",source_label:"Official portal",source_url:"https://sample.gov.in/guide",locale:"en"}];
    const prior=JSON.stringify(old);
    const mount=render(workspace(old,language,{onCaptionUpdate:caption}));
    const article=screen.getByTestId("cofounder-assistant-reply").closest("article")!;
    const reply=screen.getByTestId("cofounder-assistant-reply").textContent!;
    expect(article).not.toHaveTextContent(privateClaim);
    expect(reply).toMatch(language==="en"?/haven’t confirmed/:language==="te"?/నిర్ధారించలేదు/:/पुष्टि नहीं/);
    expect(within(article).queryByTestId("proposal-approve-btn")).toBeNull();
    expect(screen.queryByTestId("next-suggestion-0")).toBeNull();
    const source=article.querySelector('a[href="https://sample.gov.in/guide"]');
    expect(source).toHaveTextContent("Source directory"); // Separate informational resource, not an individual ruling.
    fireEvent.click(within(article).getByRole("button",{name:getTranslations(language).repeatAudio}));
    expect(caption).toHaveBeenCalledWith(reply);
    expect(listen).toHaveBeenCalledWith(reply,expect.any(Object));
    expect(coFounderHistory([old])).toEqual([{role:"user",text:"Paper example"}]);
    mount.rerender(workspace({...old,example:true},language));
    expect(screen.getAllByTestId("cofounder-example-result").length).toBe(2);
    expect(document.body).not.toHaveTextContent(privateClaim);
    expect(JSON.stringify(old)).toBe(prior);
  });
  it.each(langs)("keeps unrelated playbook pricing, marketing and first steps, not inherited compliance text, in %s", language=>{
    const quick=vi.fn();
    card({...base,intent:"business_playbook_guide",playbook_guide:{business_key:"synthetic_business",business_title:"Repair",fee_tiers:[],estimated_monthly_profit_inr:"0",customer_acquisition_steps:["Ask one local buyer"],marketing_script:"Repair pitch",compliance_notes:[privateClaim],quick_actions:[]}},language,quick);
    expect(screen.getByText("Repair")).toBeVisible();expect(screen.getByText("Ask one local buyer")).toBeVisible();expect(screen.getByText("Repair pitch")).toBeVisible();
    expect(document.body).not.toHaveTextContent(privateClaim);
    fireEvent.click(screen.getByRole("button",{name:language==="en"?"Prepare my PDF":language==="te"?"నా పత్రం తయారు చేయండి":"मेरा दस्तावेज़ तैयार करें"}));
    expect(quick).toHaveBeenCalledOnce();expect(quick.mock.calls[0]![0]).not.toMatch(/loan|రుణం|लोन|ऋण/i);
  });
  it.each(langs)("only exact FSSAI not_applicable plus explicit null tier reports a category check in %s",language=>{
    const heading={en:"Reported category only",te:"చెప్పిన పని వర్గానికి మాత్రమే",hi:"केवल बताई गई काम की श्रेणी"}[language];
    const fssai={...row,rule_code:"FSSAI_REG_2026",outcome:"not_applicable" as const,matched_tier:null};
    const p={...base,schemes:[fssai]};
    card(p,language);
    expect(screen.getByText(heading)).toBeVisible();expect(document.body).not.toHaveTextContent(privateClaim);
    for(const matched_tier of [undefined, "", privateClaim]){
      cleanup(); card({...p,schemes:[{...fssai,matched_tier}]},language);
      expect(screen.queryByText(heading)).toBeNull();expect(screen.getByText(/FoSCoS/)).toBeVisible();
    }
  });
  it.each(langs)("does not reprint a legacy GST locator threshold while preserving office referrals in %s",language=>{
    const p: CoFounderProposal = {...base,intent:"locate_office",office_locator:{
      locality:"Example area",district:"Example district",state:"Example state",pincode:"500020",source:"curated_verified",
      gst_threshold_note:privateClaim,area_type:"metro",area_guidance:"Ask which office covers your worksite.",
      offices:[],documents_to_carry:[],counter_script:"",official_portals:[],
    }};
    const old=entry(p);
    render(workspace(old,language));
    expect(screen.getByText("Ask which office covers your worksite.")).toBeVisible();
    expect(document.body).not.toHaveTextContent(privateClaim);
    expect(screen.getByText(/GST/)).toBeVisible();
  });
  it("does not replace unrelated mixed-turn proposal content or founder speech with stock policy text",()=>{
    const old=entry({...base,intent:"clarify",title:"Tell me about your tools",summary:"Which tool do you own?",schemes:[],can_approve:false});
    old.extraProposals=[base];
    render(workspace(old,"en"));
    expect(screen.getByText("Tell me about your tools")).toBeVisible();expect(screen.getByText("Paper example")).toBeVisible();expect(document.body).not.toHaveTextContent(privateClaim);
  });
});


it.each(langs)("keeps the intact business-check sentence of a mixed tea-stall response, with a separate warning and no raw policy claim in %s",language=>{
 const actual={en:"Ask nearby customers what tea they prefer in the morning.",te:"ముందు దగ్గరలో ఉన్న కొనేవారిని ఏ టీ ఇష్టమో అడగండి.",hi:"पहले पास के ग्राहकों से पूछें कि उन्हें कैसी चाय पसंद है।"}[language];
 const title={en:"Home tea preparation and nearby customer testing",te:"ఇంట్లో టీ తయారీ, దగ్గరలో కొనేవారి ఆసక్తి చూడటం",hi:"घर पर चाय बनाना और पास के ग्राहकों की पसंद जाँचना"}[language];
 const option:CoFounderBusinessOption={option_id:"tea",title,why_it_fits:actual,business_category:"food",economic_archetype:"make_to_order",unit_label:"cup",startup_cost_inr:"0",expected_daily_profit_min_inr:"0",expected_daily_profit_max_inr:"0",recommended_business_budget_inr:"0",recommended_home_reserve_inr:"0",recommended_total_savings_inr:"0",suggested_daily_units:1,suggested_price_inr:"1",suggested_unit_cost_inr:"1",first_three_steps:[actual],schemes:[row]};
 const p={...base,intent:"explore_business",title,summary:privateClaim,business_options:[option],schemes:[],can_approve:false} as CoFounderProposal;
 const item=entry(p);item.turn={...item.turn,language_code:language,assistant_reply:actual+" "+privateClaim+".",spoken_reply:privateClaim};
 const listen=vi.spyOn(audioController,"playServerTts").mockResolvedValue({spoke:false,text:"",provider:"fixture"});const caption=vi.fn();
 render(workspace(item,language,{onCaptionUpdate:caption}));
 expect(screen.getByTestId("cofounder-assistant-reply")).toHaveTextContent(actual);
 const warning=screen.getByTestId("cofounder-policy-warning").textContent!;
 expect(warning).toMatch(language==="en"?/haven’t confirmed/:language==="te"?/నిర్ధారించలేదు/:/पुष्टि नहीं/);
 expect(screen.getByTestId("proposal-option-0")).toHaveTextContent(title);expect(document.body).not.toHaveTextContent(privateClaim);
 const article=screen.getByTestId("cofounder-assistant-reply").closest("article")!;expect(article.textContent?.split(retainedPolicyCopy(language).summary).length).toBe(2);expect(article.textContent?.split(retainedPolicyCopy(language).next).length).toBe(2);expect(within(article).getByText("PMEGP")).toBeVisible();expect(screen.queryByTestId("next-suggestion-0")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:getTranslations(language).repeatAudio}));expect(listen).toHaveBeenCalledWith(actual+" "+warning,expect.any(Object));expect(caption).toHaveBeenCalledWith(actual+" "+warning);
 expect(coFounderHistory([item])).toEqual([{role:"user",text:"Paper example"},{role:"assistant",text:actual,intent:"explore_business",stage:"S1_IDEA_SETUP"}]);
});


it.each([
 "Consider a tea business that could earn ₹5000 daily.",
 "Check the tea business where demand is guaranteed.",
 "Check your tea business for sarkari yojana.",
 "Ask buyers which business has appu manjoori.",
 "మీ టీ వ్యాపారంలో లాభం తప్పకుండా వస్తుందో చూడండి.",
 "चाय के कारोबार में पक्की कमाई के बारे में सोचें।",
 "Ask customers and pay for a new tea stall.",
])("holds unsupported claims even with a business-check cue: %s",claim=>{
 const p={...base,intent:"clarify",title:"Business question",summary:"Check with a buyer",schemes:[],can_approve:false} as CoFounderProposal;
 const item=entry(p);item.extraProposals=[base];item.turn={...item.turn,assistant_reply:claim,spoken_reply:claim};
 expect(retainedBusinessNarrative(item.turn,item.extraProposals)).toBeNull();
 expect(coFounderHistory([item])).toEqual([{role:"user",text:"Paper example"}]);
});

it("keeps a standalone no-spend buyer check, not its following purchase directive",()=>{
 const p={...base,intent:"clarify",title:"Business question",summary:"Check with a buyer",schemes:[],can_approve:false} as CoFounderProposal;
 const item=entry(p);item.extraProposals=[base];item.turn={...item.turn,assistant_reply:"Ask nearby buyers about tea before you spend. Check the market and buy a cart."};
 expect(retainedBusinessNarrative(item.turn,item.extraProposals)).toBe("Ask nearby buyers about tea before you spend.");
});


it("retains the complete Telugu cost-check sentence with natural asking inflection and no unsafe sibling",()=>{
 const cost="పాలు, టీ పొడి, చక్కెర, ఇంధనం, కప్పుల ధరలు అడిగి రాయండి.";
 const policy="టీ వ్యాపారం కోసం ప్రభుత్వ పథకం గురించి అడిగి రాయండి.";
 const promise="టీ అమ్మితే ఖచ్చితంగా ₹500 లాభం వస్తుందో అడిగి రాయండి.";
 const spend="టీ కోసం కప్పులు కొనండి, ధరలు అడిగి రాయండి.";
 const p={...base,intent:"business_playbook_guide",playbook_guide:{business_key:"tea",business_title:"టీ అమ్మకం",fee_tiers:[],estimated_monthly_profit_inr:"0",customer_acquisition_steps:[],marketing_script:"",compliance_notes:[privateClaim],quick_actions:[]}} as CoFounderProposal;
 const item=entry(p);item.turn={...item.turn,language_code:"te",assistant_reply:[cost,policy,promise,spend].join(" "),spoken_reply:policy};
 expect(retainedBusinessNarrative(item.turn)).toBe(cost);
 for(const unsafe of [policy,promise,spend])expect(retainedBusinessNarrative({...item.turn,assistant_reply:unsafe})).toBeNull();
 const listen=vi.spyOn(audioController,"playServerTts").mockResolvedValue({spoke:false,text:"",provider:"fixture"});
 render(workspace(item,"te"));
 expect(screen.getByTestId("cofounder-assistant-reply")).toHaveTextContent(cost);
 const warning=screen.getByTestId("cofounder-policy-warning").textContent!;
 for(const unsafe of [policy,promise,spend])expect(document.body).not.toHaveTextContent(unsafe);
 fireEvent.click(screen.getByRole("button",{name:getTranslations("te").repeatAudio}));
 expect(listen).toHaveBeenCalledWith(cost+" "+warning,expect.any(Object));
 expect(coFounderHistory([item])).toEqual([{role:"user",text:"Paper example"},{role:"assistant",text:cost,intent:"business_playbook_guide",stage:"S1_IDEA_SETUP"}]);
});
