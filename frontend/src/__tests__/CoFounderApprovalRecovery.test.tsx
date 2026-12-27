import { useState } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiClient, ApiError, type CoFounderApplyRequest, type CoFounderApplyResponse, type CoFounderMoneyDraftProposal } from "../api/client";
import { approveVenture, approvePricing, approveLedgerRow, EMPTY_COFOUNDER_STATE, loadCoFounderState, mergeCoFounderTurnContext, saveCoFounderState, type ApprovedBusinessPlan } from "../app/coFounderStore";
import { CoFounderWorkspace, type CoFounderTurnEntry } from "../screens/CoFounderWorkspace";
import { getTranslations } from "../i18n";

const noop=()=>{};
const draft=(id:string, type:"sale"|"expense", amount:string):CoFounderMoneyDraftProposal=>({
  action_id:id,action_type:type,amount_inr:amount,item:type==="sale"?"Lemon juice":"Paper cups",
  localized_action_label:type,note:"",counterparty_label:"",capital_reserve_warning:false,
  over_limit_by_inr:"0",expected_record_version:1,preview_hash:"a".repeat(64),expires_at:"2100-01-01T00:00:00Z",
});
function turn():CoFounderTurnEntry {
  return {userText:"Two entries",status:"pending",turn:{turn_id:"turn_2",assistant_reply:"Review each entry",spoken_reply:"Review each entry",
    language_code:"en",intent:"record_money",workflow_stage:"S5_DAILY_RUN",completed_stages:[],transcript:"",provider:"fixture",
    resolved_area_type:"metro",proposal:{proposal_id:"prop_1",title:"Review",summary:"Check this entry",can_approve:true,intent:"record_money",
    money_drafts:[draft("first","sale","100.00"),draft("second","expense","120.00")]}}};
}
const ok=(body:CoFounderApplyRequest):CoFounderApplyResponse=>({applied:true,apply_type:"money_entry",persisted_remotely:true,
  message:"Saved",transaction_id:"txn-"+body.money_entry!.action_id,capital_reserve_warning:false,over_limit_by_inr:"0",
  money_receipt:{operation_id:body.money_entry!.operation_id,action_type:body.money_entry!.action_type,amount_inr:String(body.money_entry!.amount_inr)}});
function Harness({ masked=false, owner="test-a" }: {masked?:boolean;owner?:string}){
  const [turns,setTurns]=useState([turn()]);
  const [saved,setSaved]=useState(()=>loadCoFounderState(owner));
  return <CoFounderWorkspace t={getTranslations("en")} language="en" silentMode slowVoice={false} hideAmounts={masked} authToken="synthetic-token"
    practiceMode={false} authenticated businessCategory="food" offeringName="Juice" dailyHours={4} capitalFirewall={null} fallbackBusinessLimitInr={0}
    fallbackHouseholdReserveInr={0} savedState={saved} turns={turns} onTurnsChange={setTurns} onBusinessApproved={noop} onProfitApproved={noop}
    onMoneyApproved={(entry,venture)=>setSaved(prev=>{const next=approveLedgerRow(prev,entry,venture,false);saveCoFounderState(next,owner);return next;})}
    onSchemesChecked={noop} onOpenAuth={noop} onOpenBillScanner={noop} onOpenMyBusiness={noop} onCaptionUpdate={noop}/>;
}
const cards=()=>screen.getAllByTestId("proposal-card-record_money");
const approve=(i:number)=>fireEvent.click(within(cards()[i]!).getByTestId("proposal-approve-btn"));
const member="test-a";
afterEach(()=>vi.restoreAllMocks());

describe("compound ledger approval",()=>{
  it("edits the second draft alone; a double click posts one bound revision; the untouched first can be independently approved",async()=>{
    const post=vi.spyOn(apiClient,"coFounderApply").mockImplementation(async body=>ok(body));
    const preview=vi.spyOn(apiClient,"previewAction").mockResolvedValue({preview_hash:"b".repeat(64),expires_at:"2100-01-02T00:00:00Z"} as Awaited<ReturnType<typeof apiClient.previewAction>>);
    render(<Harness/>);expect(cards()).toHaveLength(2);
    fireEvent.click(within(cards()[1]!).getByTestId("proposal-edit-toggle"));
    fireEvent.change(within(cards()[1]!).getByTestId("proposal-edit-amount"),{target:{value:"123.25"}});
    approve(1);approve(1);
    await waitFor(()=>expect(screen.getAllByTestId("proposal-saved-badge")).toHaveLength(1));
    expect(preview.mock.calls[0]![0]).toMatchObject({action_id:"second",amount_inr:"123.25",action_type:"expense"});
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0].money_entry).toMatchObject({action_id:"second",operation_id:"cofounder-turn_2-second",amount_inr:"123.25",preview_hash:"b".repeat(64)});
    expect(within(cards()[0]!).getByTestId("proposal-approve-btn")).toBeEnabled();
    expect(loadCoFounderState(member).completedStages).toEqual([]);
    approve(0);await waitFor(()=>expect(screen.getAllByTestId("proposal-saved-badge")).toHaveLength(2));
    expect(post.mock.calls[1]![0].money_entry).toMatchObject({operation_id:"cofounder-turn_2-first",amount_inr:"100.00",preview_hash:"a".repeat(64)});
    expect(loadCoFounderState(member).entries.map(r=>[r.actionType,r.amountInr])).toEqual([["sale",100],["expense",123.25]]);
    expect(loadCoFounderState(member).entries).toHaveLength(2);
    expect(loadCoFounderState(member).milestoneEvidence).toEqual({}); // Standalone receipt, not a named venture’s first customer.
  });
  it("keeps an ambiguous save isolated; no POST retry until read verifies absence, then reuses the original operation key",async()=>{
    const post=vi.spyOn(apiClient,"coFounderApply").mockRejectedValueOnce(new Error("timeout")).mockImplementation(async body=>ok(body));
    const read=vi.spyOn(apiClient,"getOperationStatus").mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce(new ApiError("absent",404));
    render(<Harness/>);approve(0);await screen.findByTestId("proposal-save-unknown");
    expect(cards()).toHaveLength(1);expect(within(cards()[0]!).getByText("Paper cups")).toBeVisible();
    const verify=()=>fireEvent.click(screen.getByRole("button",{name:"Check save status"}));
    verify();await waitFor(()=>expect(read).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("proposal-save-unknown")).toBeVisible();expect(post).toHaveBeenCalledTimes(1);
    verify();await waitFor(()=>expect(cards()).toHaveLength(2));
    expect(loadCoFounderState(member).entries).toHaveLength(0);approve(0);
    await screen.findByTestId("proposal-saved-badge");
    expect(post.mock.calls.map(([b])=>b.money_entry?.operation_id)).toEqual(["cofounder-turn_2-first","cofounder-turn_2-first"]);
    expect(loadCoFounderState(member).entries).toHaveLength(1);
  });
  it.each(["missing receipt","wrong row","wrong amount","account downgraded"])("does not trust %s, does not leak masked amounts and reconciles a committed canonical receipt without replay",async mode=>{
    const post=vi.spyOn(apiClient,"coFounderApply").mockImplementation(async b=>{
      const r=ok(b);
      if(mode==="missing receipt")r.money_receipt=null;
      if(mode==="wrong row")r.money_receipt!.operation_id="cofounder-turn_2-first";
      if(mode==="wrong amount")r.money_receipt!.amount_inr="1200.00";
      if(mode==="account downgraded")r.persisted_remotely=false;
      return r;
    });
    const read=vi.spyOn(apiClient,"getOperationStatus").mockResolvedValue({operation_id:"cofounder-turn_2-second",transaction_id:"tx-two",status:"committed",action_type:"expense",amount_inr:"120.00"});
    const ui=render(<Harness/>);approve(1);await screen.findByTestId("proposal-save-unknown");
    expect(loadCoFounderState(member).entries).toHaveLength(0);expect(screen.queryByTestId("proposal-saved-badge")).toBeNull();
    ui.rerender(<Harness masked/>);expect(screen.queryByText(/Paper cups|120\.00|Lemon juice/)).toBeNull();
    expect(screen.queryByRole("button",{name:"Check save status"})).toBeNull();
    ui.rerender(<Harness/>);fireEvent.click(screen.getByRole("button",{name:"Check save status"}));
    await screen.findByTestId("proposal-saved-badge");expect(post).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]!.slice(0,2)).toEqual(["cofounder-turn_2-second","synthetic-token"]);
    expect(loadCoFounderState(member).entries[0]).toMatchObject({id:"tx-two",actionType:"expense",amountInr:120,persistedRemotely:true});
    expect(within(cards()[0]!).getByTestId("proposal-approve-btn")).toBeEnabled();
  });
});

describe("evidence-backed milestones",()=>{
  const plan:ApprovedBusinessPlan={businessCategory:"food",offeringName:"Juice",unitLabel:"glass",startupCostInr:10,totalSavingsInr:1000,householdReserveInr:900,businessLimitInr:100,
    expectedDailyProfitMinInr:0,expectedDailyProfitMaxInr:0,firstThreeSteps:[],schemes:[],approvedAt:"2030-01-01T00:00:00.000Z"};
  const row={id:"tx",actionType:"sale" as const,localizedActionLabel:"Sale",amountInr:100,item:"glass",note:"",persistedRemotely:true,approvedAt:"2030-01-02"};
  it("preserves explicitly confirmed facts through empty and preview-only follow-ups and a store reload; no leakage across owners, practices or ventures",()=>{
    const t=turn().turn;
    expect(mergeCoFounderTurnContext(EMPTY_COFOUNDER_STATE,{...t,completed_stages:["S1_IDEA_SETUP","S4_PAPERWORK_OFFICE"]}).completedStages).toEqual([]);
    const setup=approveVenture(EMPTY_COFOUNDER_STATE,plan,"remote",false);
    const priced=approvePricing(setup,{id:"p",businessTitle:"Juice",scenarioName:"Pricing",sellingPriceInr:20,unitCostInr:10,unitsPerDay:2,actualProfitInr:20,approvedAt:plan.approvedAt},"device",plan.approvedAt,false);
    const confirmed=approveLedgerRow(priced,row,plan.approvedAt,false);
    saveCoFounderState(mergeCoFounderTurnContext(confirmed,{...t,completed_stages:[]}),member);
    expect(loadCoFounderState(member).milestoneEvidence).toEqual({S1_IDEA_SETUP:"remote",S2_PRICING_FEES:"device",S3_GET_CUSTOMERS:"remote"});
    expect(loadCoFounderState(member).completedStages).toEqual(["S1_IDEA_SETUP","S2_PRICING_FEES","S3_GET_CUSTOMERS"]);
    expect(loadCoFounderState("other").completedStages).toEqual([]);expect(loadCoFounderState("@practice:"+member).completedStages).toEqual([]);
    const practice=approveLedgerRow(approveVenture(EMPTY_COFOUNDER_STATE,plan,"device",true),{...row,persistedRemotely:false},plan.approvedAt,true);
    saveCoFounderState(practice,"@practice:"+member);
    const reopenedPractice=loadCoFounderState("@practice:"+member);
    expect(reopenedPractice.completedStages).toEqual([]);expect(reopenedPractice.entries).toEqual([]);expect(reopenedPractice.approvedPlan).toBeNull();
    const switched=approveVenture(confirmed,{...plan,offeringName:"Tailoring",approvedAt:"2030-02-01T00:00:00.000Z"},"device",false);
    expect(approveLedgerRow(switched,row,plan.approvedAt,false).milestoneEvidence).toEqual({S1_IDEA_SETUP:"device"});
    expect(approveLedgerRow(setup,{...row,persistedRemotely:false},plan.approvedAt,false).milestoneEvidence?.S3_GET_CUSTOMERS).toBe("device");
  });
  it("never migrates old ticks that did not retain approval provenance",()=>{
    window.localStorage.setItem("sahayak_cofounder_state:"+member, JSON.stringify({...EMPTY_COFOUNDER_STATE,completedStages:["S1_IDEA_SETUP","S4_PAPERWORK_OFFICE"]}));
    expect(loadCoFounderState(member).completedStages).toEqual([]);
  });
});
