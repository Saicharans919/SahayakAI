import type { Page } from "@playwright/test";

/** Exercise the same permission/chooser gesture as an actual founder, without opening a mic. */
export async function uploadFixtureClip(page: Page, name: string) {
  const action=page.getByTestId(/^(voice-consent-upload|voice-choose-upload)$/);
  const [chooser]=await Promise.all([page.waitForEvent("filechooser"),action.click()]);
  await chooser.setFiles({name,mimeType:"audio/wav",buffer:Buffer.from("RIFF0000WAVE")});
}
