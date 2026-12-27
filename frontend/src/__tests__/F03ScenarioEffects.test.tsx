import {cleanup,render,screen} from "@testing-library/react";
import {afterEach,expect,it} from "vitest";
import {ScenarioEffectNotice} from "../features/f03_money/ScenarioEffectNotice";
import type {WhatIfPreviewResponse,WhatIfRequest} from "../api/client";
import type {Language} from "../i18n";
const body={cancelled_orders:2,ingredients_already_purchased:true,recoverable_ingredient_value_inr:"8.25",proposed_monthly_emi_inr:"120.75"} as WhatIfRequest;
const result={committed_cancellation_loss_inr:"3.60",high_debt_risk:false} as WhatIfPreviewResponse;
afterEach(cleanup);
it.each(["en","hi","te","kn","ta","ml"] as Language[])("%s distinguishes authored recovery, returned loss and monthly repayment without recomputing cash",language=>{
 const ui=render(<ScenarioEffectNotice language={language} body={body} result={result} archetype="service_time"/>);
 const panes=()=>Array.from(screen.getByTestId("f03-scenario-effects").querySelectorAll("p"),n=>n.textContent??"");
 expect(panes()).toHaveLength(4);expect(panes()[0]).toContain("8.25");expect(panes()[1]).toContain("3.60");expect(panes()[2]).toContain("120.75");const notFlagged=panes()[3];
 ui.rerender(<ScenarioEffectNotice language={language} body={body} result={{...result,high_debt_risk:true}} archetype="make_to_order"/>);
 expect(panes()).toHaveLength(3);expect(panes().join(" ")).not.toContain("8.25");expect(panes()[2]).not.toEqual(notFlagged);
});
it("does not present a missing or malformed backend result as zero, debt-free, or a payment",()=>{
 const ui=render(<ScenarioEffectNotice language="en" body={body} result={{committed_cancellation_loss_inr:"",high_debt_risk:"false"} as unknown as WhatIfPreviewResponse} archetype="service_time"/>);
 const pane=screen.getByTestId("f03-scenario-effects");expect(pane).toHaveTextContent("Cancellation loss was not confirmed");expect(pane).toHaveTextContent("Repayment pressure was not confirmed");expect(pane).not.toHaveTextContent("did not flag");
 ui.rerender(<ScenarioEffectNotice language="en" body={{...body,cancelled_orders:0,proposed_monthly_emi_inr:"0"}} result={result} archetype="service_time"/>);expect(screen.queryByTestId("f03-scenario-effects")).toBeNull();
});
