import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.doUnmock("../App");window.history.replaceState(null,"","/");});

async function setup(){
 vi.resetModules();
 vi.stubEnv("MODE","owner-planner-contract-test");
 vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST","true");
 vi.stubEnv("VITE_RENDER_AUTH_TEST","false");vi.stubEnv("VITE_RENDER_READ_ONLY_STAGING","false");
 const fetcher=vi.fn().mockRejectedValue(Error("No request before explicit owner entry"));
 vi.stubGlobal("fetch",fetcher);
 // Verify only the outer boundary: the real cookie/identity verification has its
 // independent full browser/PG proof, and is deliberately not bypassed here.
 vi.doMock("../App",()=>({AdultOwnerEntry:()=> <div data-testid="observed-owner-entry">{window.location.hash||"home"}</div> }));
 const {BlueprintApp}=await import("../BlueprintApp");
 window.history.replaceState(null,"","/#/business");
 render(<BlueprintApp/>);
 fireEvent.click(screen.getByTestId("start-select-en"));
 return fetcher;
}

test("refresh hash is only a copy hint; explicit saved-record entry selects business, never reads before choice",async()=>{
 const fetcher=await setup();
 expect(screen.getByTestId("owner-route-hint")).toBeVisible();
 expect(screen.queryByTestId("observed-owner-entry")).toBeNull();
 expect(fetcher).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("auth-test-sign-in"));
 expect(await screen.findByTestId("observed-owner-entry")).toHaveTextContent("#/business");
});

test("explicit new plan after refresh opens planning home, not a saved case",async()=>{
 const fetcher=await setup();
 expect(screen.getByTestId("owner-route-hint")).toBeVisible();
 expect(fetcher).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("audience-adult"));
 expect(await screen.findByTestId("observed-owner-entry")).toHaveTextContent("home");
 expect(screen.queryByTestId("owner-route-hint")).toBeNull();
});

test("learning choice never uses stale owner route",async()=>{
 const fetcher=await setup();
 fireEvent.click(screen.getByTestId("audience-learning"));
 expect(await screen.findByTestId("offline-learning-practice")).toBeVisible();
 expect(screen.queryByTestId("observed-owner-entry")).toBeNull();
 expect(fetcher).not.toHaveBeenCalled();
});
