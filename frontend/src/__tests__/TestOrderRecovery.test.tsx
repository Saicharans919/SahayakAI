import "@testing-library/jest-dom/vitest";
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {useState} from "react";
import {afterEach,beforeEach,expect,test,vi} from "vitest";
const {createHash,webcrypto}=await vi.importActual<{webcrypto:Crypto;createHash:(algorithm:string)=>{update:(text:string)=>{digest:(format:string)=>string}}}>("node:crypto");
import type {AuthTokenResponse,OrderCreateRequest,OrderLedgerEventRequest,OrderLedgerEventReceipt,OrderLedgerProjectionResponse,OrderResponse} from "../api/client";
import type {SessionContextValue} from "../app/SessionProvider";

const A="a1000000-0000-4000-8000-000000000001",B="a1000000-0000-4000-8000-000000000002";
const ORDER="11111111-1111-4111-8111-111111111111";
const EVENT="11111111-1111-4111-8111-111111111112";
const initial:OrderLedgerProjectionResponse={order_id:ORDER,order_total_paise:120000,recognized_sales_paise:0,advance_liability_paise:0,physical_cash_received_paise:0,digital_received_paise:0,outstanding_credit_paise:0,net_returns_paise:0,handover_completed:false,event_count:0,conservation_balanced:true};
const row={id:ORDER,customer_label:"Test Customer Recovery",scheduled_for:"2032-02-13",status:"confirmed"} as OrderResponse;
const digest=(body:OrderLedgerEventRequest)=>createHash("sha256").update(JSON.stringify({allocation:Object.fromEntries(Object.entries(body.allocation??{}).sort(([a],[b])=>a.localeCompare(b))),amount_paise:body.amount_paise,event_type:body.event_type,linked_event_id:body.linked_event_id??null,operation_id:body.operation_id,order_id:ORDER,payment_channel:body.payment_channel})).digest("hex");
const makeReceipt=(body:OrderLedgerEventRequest):OrderLedgerEventReceipt=>({event_id:EVENT,order_id:ORDER,operation_id:body.operation_id,event_type:body.event_type,amount_paise:body.amount_paise,payment_channel:body.payment_channel,linked_event_id:body.linked_event_id??null,payload_digest:digest(body),deduplicated:false,created_at:"2032-02-13T00:00:00Z",projection:{...initial,advance_liability_paise:body.amount_paise,physical_cash_received_paise:body.amount_paise,event_count:1}});
const g=(id:string)=>screen.getByTestId(id),click=(id:string)=>fireEvent.click(g(id)),change=(id:string,value:string)=>fireEvent.change(g(id),{target:{value}});
const absent=(id:string)=>expect(screen.queryByTestId(id)).toBeNull();
const noop=()=>{};
function handler(node:HTMLElement){const key=Object.keys(node).find(k=>k.startsWith("__reactProps$"))!;return (node as unknown as Record<string,{onClick:()=>void}>)[key].onClick;}
let latest:SessionContextValue;
beforeEach(()=>{vi.stubEnv("VITE_RENDER_AUTH_TEST","true");vi.stubEnv("VITE_ENABLE_ORDER_LEDGER_UI","true");vi.stubEnv("VITE_USE_COOKIE_SESSION","true");vi.stubGlobal("crypto",webcrypto);vi.stubGlobal("fetch",vi.fn(()=>Promise.reject(Error("Network forbidden"))));});
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();});
async function fixture(){
 const {apiClient,ApiError}=await import("../api/client");
 const {SessionProvider,useSession}=await import("../app/SessionProvider");
 const {MyBusinessView}=await import("../screens/MyBusinessView");
 // Exercise the actual mounted host with a preloaded lazy module; this suite
 // verifies reference authority and user actions, not device cold-start timing.
 await import("../features/order_ledger/OrderLedgerPanel");
 const {FALLBACK_DOMAIN_PACKS}=await import("../i18n/domainPacksFallback");
 const {getTranslations}=await import("../i18n");
 const {EMPTY_COFOUNDER_STATE}=await import("../app/coFounderStore");
 let owner=A;
 vi.spyOn(apiClient,"getBootstrap").mockRejectedValue(Error("synthetic offline"));
 vi.spyOn(apiClient,"getMe").mockImplementation(async()=>({id:owner,display_name:"Test founder",has_pin:false,inactivity_timeout_sec:300,preferred_language:"en-IN",pin_failed_attempts:0,practice_mode_enabled:false}));
 vi.spyOn(apiClient,"getBusinessProfile").mockResolvedValue({business_category:"retail_vending",entry_mode:"already_running",offering_name:"Synthetic",unit_label:"pack",daily_hours:"2",skills:[],equipment:[],status:"confirmed",economic_archetype:"make_to_order",offer_card_type:"menu",requires_fssai:false,version:1});
 vi.spyOn(apiClient,"getCapitalFirewall").mockRejectedValue(Error("synthetic offline"));
 vi.spyOn(apiClient,"listConsents").mockResolvedValue({consents:[],dpdp_notice:"Synthetic test notice"});
 vi.spyOn(apiClient,"updatePreferences").mockRejectedValue(Error("synthetic offline"));
 vi.spyOn(apiClient,"logout").mockImplementation(()=>new Promise(()=>{}));
 const orders=vi.spyOn(apiClient,"listOrders").mockImplementation(async()=>owner===A?[row]:[]);
 const project=vi.spyOn(apiClient,"getOrderLedgerProjection").mockResolvedValue(initial);
 const record=vi.spyOn(apiClient,"recordOrderLedgerEvent");
 const reconcile=vi.spyOn(apiClient,"reconcileOrderLedger");
 const create=vi.spyOn(apiClient,"createOrder").mockRejectedValue(Error("No create"));
 const pack=FALLBACK_DOMAIN_PACKS[0]!;
 function Host(){
  const s=useSession(); latest=s;const [open,setOpen]=useState(true);
  const login=(id:string)=>{owner=id;s.setSessionFromAuth({founder_id:id,display_name:"Test founder",access_token:"synthetic",csrf_token:"synthetic",preferred_language:"en-IN"} as AuthTokenResponse);};
  return <><button onClick={()=>login(A)}>Login A</button><button onClick={()=>login(B)}>Login B</button>
    <button onClick={()=>s.toggleHideAmounts()}>Toggle Hide</button><button onClick={()=>s.selectLanguage("hi",false)}>Hindi</button><button onClick={()=>setOpen(!open)}>Navigate</button>
    <button onClick={()=>void s.logoutAndPurge()}>Logout</button>
    {open&&s.phase==="authenticated"&&<MyBusinessView t={getTranslations(s.effectiveLanguage)} language={s.effectiveLanguage} authToken={s.authToken}
      hideAmounts={s.hideAmounts} silentMode practiceMode={s.practiceMode} founderName={s.founderName} domainPacks={[pack]} activePack={pack} sliceFlags={s.sliceFlags}
      onboarding={{businessCategory:"retail_vending",entryMode:"already_running",offeringName:"Synthetic",unitLabel:"pack",skills:[],dailyHours:2,equipment:[],totalSavingsInr:0,householdReserveInr:0,businessLimitInr:0,confirmed:false}}
      capitalFirewall={s.capitalFirewall} effectiveBusinessLimit={0} savedState={EMPTY_COFOUNDER_STATE} initialTab="ledger" focusedTask="orders"
      onUpdateOnboarding={noop} onSelectCategory={noop} onStartPractice100={noop} onOpenMoneySafety={noop} onPendingSyncChange={noop} onAskCoFounder={noop} onCaptionUpdate={noop}/>}
    </>;
 }
 render(<SessionProvider initialLanguage="en" requireFreshAuth><Host/></SessionProvider>);
 const host=(name:string)=>fireEvent.click(screen.getByRole("button",{name}));
 host("Login A");await screen.findByTestId("order-ledger-panel");
 await waitFor(()=>expect(g("order-ledger-order-id")).toHaveTextContent("Test Customer Recovery"));
 change("order-ledger-order-id",ORDER);await screen.findByTestId("order-ledger-projection");
 return {host,orders,project,record,reconcile,create,ApiError};
}
const review=()=>{change("order-ledger-amount","200");click("order-ledger-review-btn");};
const held=()=>screen.findByTestId("test-ledger-uncertain-ref");
const noOtherWrites=()=>expect(fetch).not.toHaveBeenCalled();

test("actual My Business test ledger holds one dispatched reference after lost reply until exact committed GET",async()=>{
 const f=await fixture();let body!:OrderLedgerEventRequest;
 f.record.mockImplementationOnce(async(_order,req)=>{body=req;throw Error("lost reply after commit");});
 review();const old=handler(g("order-ledger-confirm-btn"));act(()=>{old();old();});
 const ref=await held();expect(ref).toHaveTextContent(body.operation_id);
 await waitFor(()=>expect(g("test-ledger-check-uncertain")).not.toBeDisabled());
 expect(f.record).toHaveBeenCalledTimes(1);expect(f.record.mock.calls[0][0]).toBe(ORDER);
 absent("order-ledger-review-btn");absent("test-order-create-open");absent("order-ledger-projection");
 const check=async(result:unknown)=>{f.reconcile.mockResolvedValueOnce(result as never);click("test-ledger-check-uncertain");await waitFor(()=>expect(g("test-ledger-check-uncertain")).not.toBeDisabled());expect(await held()).toHaveTextContent(body.operation_id);};
 await check({reconciliation_status:"status_unknown",operation_id:body.operation_id,receipt:null});
 await check({reconciliation_status:"committed",operation_id:"wrong",receipt:makeReceipt(body)});
 await check({reconciliation_status:"committed",operation_id:body.operation_id,receipt:{...makeReceipt(body),amount_paise:1}});
 await check({reconciliation_status:"committed",operation_id:body.operation_id,receipt:{...makeReceipt(body),projection:{...initial,order_id:B}}});
 await check({reconciliation_status:"committed",operation_id:body.operation_id,receipt:{...makeReceipt(body),payload_digest:"0".repeat(64)}});
 await check({reconciliation_status:"committed",operation_id:body.operation_id,receipt:{...makeReceipt(body),projection:{...makeReceipt(body).projection,physical_cash_received_paise:1}}});
 act(()=>old());expect(f.record).toHaveBeenCalledTimes(1);
 f.reconcile.mockResolvedValueOnce({reconciliation_status:"committed",operation_id:body.operation_id,receipt:makeReceipt(body)});
 click("test-ledger-check-uncertain");await screen.findByTestId("order-ledger-projection");
 absent("test-ledger-uncertain-ref");expect(g("ledger-cash")).toHaveTextContent("₹200");
 expect(latest.testOrderRecovery?.read()).toBeNull();expect(f.reconcile.mock.calls.every(c=>c[0]===ORDER&&c[1]===body.operation_id)).toBe(true);
 expect(f.record).toHaveBeenCalledTimes(1);expect(f.create).not.toHaveBeenCalled();noOtherWrites();
});

test("same test owner retains reference across Hide, navigation and locale remount; other owner and logout retire it",async()=>{
 const f=await fixture();let body!:OrderLedgerEventRequest;
 f.record.mockImplementationOnce(async(_order,req)=>{body=req;throw Error("lost");});
 review();click("order-ledger-confirm-btn");await held();await waitFor(()=>expect(g("test-ledger-check-uncertain")).not.toBeDisabled());
 const original=latest.testOrderRecovery!,ref=original.read()!;
 const stale=handler(g("test-ledger-check-uncertain"));
 f.host("Toggle Hide");absent("test-ledger-uncertain-ref");act(()=>stale());expect(f.reconcile).not.toHaveBeenCalled();
 f.host("Toggle Hide");expect(await held()).toHaveTextContent(body.operation_id);
 f.host("Navigate");absent("test-ledger-uncertain-ref");f.host("Navigate");expect(await held()).toHaveTextContent(body.operation_id);
 f.host("Hindi");expect(await held()).toHaveTextContent(body.operation_id);expect(latest.testOrderRecovery).toBe(original);expect(original.read()).toBe(ref);
 expect(JSON.stringify([localStorage,sessionStorage])).not.toContain(body.operation_id);
 f.host("Login B");await waitFor(()=>expect(latest.founderId).toBe(B));await screen.findByTestId("order-ledger-panel");
 absent("test-ledger-uncertain-ref");expect(original.isActive()).toBe(false);expect(original.read()).toBeNull();
 expect(latest.testOrderRecovery?.read()).toBeNull();act(()=>stale());expect(f.reconcile).not.toHaveBeenCalled();
 const newer=latest.testOrderRecovery!;f.host("Logout");
 expect(newer.isActive()).toBe(false);absent("order-ledger-panel");expect(f.record).toHaveBeenCalledTimes(1);noOtherWrites();
});

test("a verified transactional rejection permits fresh projection review but an operation conflict remains held",async()=>{
 const f=await fixture();
 f.record.mockRejectedValueOnce(new f.ApiError("Too much",422,"CREDIT_OVERCOLLECTION"));review();click("order-ledger-confirm-btn");
 await screen.findByTestId("order-ledger-error");absent("test-ledger-uncertain-ref");expect(latest.testOrderRecovery?.read()).toBeNull();
 click("order-ledger-load-btn");await screen.findByTestId("order-ledger-projection");
 f.record.mockRejectedValueOnce(new f.ApiError("Conflict",409,"OPERATION_PAYLOAD_CONFLICT"));review();click("order-ledger-confirm-btn");await held();
 expect(f.record).toHaveBeenCalledTimes(2);expect(f.record.mock.calls[0][1].operation_id).not.toBe(f.record.mock.calls[1][1].operation_id);noOtherWrites();
});

test("stale review loses authority on projection refresh and Hide while digest is pending",async()=>{
 const f=await fixture();review();const stale=handler(g("order-ledger-confirm-btn"));const refresh=handler(g("order-ledger-load-btn"));
 act(()=>{refresh();stale();});await screen.findByTestId("order-ledger-projection");expect(f.record).not.toHaveBeenCalled();
 review();const old=handler(g("order-ledger-confirm-btn"));
 act(()=>{old();f.host("Toggle Hide");});await act(async()=>{await new Promise(resolve=>setTimeout(resolve,20));});
 expect(f.record).not.toHaveBeenCalled();expect(latest.testOrderRecovery?.read()).toBeNull();f.host("Toggle Hide");
 await screen.findByTestId("order-ledger-panel");absent("test-ledger-uncertain-ref");act(()=>old());expect(f.record).not.toHaveBeenCalled();noOtherWrites();
});

test("normal synthetic acknowledgement stays usable and malformed 2xx never stands in for an exact receipt",async()=>{
 const f=await fixture();
 f.record.mockImplementationOnce(async(_order,req)=>makeReceipt(req));
 review();click("order-ledger-confirm-btn");await waitFor(()=>expect(g("ledger-cash")).toHaveTextContent("₹200"));
 expect(latest.testOrderRecovery?.read()).toBeNull();absent("test-ledger-uncertain-ref");
 f.record.mockImplementationOnce(async(_order,req)=>({...makeReceipt(req),payment_channel:"digital"}));
 review();click("order-ledger-confirm-btn");await held();
 expect(f.record).toHaveBeenCalledTimes(2);absent("order-ledger-projection");noOtherWrites();
});

test("manual history cannot render an unknown or malformed response as a saved projection",async()=>{
 const f=await fixture();let body!:OrderLedgerEventRequest;
 f.record.mockImplementationOnce(async(_order,req)=>{body=req;return makeReceipt(req);});
 review();click("order-ledger-confirm-btn");await waitFor(()=>expect(g("ledger-cash")).toHaveTextContent("₹200"));
 click("test-ledger-history");change("order-ledger-reconcile-input",body.operation_id);
 f.reconcile.mockResolvedValueOnce({reconciliation_status:"status_unknown",operation_id:body.operation_id,receipt:makeReceipt(body)});
 click("order-ledger-reconcile-btn");await waitFor(()=>expect(g("order-ledger-reconcile-status")).toHaveTextContent("Status not confirmed"));
 absent("order-ledger-projection");absent("order-ledger-review-btn");expect(f.record).toHaveBeenCalledTimes(1);
 f.reconcile.mockResolvedValueOnce({reconciliation_status:"committed",operation_id:body.operation_id,receipt:{...makeReceipt(body),event_type:"made_up"} as never});
 click("order-ledger-reconcile-btn");await waitFor(()=>expect(g("order-ledger-reconcile-status")).toHaveTextContent("Status not confirmed"));
 absent("order-ledger-projection");expect(f.record).toHaveBeenCalledTimes(1);noOtherWrites();
});

test("SHA-256 matches independent backend compact sorted JSON oracle",async()=>{
 const {testLedgerReference}=await import("../features/order_ledger/test-recovery");
 const ref=await testLedgerReference(ORDER,{operation_id:"op-12345678-1234-4123-8123-123456789abc",event_type:"handover_settlement",amount_paise:120000,payment_channel:"mixed",allocation:{advance_applied_paise:20000,cash_paise:30000,digital_paise:20000,credit_paise:50000},linked_event_id:null});
 expect(ref.digest).toBe("0b64d13b1b02122f8ac44dcd94edd93905c9f0e38da4f6879be907dadc8b4e68");
 expect(Object.keys(ref).sort()).toEqual(["digest","operationId","orderId","witness"]);
});

const CREATION_ID="22222222-2222-4222-8222-222222222222";
const createResponse=(b:OrderCreateRequest):OrderResponse=>({
 id:CREATION_ID,customer_label:b.customer_label,items:b.items,total_amount_inr:String(b.total_amount_inr),
 advance_paid_inr:"0.00",amount_paid_inr:"0.00",udhaar_due_inr:"0.00",udhaar_due_date:null,
 business_category:"retail_vending",unit_label:"pack",status:"confirmed",record_version:1,scheduled_for:b.scheduled_for??null,
});
const fixtureDay=(offset=0)=>new Date(Date.now()+offset*86_400_000).toISOString().slice(0,10);
const creationValues={customer:"Test Customer Fictional Pack",qty:"3",total:"240",day:fixtureDay()};
const prepareCreation=()=>{
 click("test-order-create-open");
 for(const k of ["customer","qty","total","day"] as const)change("test-order-"+(k==="day"?"date":k),creationValues[k]);
 click("test-order-review-btn");expect(g("test-order-review")).toBeVisible();
};
const enterCreationRetry=(fields:Partial<typeof creationValues>={})=>{
 const values={...creationValues,...fields};
 for(const k of ["customer","qty","total","day"] as const)change("test-create-reentry-"+k,values[k]);
};
const creationHold=()=>screen.findByTestId("test-create-uncertain-ref");

test("lost create POST retains only the reference/hash and explicit exact re-entry replays same body once",async()=>{
 const f=await fixture();let body!:OrderCreateRequest;
 const persisted=new Map<string,OrderResponse>();
 f.create.mockImplementation(async(req)=>{
  const op=req.operation_id!;if(persisted.has(op)){expect(req).toEqual(body);return persisted.get(op)!;}
  body=structuredClone(req);persisted.set(op,createResponse(req));throw Error("lost response after saving");
 });
 prepareCreation();const old=handler(g("test-order-confirm"));
 act(()=>{old();old();});expect(await creationHold()).toHaveTextContent(body.operation_id!);
 await waitFor(()=>expect(g("test-create-retry-review-btn")).not.toBeDisabled());expect(f.create).toHaveBeenCalledTimes(1);expect(persisted.size).toBe(1);
 const ref=latest.testOrderRecovery?.readCreate()!;
 expect(Object.keys(ref).sort()).toEqual(["digest","operationId"]);expect(JSON.stringify(ref)).not.toContain(creationValues.customer);
 for(const k of ["customer","qty","total","day"])expect(g("test-create-reentry-"+k)).toHaveValue("");
 absent("test-order-create-open");absent("order-ledger-review-btn");absent("order-ledger-projection");
 act(()=>old());expect(f.create).toHaveBeenCalledTimes(1);
 for(const mismatch of [{customer:"Test Customer Different"},{qty:"4"},{total:"241"},{day:fixtureDay(1)}]){
  enterCreationRetry(mismatch);click("test-create-retry-review-btn");await screen.findByTestId("test-create-reentry-error");
  absent("test-create-retry-confirm");expect(f.create).toHaveBeenCalledTimes(1);
 }
 enterCreationRetry({total:"240.00"});click("test-create-retry-review-btn");
 await screen.findByTestId("test-create-retry-confirm");expect(f.create).toHaveBeenCalledTimes(1);
 expect(g("test-create-retry-review")).toHaveTextContent("can create one test order");
 const ok=handler(g("test-create-retry-confirm"));act(()=>{ok();ok();});
 await waitFor(()=>expect(screen.queryByTestId("test-create-uncertain-ref")).toBeNull());
 expect(f.create).toHaveBeenCalledTimes(2);expect(f.create.mock.calls[1][0]).toEqual(body);expect(persisted.size).toBe(1);
 expect(latest.testOrderRecovery?.readCreate()).toBeNull();
 expect(g("order-ledger-order-id")).toHaveValue(CREATION_ID);noOtherWrites();
});

test("explicit same-reference retry may create one absent synthetic order; conflict blocks further POSTs",async()=>{
 const f=await fixture();let first!:OrderCreateRequest;
 f.create.mockImplementationOnce(async(req)=>{first=req;throw Error("did not reach server");});
 f.create.mockImplementationOnce(async(req)=>{expect(req).toEqual(first);return createResponse(req);});
 prepareCreation();click("test-order-confirm");await creationHold();await waitFor(()=>expect(g("test-create-retry-review-btn")).not.toBeDisabled());
 enterCreationRetry();click("test-create-retry-review-btn");await screen.findByTestId("test-create-retry-confirm");click("test-create-retry-confirm");
 await waitFor(()=>absent("test-create-uncertain-ref"));expect(f.create).toHaveBeenCalledTimes(2);
 // A different deliberate creation has its own operation, held terminally on conflict.
 f.create.mockRejectedValueOnce(new f.ApiError("Conflict",409,"ORDER_OPERATION_CONFLICT"));
 prepareCreation();click("test-order-confirm");await creationHold();await waitFor(()=>expect(g("test-create-uncertain")).toHaveTextContent("reported a conflict"));
 absent("test-create-retry-review-btn");absent("test-order-create-open");
 const conflict=latest.testOrderRecovery?.readCreate()!;
 expect(latest.testOrderRecovery?.hasCreateConflict(conflict)).toBe(true);expect(conflict.operationId).not.toBe(first.operation_id);
 expect(f.create).toHaveBeenCalledTimes(3);noOtherWrites();
});

test("creation recovery survives same-owner Hide, navigation and locale but re-entry preview and account scope do not leak",async()=>{
 const f=await fixture();f.create.mockRejectedValueOnce(Error("unknown"));
 prepareCreation();click("test-order-confirm");await creationHold();await waitFor(()=>expect(g("test-create-retry-review-btn")).not.toBeDisabled());
 const scope=latest.testOrderRecovery!,ref=scope.readCreate()!;
 enterCreationRetry();click("test-create-retry-review-btn");await screen.findByTestId("test-create-retry-confirm");
 const stale=handler(g("test-create-retry-confirm"));
 f.host("Toggle Hide");absent("test-create-uncertain-ref");act(()=>stale());expect(f.create).toHaveBeenCalledTimes(1);
 f.host("Toggle Hide");expect(await creationHold()).toHaveTextContent(ref.operationId);
 for(const k of ["customer","qty","total","day"])expect(g("test-create-reentry-"+k)).toHaveValue("");
 f.host("Navigate");absent("test-create-uncertain-ref");f.host("Navigate");expect(await creationHold()).toHaveTextContent(ref.operationId);
 f.host("Hindi");expect(await creationHold()).toHaveTextContent(ref.operationId);
 expect(latest.testOrderRecovery).toBe(scope);expect(scope.readCreate()).toBe(ref);
 expect(JSON.stringify([localStorage,sessionStorage])).not.toContain(ref.operationId);
 f.host("Login B");await waitFor(()=>expect(latest.founderId).toBe(B));await screen.findByTestId("order-ledger-panel");
 absent("test-create-uncertain-ref");expect(scope.isActive()).toBe(false);expect(scope.readCreate()).toBeNull();act(()=>stale());expect(f.create).toHaveBeenCalledTimes(1);noOtherWrites();
});

test("malformed creation acknowledgement stays unknown and a normal matching response is usable",async()=>{
 const f=await fixture();let body!:OrderCreateRequest;
 f.create.mockImplementationOnce(async(req)=>{body=req;return {...createResponse(req),items:[{name:"Test pack",unit:"pack",qty:5}]};});
 prepareCreation();click("test-order-confirm");await creationHold();await waitFor(()=>expect(g("test-create-retry-review-btn")).not.toBeDisabled());
 expect(latest.testOrderRecovery?.readCreate()?.operationId).toBe(body.operation_id);absent("order-ledger-order-id");
 f.create.mockImplementationOnce(async(req)=>createResponse(req));enterCreationRetry();click("test-create-retry-review-btn");
 await screen.findByTestId("test-create-retry-confirm");click("test-create-retry-confirm");await waitFor(()=>absent("test-create-uncertain-ref"));
 expect(f.create).toHaveBeenCalledTimes(2);expect(latest.testOrderRecovery?.readCreate()).toBeNull();noOtherWrites();
});

test("a remounted creation view cannot replay while the original is in flight, or after its late conflict",async()=>{
 const f=await fixture();let reject!:(reason:unknown)=>void;
 f.create.mockImplementationOnce(()=>new Promise((_resolve,no)=>{reject=no;}));
 prepareCreation();click("test-order-confirm");await creationHold();
 await waitFor(()=>expect(f.create).toHaveBeenCalledTimes(1));
 f.host("Navigate");absent("test-create-uncertain-ref");f.host("Navigate");await creationHold();
 enterCreationRetry();click("test-create-retry-review-btn");
 await screen.findByTestId("test-create-retry-confirm");click("test-create-retry-confirm");
 await waitFor(()=>expect(g("test-create-reentry-error")).toHaveTextContent("still in progress"));
 expect(f.create).toHaveBeenCalledTimes(1);
 const stale=handler(g("test-create-retry-confirm"));
 await act(async()=>reject(new f.ApiError("Conflict",409,"ORDER_OPERATION_CONFLICT")));
 act(()=>stale());expect(g("test-create-uncertain")).toHaveTextContent("reported a conflict");
 absent("test-create-retry-confirm");expect(f.create).toHaveBeenCalledTimes(1);noOtherWrites();
});
