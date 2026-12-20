# Local demo operations and rollback

This runbook is for the **browser-first, synthetic hackathon demo**, not for the existing v2 stack or a real-founder pilot. No Docker, API, database, account, key, deployment, or Android installation is needed to run the jury ZIP. Use [the regression baseline](BASELINE_AND_RUNBOOK.md) if you need to test the inherited stack.

## Before you present

1. **Pick one build.** Use the reviewed `SahayakAI-web-<commit>.zip` in a new local folder. Compare `Get-FileHash -Algorithm SHA256 -LiteralPath "<zip-path>"` with the separately supplied SHA-256. Open `BUILD.json` to confirm the exact commit and `TESTED.json` to confirm the browser, viewport, and scope. Keep the last passing ZIP and its separately recorded hash, if there is one. A matching hash confirms the intended bytes, not safety of an archive from an unknown source.
2. **Start clean.** Extract the whole ZIP. In a desktop Chrome Guest window, open the extracted `web/index.html` as a local `file:` page. Do not open it in a ZIP viewer, upload it, serve it over localhost, or open an existing SahayakAI browser tab. If Guest mode is unavailable, use a dedicated disposable test profile or a supported clean test context instead of clearing personal browser data.
3. **Rehearse with networking blocked in the demo tab.** Use Chrome DevTools' Network panel and its Offline setting, or the automated offline verifier below. Do not turn off workstation Wi-Fi or VPN. The fixture should work with JavaScript enabled and without prompting for account, microphone, camera, or location access. Read displayed source URLs as references; do not navigate to them during this test. Network inspection here covers the demo page, not Chrome, the OS, or other tabs.
4. **Check the two moments most likely to mislead.** Select Telugu. In adult practice, the initial sample has Rs 4,000 spendable and a Rs 5,067 gap to a Rs 9,067 quote. Leaving the corrected reserve in effect makes the gap Rs 6,067 instead; reset the sample budget to return to the initial case. Show that cancelling the quote does not write or queue anything and that the postcode candidate is not an office/eligibility determination.
5. **Check the handoff and smaller screen.** Open the trial plan, hide amounts, then read the downloaded text locally: it should be bilingual and omit sample amounts. Check that the distinct notebook lesson opens and replays without exposing adult records. At a narrow size, check that navigation and the next action are reachable without sideways scrolling. A browser viewport is not a phone or TalkBack result. For the full timed demo sequence see [WALKTHROUGH.txt](../../release/blueprint-v3/WALKTHROUGH.txt).

## Reset between runs

- In adult practice choose **Options and privacy > End and clear practice**; in the lesson use **Exit to the welcome page**. Do not choose **Open previous practice step** at the start of a clean run. Default state is in memory; if the user opts in to remembering the step, the same tab can keep the page and language only. It is not reliable cross-tab resume, an account, or a backup.
- Close all dedicated Guest windows and reopen a fresh one before handoff to another reviewer. If DevTools Offline is still active on a test tab you are reusing, restore that tab's original setting when finished. Do not clear browsing data, disconnect the network, or close windows belonging to anyone else.
- Hiding amounts is a presentation setting, not an access control. Reset does **not** remove exported text, printouts, screenshots, or recordings. Use a disposable output folder for exports and remove only demo copies you created and no longer need. Do not print to a shared or cloud printer in the offline/no-sharing rehearsal.

## If something breaks

| Symptom | First action | Stop or fallback |
| --- | --- | --- |
| Blank, unstyled, unresponsive, or only part of the UI opens | Confirm the address is the extracted `web/index.html` in desktop Chrome, all neighboring files are present, and JavaScript is allowed. Re-extract the verified ZIP to a new directory, not over the old one. | If it still fails, keep the verifier result and use the text storyboard. Do not disable browser security, switch to production, or regenerate just one asset. |
| No local read-aloud voice | Keep the on-screen text and tap controls. Read-aloud requires a matching device voice and is not microphone input. | Do not install a language pack or enable a remote voice for the rehearsal. Record speech as unavailable on that device. |
| Amount does not match, or Cancel leaves a pending action | Check whether amounts are hidden and whether the reserve or simulated misread is still active. Reset and replay using only the supplied sample. | If the expected correction/cancel result is still wrong, stop the demo and treat it as a release failure. |
| External request, sensor or login prompt, exposed hidden amounts, wrong audience, hash mismatch, or unexpected persistence | Stop using the build; do not allow the prompt or send the output. Record a synthetic-only reproduction and the failing commit/hash. | Do not switch on live providers or a readiness flag. Roll back or use the text fallback. |

Retain an incident note: candidate commit and ZIP SHA-256, browser/version, language, viewport, network mode, action sequence, expected and actual result, and which checks did not run. Capture only synthetic screens. Do not attach full browser profiles, request headers, local database dumps, `.env` files, or personal downloads.

## Verify or roll back the artifact

For an engineer with the repo's existing Node/Playwright dependencies, desktop Chrome and Python, run from the repo root; use the actual full tested commit from `BUILD.json`:

```powershell
python -B release/blueprint-v3/package.py verify --revision "<full-commit>" --archive "<path-to-zip>"
```

The verifier compares the pinned output and tests it through a fresh offline browser extraction. A mismatch, browser failure, missing dependency, or skipped check is not a pass. Do not edit the proof to make a changed build pass; rerun the candidate attestation and package workflow in the release lane. Verification here uses no backend credentials; keep real provider/DB settings out of engineering checks and use the separate baseline runbook when testing that stack.

Rollback at the demo surface: close the failing copy, set it aside, and launch a freshly extracted **previous verified ZIP** in a clean browser context, only after checking its hash and a quick adult/lesson replay. If no prior ZIP exists or it also fails, use the text storyboard and report no runnable build. Do not reset or clean the active Git checkout, force-push, roll back a database, or restart an unrelated service. The v2 checkpoint is separate; it is not a substitute for this demo's acceptance checks.

## Keep the three gates separate

- **Jury demo:** Local synthetic arithmetic and navigation only. Receipt mismatch, office states, and business advice are rehearsed scenarios. No live OCR, real office hours, eligibility, filing, transaction, microphone capture, or external delivery is evidenced. A green browser test does not enable any production switch.
- **Android trial:** Follow [ANDROID.md](ANDROID.md) for tooling and signing boundaries. The licensed SDK, APK build, signing, clean install and upgrade, TalkBack, shared-device relock, and offline/device evidence are separate gates. Desktop Chrome and Java syntax checks do not satisfy them; keep the web fallback.
- **Real-founder pilot:** Do not use identities, real bills, voices, or business records with this bundle. Before any pilot, obtain separate scope and consent approval; use a segregated staging environment and least-privilege accounts, verify source freshness and jurisdiction, test consent/isolation/deletion and restore, and set an owner, monitoring, spend limits and a tested stop/rollback switch. Keep affected capabilities off until an independent reviewer has recorded the gates, remaining failures and rollback owner. None of these live-pilot checks is asserted here.
