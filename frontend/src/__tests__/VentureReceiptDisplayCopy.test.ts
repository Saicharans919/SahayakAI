import {expect,it} from "vitest";
import {receiptCalculationLabel,receiptDisplayValue,receiptFactLabel,receiptMissingQuestion,receiptRiskText} from "../features/venture_cases/receipt-display-copy";
it.each(["te","hi"] as const)("renders known receipt strings in priority language, preserving literal quote and numbers (%s)",locale=>{
 const literal="Test కుట్టు పని";
 expect(receiptCalculationLabel(locale,"Quote: "+literal)).toContain(literal);
 expect(receiptCalculationLabel(locale,"First cash shortfall (day 2)")).toContain("2");
 expect(receiptCalculationLabel(locale,"MOQ purchase (7 packs, need 4)")).toMatch(/7.*4/);
 expect(receiptDisplayValue(locale,"unknown (quote expired)")).not.toContain("unknown");
 expect(receiptRiskText(locale,"Quote '"+literal+"' (00000000-0000-4000-8000-000000000001) is expired; excluded from totals.")).toContain(literal);
 expect(receiptRiskText(locale,"Quote '"+literal+"' (00000000-0000-4000-8000-000000000001) is expired; excluded from totals.")).not.toContain("00000000");
 expect(receiptRiskText(locale,"MOQ order exceeds confirmed business cash by ₹250.00.")).toContain("₹250.00");
 expect(receiptMissingQuestion(locale,{key:"quote:123",question:"Provide a valid replacement quote for '"+literal+"'."})).toContain(literal);
 expect(receiptFactLabel(locale,"founder_skill","Founder Skill")).not.toBe("Founder Skill");
 expect(receiptRiskText(locale,"New unrecognized source text")).toContain("New unrecognized source text");
 expect(receiptRiskText(locale,"New unrecognized source text")).not.toBe("New unrecognized source text");
});
