import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {OwnerPlannerSavedCaseActions,type SavedCaseSummary,type ManagementReceipt} from "./OwnerPlannerSavedCaseActions";
afterEach(cleanup);
const summary:SavedCaseSummary={ventureId:"case1",ventureRevision:3,planRevision:2,chosenModelTitle:"Home cloud kitchen",nextTaskTitle:"Check Zomato address",stale:false,managementTransitioned:false};
const base={locale:"en" as const,state:"ready" as const,summary,receipt:null,pending:false,current:()=>true,refresh:vi.fn(),resume:vi.fn(),transition:vi.fn(),openRoute:vi.fn()};
it("shows current saved plan, and only explicit reviewed confirmation can request transition",()=>{
 const transition=vi.fn();render(<OwnerPlannerSavedCaseActions {...base} transition={transition}/>);
 expect(screen.getByTestId("owner-planner-saved-case")).toHaveTextContent("Check Zomato address");
 fireEvent.click(screen.getByTestId("owner-planner-transition-open"));
 expect(screen.getByTestId("owner-planner-transition-send")).toBeDisabled();expect(transition).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("owner-planner-transition-confirm"));
 fireEvent.click(screen.getByTestId("owner-planner-transition-send"));expect(transition).toHaveBeenCalledOnce();
});
it("stale business record permits explicit resume but never transition",()=>{
 const resume=vi.fn();render(<OwnerPlannerSavedCaseActions {...base} summary={{...summary,stale:true}} resume={resume}/>);
 expect(screen.getByTestId("owner-planner-saved-stale")).toBeVisible();expect(screen.queryByTestId("owner-planner-transition-open")).toBeNull();
 expect(screen.getByTestId("owner-planner-saved-case")).not.toHaveTextContent("Check Zomato address");
 fireEvent.click(screen.getByTestId("owner-planner-resume"));expect(resume).toHaveBeenCalledOnce();
});
it("displays admitted exact case receipt, does not open any tool automatically",()=>{
 const receipt:ManagementReceipt={ventureId:summary.ventureId,ventureRevision:summary.ventureRevision,alreadyTransitioned:false,confirmedFacts:["No loan"],availableRoutes:[{key:"orders",label:"Orders and payments",actionable:true}],financialRecordsCreated:0};
 const openRoute=vi.fn(),{rerender}=render(<OwnerPlannerSavedCaseActions {...base} receipt={receipt} openRoute={openRoute}/>);
 expect(screen.getByTestId("owner-planner-management-receipt")).toHaveTextContent("No financial records were created.");expect(screen.getByTestId("owner-planner-management-receipt")).toHaveTextContent("No loan");expect(openRoute).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Orders and payments"}));expect(openRoute).toHaveBeenCalledWith("orders");
 rerender(<OwnerPlannerSavedCaseActions {...base} receipt={{...receipt,ventureRevision:4}} openRoute={openRoute}/>);expect(screen.queryByTestId("owner-planner-management-receipt")).toBeNull();
});
it("retirement blocks stale events and held response permits manual refresh only",()=>{
 const transition=vi.fn(),refresh=vi.fn(),{rerender}=render(<OwnerPlannerSavedCaseActions {...base} transition={transition} refresh={refresh}/>);
 fireEvent.click(screen.getByTestId("owner-planner-transition-open"));fireEvent.click(screen.getByTestId("owner-planner-transition-confirm"));rerender(<OwnerPlannerSavedCaseActions {...base} current={()=>false} transition={transition} refresh={refresh}/>);
 fireEvent.click(screen.getByTestId("owner-planner-transition-send"));expect(transition).not.toHaveBeenCalled();
 rerender(<OwnerPlannerSavedCaseActions {...base} state="held" summary={null} transition={transition} refresh={refresh}/>);expect(screen.queryByTestId("owner-planner-transition-send")).toBeNull();fireEvent.click(screen.getByRole("button",{name:"Refresh saved plan"}));expect(refresh).toHaveBeenCalledOnce();
});
