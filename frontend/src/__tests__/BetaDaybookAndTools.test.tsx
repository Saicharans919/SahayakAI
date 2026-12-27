import {cleanup,fireEvent,render,screen,within} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {getTranslations} from "../i18n";
import {getDaybookCopy} from "../i18n/daybookCopy";
import {TOOL_TEXT} from "../components/founder-tools/text";
import {FounderTools} from "../components/FounderTools";
import {CoFounderProposalCard} from "../components/CoFounderProposalCard";
import {apiClient} from "../api/client";
import cards from "../i18n/beta-cards.json";
import gst from "../i18n/beta-gst.json";
import fssai from "../i18n/beta-fssai.json";
const denied=()=>{throw Error("unexpected action");};
const scripts={kn:/\p{Script=Kannada}/u,ta:/\p{Script=Tamil}/u,ml:/\p{Script=Malayalam}/u};
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it.each(["kn","ta","ml"] as const)("%s daybook and tools use complete local labels, but existing service requests are not upgraded to an unsupported language",async(lang)=>{
  const script=scripts[lang],day=getDaybookCopy(lang);expect(Object.keys(day).sort()).toEqual(Object.keys(getDaybookCopy("en")).sort());
  for(const [k,v] of Object.entries(day)){for(const text of (Array.isArray(v)?v:[v]))expect(text,k).toMatch(script);if(Array.isArray(v))expect(v.length).toBe((getDaybookCopy("en")[k as keyof typeof day] as string[]).length);}
  expect(Object.keys(TOOL_TEXT[lang]).sort()).toEqual(Object.keys(TOOL_TEXT.en).sort());
  for(const text of [...Object.values(TOOL_TEXT[lang]),...Object.values(cards[lang]),...Object.values(gst[lang]),...Object.values(fssai[lang])])expect(text).toMatch(script);
  const mock=vi.spyOn(apiClient,"coFounderRehearse").mockResolvedValue({prompt:"Synthetic English service reply",coaching_tip:"Synthetic tip",anti_scam_tip:"Synthetic caution",role:"bank",step:1,next_step:2} as never);
  const {unmount}=render(<FounderTools language={lang} hideAmounts={false} onPrompt={denied}/>);expect(screen.getByText(TOOL_TEXT[lang].title).closest("section")).toHaveAttribute("lang",lang);
  expect(screen.getByText(TOOL_TEXT[lang].english)).toBeVisible();expect(mock).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:TOOL_TEXT[lang].rehearse}));fireEvent.click(screen.getByRole("button",{name:TOOL_TEXT[lang].bank}));
  expect(mock).toHaveBeenCalledWith(expect.objectContaining({language_code:"en"}),undefined,expect.any(AbortSignal));unmount();
  render(<CoFounderProposalCard language={lang} t={getTranslations(lang)} hideAmounts={false} status="pending" proposal={{intent:"check_schemes",title:"Synthetic",summary:"",can_approve:false,schemes:["GST_TRIAGE_CGST","FSSAI_REG_2026"].map(rule_code=>({rule_code,scheme_name:rule_code,outcome:"applicable",matched_tier:null,summary:"Unsafe old claim",next_step:"Do not display",source_url:null}))} as never}
   onApproveBusiness={denied} onApproveProfit={denied} onApproveMoney={denied} onCancel={denied} onOpenBillScanner={denied} onOpenMyBusiness={denied} onQuickReply={denied}/>);
  const panel=screen.getByTestId("proposal-card-check_schemes");expect(within(panel).getByText(gst[lang].summary)).toBeVisible();expect(within(panel).getByText(fssai[lang].summary)).toBeVisible();expect(panel).not.toHaveTextContent("Unsafe old claim");
});
