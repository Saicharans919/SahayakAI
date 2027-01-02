import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";

afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllEnvs();vi.unstubAllGlobals();vi.doUnmock("../App");window.history.replaceState(null,"","/");});

async function setup(canonical=true,locale:"en"|"te"|"hi"="en",remembered?:string,chooseLanguage=true){
 vi.resetModules();
 vi.stubEnv("MODE",canonical?"owner-planner-contract-test":"production");
 vi.stubEnv("VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST",canonical?"true":"false");
 vi.stubEnv("VITE_RENDER_AUTH_TEST","false");vi.stubEnv("VITE_RENDER_READ_ONLY_STAGING","false");
 const fetcher=vi.fn().mockRejectedValue(Error("No request before explicit owner entry"));
 vi.stubGlobal("fetch",fetcher);
 // Verify only the outer boundary: the real cookie/identity verification has its
 // independent full browser/PG proof, and is deliberately not bypassed here.
 vi.doMock("../App",()=>({AdultOwnerEntry:({locale,initialAuthMode}:{locale:string;initialAuthMode?:string})=> <div data-testid="observed-owner-entry" data-locale={locale} data-auth-mode={initialAuthMode||"login"}>{window.location.hash||"home"}</div> }));
 const {BlueprintApp}=await import("../BlueprintApp");
 window.history.replaceState(null,"",remembered===undefined?"/#/business":"/?owner_locale="+encodeURIComponent(remembered)+"#/business");
 render(<BlueprintApp/>);
 if(chooseLanguage&&screen.queryByTestId("start-select-"+locale))fireEvent.click(screen.getByTestId("start-select-"+locale));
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

// Imperative headings avoid a detached question-mark glyph on narrow screens.
test.each([
 ["en","Choose how to use SahayakAI","Choose your next step"],
 ["te","సహాయక్ AIని ఎలా వాడాలో ఎంచుకోండి","మీకు కావాల్సినది ఎంచుకోండి"],
 ["hi","सहायक AI का इस्तेमाल करने का तरीका चुनें","अपना अगला कदम चुनें"],
] as const)("plain audience heading in %s never ends in orphan punctuation",async(locale,guestHeading,ownerHeading)=>{
 const {AudienceGate}=await import("../screens/AudienceGate");
 const props={locale,onAdult:vi.fn(),onLearning:vi.fn(),onLanguage:vi.fn()};
 const {rerender}=render(<AudienceGate {...props}/>);
 expect(screen.getByRole("heading",{level:1})).toHaveTextContent(guestHeading);
 expect(screen.getByRole("heading",{level:1})).not.toHaveTextContent(/\?\s*$/);
 rerender(<AudienceGate {...props} onSignIn={vi.fn()}/>);
 expect(screen.getByRole("heading",{level:1})).toHaveTextContent(ownerHeading);
 expect(screen.getByRole("heading",{level:1})).not.toHaveTextContent(/\?\s*$/);
});

 test("default new-founder entry starts register in selected Telugu without opening records",async()=>{
 const fetcher=await setup(false,"te");
 expect(screen.queryByTestId("observed-owner-entry")).toBeNull();
 expect(fetcher).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("auth-test-sign-in"));
 const entry=await screen.findByTestId("observed-owner-entry");
 expect(entry).toHaveTextContent("home");expect(entry).toHaveAttribute("data-locale","te");expect(entry).toHaveAttribute("data-auth-mode","register");expect(new URLSearchParams(window.location.search).get("owner_locale")).toBe("te");
 });
 test("default saved-record reload opens login with selected Hindi only after explicit choice",async()=>{
 const fetcher=await setup(false,"hi");
 expect(screen.getByTestId("owner-route-hint")).toBeVisible();
 expect(screen.queryByTestId("observed-owner-entry")).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("legacy-owner-saved"));
 const entry=await screen.findByTestId("observed-owner-entry");
 expect(entry).toHaveTextContent("#/business");expect(entry).toHaveAttribute("data-locale","hi");expect(entry).toHaveAttribute("data-auth-mode","login");
 });
 test("explicit register form sends chosen language, not a stored device locale",async()=>{
 vi.resetModules();vi.stubEnv("VITE_RENDER_AUTH_TEST","false");
 const {AuthScreen}=await import("../screens/AuthScreen");const {getTranslations}=await import("../i18n");const {apiClient}=await import("../api/client");
 const registered=vi.spyOn(apiClient,"register").mockResolvedValue({founder_id:"synthetic-reg",access_token:"synthetic",display_name:"Synthetic founder",preferred_language:"hi-IN"} as never),signedIn=vi.fn();
 render(<AuthScreen language="hi" t={getTranslations("hi")} showDemoBar={false} initialMode="register" onAuthenticated={signedIn} onBack={vi.fn()}/>);
 expect(screen.getByTestId("auth-name-input")).toBeVisible();
 fireEvent.change(screen.getByTestId("auth-phone-input"),{target:{value:"9000000000"}});fireEvent.change(screen.getByTestId("auth-name-input"),{target:{value:"Synthetic founder"}});fireEvent.change(screen.getByTestId("auth-password-input"),{target:{value:"SyntheticPass42!"}});
 fireEvent.click(screen.getByTestId("auth-submit-btn"));await waitFor(()=>expect(registered).toHaveBeenCalledTimes(1));
 expect(registered).toHaveBeenCalledWith(expect.objectContaining({preferred_language:"hi-IN",display_name:"Synthetic founder"}));expect(signedIn).toHaveBeenCalledTimes(1);
 });

 test("ordinary business URL remembers only Telugu and returns to fresh adult choice",async()=>{
 const fetcher=await setup(false,"te","te",false);
 expect(screen.queryByTestId("language-start-screen")).toBeNull();
 expect(screen.getByTestId("audience-gate")).toHaveAttribute("lang","te");
 expect(screen.getByTestId("owner-route-hint")).toBeVisible();
 expect(screen.queryByTestId("observed-owner-entry")).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("legacy-owner-saved"));
 const entry=await screen.findByTestId("observed-owner-entry");expect(entry).toHaveTextContent("#/business");expect(entry).toHaveAttribute("data-locale","te");expect(entry).toHaveAttribute("data-auth-mode","login");
 expect(new URLSearchParams(window.location.search).get("owner_locale")).toBe("te");
 });
 test("invalid remembered locale and other profiles never skip language choice",async()=>{
 const fetcher=await setup(false,"hi","bad-locale",false);
 expect(screen.getByTestId("language-start-screen")).toBeVisible();expect(fetcher).not.toHaveBeenCalled();
 });
 test("canonical profile ignores normal legacy URL language hint",async()=>{
 const fetcher=await setup(true,"en","te",false);
 expect(screen.getByTestId("language-start-screen")).toBeVisible();expect(fetcher).not.toHaveBeenCalled();
 });
 test("language or learning choice does not add a legacy owner URL hint",async()=>{
 const fetcher=await setup(false,"hi");expect(new URLSearchParams(window.location.search).has("owner_locale")).toBe(false);
 fireEvent.click(screen.getByTestId("audience-learning"));await screen.findByTestId("offline-learning-practice");
 expect(new URLSearchParams(window.location.search).has("owner_locale")).toBe(false);expect(fetcher).not.toHaveBeenCalled();
 });

 test("URL language hint grants no owner access and is discarded on learning choice without storage",async()=>{
 const get=vi.spyOn(Storage.prototype,"getItem"),set=vi.spyOn(Storage.prototype,"setItem");
 const fetcher=await setup(false,"te","te",false);
 expect(screen.getByTestId("audience-gate")).toHaveAttribute("lang","te");expect(screen.queryByTestId("observed-owner-entry")).toBeNull();
 expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 fireEvent.click(screen.getByTestId("audience-learning"));await screen.findByTestId("offline-learning-practice");
 expect(new URLSearchParams(window.location.search).has("owner_locale")).toBe(false);expect(get).not.toHaveBeenCalled();expect(set).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
 });
