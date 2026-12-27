import {cleanup,fireEvent,render,screen} from "@testing-library/react";
import {afterEach,expect,it,vi} from "vitest";
import {BudgetBasis} from "../features/f01_understand/budget-basis";
import {FirstLotCeilingCheck} from "../features/f03_money/first-lot-ceiling-check";
import {FirstLotCashCheck} from "../features/f03_money/first-lot-cash-check";
import {LineReplan} from "../features/f04_operate/line-replan";
import {BillManualCheck} from "../features/f05_bill/bill-manual-check";
import {BillPracticeExample} from "../features/f05_bill/bill-practice-example";
import budget from "../i18n/beta-budget.json";import ceiling from "../i18n/beta-first-ceiling.json";import cash from "../i18n/beta-first-cash.json";import staged from "../i18n/beta-first-staged.json";import line from "../i18n/beta-line-replan.json";import bill from "../i18n/beta-bill-manual.json";import practice from "../i18n/beta-bill-practice.json";import status from "../i18n/beta-bill-status.json";import withheld from "../i18n/beta-bill-withheld.json";
vi.mock("../app/SessionProvider",()=>({useSession:()=>({hideAmounts:false,phase:"guest",practiceMode:false,capitalFirewall:null})}));
const g=(id:string)=>screen.getByTestId(id),click=(id:string)=>fireEvent.click(g(id)),yes=()=>true,stop=()=>{};
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it.each(["kn","ta","ml"] as const)("%s can check a budget, first-batch cash, handover time and a bill without a request, mistaking an estimate for cash, or creating a receipt",lang=>{
  const noIo=vi.fn(()=>{throw Error("unexpected network");});vi.stubGlobal("fetch",noIo);
  const script={kn:/\p{Script=Kannada}/u,ta:/\p{Script=Tamil}/u,ml:/\p{Script=Malayalam}/u}[lang];
  for(const group of [budget,ceiling,cash,staged,line,bill,practice,status,withheld]){expect(Object.keys(group[lang]).sort()).toEqual(Object.keys(group.kn).sort());for(const phrase of Object.values(group[lang]))expect(phrase).toMatch(script);}
  const a=render(<BudgetBasis language={lang} authToken={null} hideAmounts={false} planScope="fixture"/>);expect(screen.getByText(budget[lang].title)).toBeVisible();
  const [total,home]={kn:["೧೦.೦೧","೦"],ta:["௧௦.௦௧","௦"],ml:["൧൦.൦൧","൦"]}[lang];
  fireEvent.change(g("f01-savings-input"),{target:{value:total}});fireEvent.change(g("f01-reserve-input"),{target:{value:home}});click("f01-budget-review");
  expect(g("fw-business-limit")).toBeVisible();expect(screen.queryByTestId("f01-budget-save")).toBeNull();a.rerender(<BudgetBasis language={lang} authToken={null} hideAmounts planScope="fixture"/>);expect(g("f01-budget-masked")).toHaveTextContent(budget[lang].masked);a.unmount();
  const b=render(<FirstLotCeilingCheck language={lang} basis={{profile_id:"fixture",version:1}} token="synthetic" isCurrent={yes} estimate={{paise:10000,source:{},isCurrent:yes}}/>);expect(g("f03-lot-open")).toHaveTextContent(ceiling[lang].open);click("f03-lot-use-estimate");expect(g("f03-lot-hypothetical")).toHaveTextContent(ceiling[lang].hypothetical);click("f03-lot-switch-actual");expect(screen.getByText(ceiling[lang].actualAttest)).toBeVisible();b.unmount();
  const c=render(<FirstLotCashCheck language={lang} upfront={10000} isCurrent={yes}/>);click("f03-lot-cash-open");expect(screen.getByText(cash[lang].note)).toBeVisible();c.unmount();
  const d=render(<LineReplan gap={5} counted={0} unit="bag" language={lang} isCurrent={yes} day="2030-01-01" validateLaterDay={yes}/>);expect(screen.getByText(line[lang].heading)).toBeVisible();d.unmount();
  const e=render(<BillManualCheck language={lang} isCurrent={yes} onDismiss={stop}/>);click("bill-manual-review");expect(g("bill-manual-clarify")).toHaveTextContent(bill[lang].termsMissing);fireEvent.change(g("bill-manual-terms"),{target:{value:"confirmed"}});click("bill-manual-review");expect(screen.getByText(bill[lang].missing)).toBeVisible();e.unmount();
  render(<BillPracticeExample language={lang} isCurrent={yes} onDismiss={stop}/>);click("bill-practice-owed");expect(g("bill-practice-feedback")).toHaveTextContent(practice[lang].correct);expect(noIo).not.toHaveBeenCalled();
});