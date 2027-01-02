import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoFounderProposalCard } from "./CoFounderProposalCard";
import type { CoFounderOfficeLocatorProposal } from "../api/client";
import { getTranslations } from "../i18n";

// Model malformed network JSON independently from its typed client representation.
type LocatorWirePatch = Partial<Omit<CoFounderOfficeLocatorProposal,"area_classification"|"candidate_only">> & {
  area_classification?: unknown;
  candidate_only?: unknown;
};

const scenarios: Array<{label:string, patch:LocatorWirePatch, classification:"unknown"|"metro"|"rural"}> = [
  {label:"no candidate flag",patch:{area_classification:"metro"},classification:"unknown"},
  {label:"no classification",patch:{candidate_only:false},classification:"unknown"},
  {label:"false as text is not confirmation",patch:{area_classification:"metro",candidate_only:"false"},classification:"unknown"},
  {label:"zero is not a boolean",patch:{area_classification:"metro",candidate_only:0},classification:"unknown"},
  {label:"unrecognized classification",patch:{area_classification:"urban",candidate_only:false},classification:"unknown"},
  {label:"null classification",patch:{area_classification:null,candidate_only:false},classification:"unknown"},
  {label:"legacy missing authority",patch:{},classification:"unknown"},
  {label:"postal-prefix compatibility fallback",patch:{source:"postal_prefix_fallback",area_classification:"unknown",candidate_only:true},classification:"unknown"},
  {label:"postal API, unconfirmed work area",patch:{source:"india_post_api",area_classification:"unknown",candidate_only:true},classification:"unknown"},
  {label:"rural classification supplied only as a hint",patch:{source:"india_post_api",area_classification:"rural_aspirational",area_type:"rural_aspirational",candidate_only:true},classification:"unknown"},
  {label:"non-curated contradiction cannot elevate",patch:{source:"india_post_api",area_classification:"metro",candidate_only:false},classification:"unknown"},
  {label:"curated but explicitly unknown",patch:{area_classification:"unknown",candidate_only:false},classification:"unknown"},
  {label:"curated contradiction",patch:{area_classification:"rural_aspirational",area_type:"metro",candidate_only:false},classification:"unknown"},
  {label:"curated metro classification retained",patch:{area_classification:"metro",candidate_only:false},classification:"metro"},
  {label:"curated rural classification retained",patch:{area_classification:"rural_aspirational",area_type:"rural_aspirational",candidate_only:false},classification:"rural"},
];
const text = {
  en:{unknown:"Work area not verified",metro:"Metro",rural:"Rural / aspirational district"},
  te:{unknown:"పని చేసే ప్రాంతం నిర్ధారించలేదు",metro:"నగరం",rural:"గ్రామీణ ప్రాంతం / ఆకాంక్షల జిల్లా"},
  hi:{unknown:"काम की जगह की पुष्टि नहीं हुई है",metro:"शहर",rural:"ग्रामीण क्षेत्र / आकांक्षी ज़िला"},
};

afterEach(cleanup);
describe("retained office locator source/area distinction",()=>{
  it.each((["en","te","hi"] as const).flatMap(language=>scenarios.map(s=>({language,...s}))))(
    "$language: $label",
    ({language,patch,classification})=>{
      const base:CoFounderOfficeLocatorProposal = {
        pincode:"500020",locality:"Example place",district:"Example district",state:"Example state",
        source:"curated_verified",area_type:"metro",gst_threshold_note:"",area_guidance:"Confirm the work address before travel.",
        catchment_disambiguation_required:true,catchment_boundary_note:"Confirm ward and district separately.",
        offices:[{office_type:"dic",role_label:"DIC",name:"Example industrial office",address:"Example office address",phone:"",google_maps_url:"https://www.google.com/maps/search/?api=1&query=Example",portal_url:"https://example.gov.in/",purpose_match:"Ask about your work area."}],
        official_portals:[],documents_to_carry:[],counter_script:"",
      };
      const loc = {...base,...patch} as unknown as CoFounderOfficeLocatorProposal;
      const actions={onApproveBusiness:vi.fn(),onApproveProfit:vi.fn(),onApproveMoney:vi.fn(),onCancel:vi.fn(),onOpenBillScanner:vi.fn(),onOpenMyBusiness:vi.fn(),onQuickReply:vi.fn()};
      const proposal={proposal_id:"office",intent:"locate_office" as const,can_approve:false,title:"Find offices",summary:"Confirm address",office_locator:loc};
      const before=JSON.stringify(proposal);
      const element=(hideAmounts:boolean)=><CoFounderProposalCard proposal={proposal} t={getTranslations(language)} language={language} status="pending" hideAmounts={hideAmounts} {...actions}/>;
      const view=render(element(false));
      const badge=screen.getByTestId("locator-area-badge");
      expect(badge).toHaveTextContent(text[language][classification]);
      if(classification==="unknown") expect(badge).not.toHaveClass("bg-primarySoft","text-primary");
      else expect(badge).toHaveClass("bg-primarySoft","text-primary");
      const card=within(screen.getByTestId("proposal-card-locate_office"));
      expect(card.getByText("Example industrial office")).toBeVisible();
      expect(card.getByText("Example office address")).toBeVisible();
      expect(card.getByTestId("catchment-disambiguation-notice")).toBeVisible();
      expect(card.getAllByRole("link").map(a=>a.getAttribute("href"))).toEqual([loc.offices[0]!.google_maps_url,loc.offices[0]!.portal_url]);
      expect(card.queryByTestId("proposal-approve-btn")).toBeNull();
      expect(Object.values(actions).every(a=>a.mock.calls.length===0)).toBe(true);
      view.rerender(element(true));expect(screen.queryByTestId("locator-area-badge")).toBeNull();
      view.rerender(element(false));expect(screen.getByTestId("locator-area-badge")).toHaveTextContent(text[language][classification]);
      expect(JSON.stringify(proposal)).toBe(before);
    },
  );
});
