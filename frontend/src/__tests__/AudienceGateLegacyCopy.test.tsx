import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { AudienceGate } from "../screens/AudienceGate";

afterEach(() => { cleanup(); vi.unstubAllEnvs(); });

test.each([
  ["en", "Start or manage my business", "Try a business idea privately", "Private practice is not saved"],
  ["te", "వ్యాపారం మొదలుపెట్టాలి లేదా నడపాలి", "వ్యాపార ఆలోచనను విడిగా", "అభ్యాసం సేవ్ కాదు"],
  ["hi", "कारोबार शुरू करें या चलाएँ", "कारोबार का विचार निजी तौर पर", "अभ्यास खाते में सेव या कॉपी नहीं होगा"],
] as const)("%s legacy audience offers a signed-in start/manage path and separate unsaved practice", (locale, owner, guest, disclosure) => {
  vi.stubEnv("VITE_RENDER_AUTH_TEST", "false");
  const onSignIn = vi.fn(), onAdult = vi.fn(), onLearning = vi.fn(), onLanguage = vi.fn();
  render(<AudienceGate locale={locale} legacyOwnerEntry onSignIn={onSignIn} onAdult={onAdult} onLearning={onLearning} onLanguage={onLanguage} />);
  const signIn = screen.getByTestId("auth-test-sign-in"), practice = screen.getByTestId("audience-adult");
  expect(signIn).toHaveTextContent(owner);
  expect(practice).toHaveTextContent(guest);
  expect(screen.getByTestId("audience-gate")).toHaveTextContent(disclosure);
  expect(onSignIn).not.toHaveBeenCalled();
  fireEvent.click(signIn);
  expect(onSignIn).toHaveBeenCalledTimes(1);
  expect(onAdult).not.toHaveBeenCalled();
  fireEvent.click(practice);
  expect(onAdult).toHaveBeenCalledTimes(1);
  expect(onSignIn).toHaveBeenCalledTimes(1);
  expect(onLearning).not.toHaveBeenCalled();
});

test.each([
  ["en", "Help me start a business", "Open my saved business"],
  ["te", "వ్యాపారం మొదలుపెట్టడానికి సాయం కావాలి", "నా వ్యాపార లెక్కలు తెరవండి"],
  ["hi", "कारोबार शुरू करने में मदद चाहिए", "अपने कारोबार का हिसाब खोलें"],
] as const)("%s explicitly chooses business help or existing business records without opening either early", (locale, startLabel, savedLabel) => {
  vi.stubEnv("VITE_RENDER_AUTH_TEST", "false");
  const onSignIn = vi.fn(), onOpenSavedBusiness = vi.fn(), onAdult = vi.fn();
  render(<AudienceGate locale={locale} legacyOwnerEntry onSignIn={onSignIn} onOpenSavedBusiness={onOpenSavedBusiness}
    onAdult={onAdult} onLearning={vi.fn()} onLanguage={vi.fn()} />);
  expect(screen.getByTestId("auth-test-sign-in")).toHaveTextContent(startLabel);
  expect(screen.getByTestId("legacy-owner-saved")).toHaveTextContent(savedLabel);
  expect(onSignIn).not.toHaveBeenCalled();
  expect(onOpenSavedBusiness).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("legacy-owner-saved"));
  expect(onOpenSavedBusiness).toHaveBeenCalledTimes(1);
  expect(onSignIn).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId("auth-test-sign-in"));
  expect(onSignIn).toHaveBeenCalledTimes(1);
  expect(onAdult).not.toHaveBeenCalled();
});

test("legacy return hint is copy only; it never opens an account or guesses a saved business", () => {
  vi.stubEnv("VITE_RENDER_AUTH_TEST", "false");
  const onSignIn=vi.fn(), onOpenSavedBusiness=vi.fn();
  render(<AudienceGate locale="en" legacyOwnerEntry ownerReturnHint onSignIn={onSignIn} onOpenSavedBusiness={onOpenSavedBusiness}
    onAdult={vi.fn()} onLearning={vi.fn()} onLanguage={vi.fn()}/>);
  expect(screen.getByTestId("owner-route-hint")).toHaveTextContent("No records are opened on this screen.");
  expect(onSignIn).not.toHaveBeenCalled();expect(onOpenSavedBusiness).not.toHaveBeenCalled();
});
