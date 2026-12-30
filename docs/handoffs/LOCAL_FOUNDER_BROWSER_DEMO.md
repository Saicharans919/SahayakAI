# Local founder browser demo

Run from the repository root in PowerShell. Branch `track1/local-founder-browser-demo` starts at `c218b4c`. This is a private operator window for the canonical FastAPI planner. It does not start Vite, expose a web server, or change a deployment.

## Judge walkthrough

For an authorized live demonstration, use the [Gemini instructions](#optional-authorized-gemini-run). A live planner turn must show a checked model ID, STOP, tokens and latency. The initial badge identifies the selected mode only. If the provider is unavailable or a turn is rejected, report a hold. Never count rehearsal output as live evidence.

Allow about three minutes. Start with the shop constraint, choose the Hindi request for two different business models, and read both options. Compare how each would work without confirmed premises and what stays unknown. Choose one option deliberately. Check that the suggested next step tests something relevant before money is spent. Open the roadmap, then review the two outflows separately. The model proposes the plan. The deterministic finance API checks the cash schedule.

## Run one rehearsal

```powershell
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py
```

Chrome opens in a fresh context. **Offline · Mock responses** stays visible. The planner responses, transcript and short test audio are fixtures. Login, session authority, turn validation, case readback, the cash calculation and PostgreSQL checks run locally. Chrome has no network access. The Python process uses HTTPX's ASGI transport and retains the cookies and CSRF token. The browser returns one selection per screen over a private pipe.

On a new machine use Python 3.12.4+ within the project's supported range, Node 22+, installed Google Chrome, the locked backend dependencies including dev extras, and the frontend dependencies. Run `uv sync --project backend --all-extras` and `npm ci --prefix frontend` once if needed. Start Docker Desktop with the Linux engine and have `pgvector/pgvector:pg16` cached locally. The runner never pulls an image. On Linux use `backend/.venv/bin/python` and the local Docker socket at `/var/run/docker.sock`.

1. Meera wants to open a kirana shop. Type the exact displayed opening, use **Use fixed wording**, or try the speech input. Personal details and arbitrary input have no path to the API.
2. Review the amount and the unconfirmed rental. A transcript is only a draft. Correct it to the approved opening if needed. **Confirm readback** and **Send** are separate steps.
3. In the rehearsal select the Hindi request beginning **अभी तक की जानकारी** to ask for two options and keep missing information unknown. Continue, compare the options, select one and continue again. For speech, optionally request the checked reply once. Use Play and Stop locally. The speech grant retires before playback.
4. Read the current task and expand the roadmap. All 12 phases are provisional or blocked. The checks establish that the suggestion passed validation and belongs to the selected option and current case. No founder approval, market verification or authority to spend is implied.
5. Review the fixed, independently entered schedule. ₹2,000 opening cash, ₹1,800 due on day 1 and ₹700 on day 2 exclude a possible ₹900 on day 4. Confirm the inputs, then **Check cash without saving**. The finance API should return a first and peak gap of ₹500 on day 2 and an ending balance of −₹500. Check the result and select **Finish and close**.

Keep the tab visible. Closing early, switching tabs, expiry or a hold can end the run. Wait for the terminal to confirm closure and exact container removal. The default replay can be repeated by launching the same command again.

## Check offline

These commands drive the visible controls in headless Chrome. Each uses a separate, freshly provisioned database. Run sequentially.

```powershell
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py --check typed
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py --check voice
```

Look for three admitted mock turns and three durable reservations, zero real calls, zero business writes, an unsaved calculation, a closed lease and exact cleanup. The voice check also exercises draft review, one mock recognition, one mock synthesis, playback controls and revocation. Test PCM cannot demonstrate speech accuracy. Neither check accepts live execution.

For the targeted contract and unit tests, run from `backend/` with live-test environment switches unset.

```powershell
.\.venv\Scripts\python.exe -m pytest -q -rs tests/unit/test_founder_browser_demo.py tests/unit/test_local_synthetic_gemini_proof.py tests/unit/test_local_synthetic_voice_proof.py tests/contract/test_founder_planner.py tests/unit/test_google_speech_contract.py tests/unit/test_planner_joined_ci.py
```

## Optional authorized Gemini run

Only an authorized adult operator may enable external execution for this fixed synthetic scenario. Verify the existing key's quota and spending limits first. Attempts can incur charges. Use a private interactive terminal. Do not pass a key in arguments, chat or the browser. The launcher copies allowlisted program inputs into a private temporary directory, excludes dotenv files and discards inherited provider settings. Approval is required for every invocation. The default key source is a hidden prompt after database setup.

For typed input only, use the following command from the repository root.

```powershell
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py --actual-synthetic-gemini
```

For speech, first independently review a synthetic mono 16-bit PCM WAV of at most 15 seconds and its approved SHA-256. No reviewed recording ships here. Use no microphone, real speaker, personal data or generated substitute. The spoken words must match this exact opening.

> mujhe chhota kirana shop kholna hai, rented space abhi confirm nahi hai. Opening cash Rs 2000 hai.

Replace both placeholders before running.

```powershell
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py --actual-synthetic-gemini --actual-synthetic-voice --reviewed-voice-wav "C:\path\to\reviewed.wav" --reviewed-voice-sha256 "<approved-lowercase-sha256>"
```

Read the notices and type `APPROVE SYNTHETIC EGRESS` and, for the reviewed clip only, `APPROVE SYNTHETIC VOICE`. Click to authorize each send. The cap is three pinned Gemini 3.5 Flash-Lite attempts in one 15-minute lease. Voice permits at most one Gemini Transcribe request and one Gemini 3.8 Flash-Lite TTS request for the exact current checked reply. There is no automatic retry, mock fallback or free-text send.

The live model can ask different questions, return insufficient options, or fail validation. End if no offered answer fits. Only a checked option selection followed by a current reviewable task and roadmap unlocks the independent finance preview. A hold or incomplete sequence is not evidence of a completed demo.

### Record one live run

This command opens a fresh headless Chrome context operated from the terminal. Use a new output folder outside the checkout. The example uses an already configured, explicitly approved free-tier `GEMINI_API_KEY` in the repo-root `.env`. Only this exact entry is selected after approval, with no variable interpolation. Other settings, credentials and the file itself are excluded from the proof. Omit `--approved-local-key` to use the hidden prompt instead.

```powershell
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py --actual-synthetic-gemini --approved-local-key --record "$env:TEMP\SahayakAI-$(Get-Date -Format yyyyMMdd-HHmmss)"
```

The same optional speech arguments apply only with the independently reviewed clip and approved digest. Select `transcribe` for one recognition. Read the screenshot before selecting `confirm`, which uses the fixed wording even when the transcript needs correction. Select `send` to authorize the first model turn. If enabled, `listen` requests synthesis of that exact checked reply and revokes speech. A screenshot of playback controls alone cannot establish audible playback.

At each prompt inspect the new PNG first. Enter just one listed action. Each `chooseN` selects and sends that indexed response from the current screen. Check the expanded roadmap and amounts before entering `preview`, which confirms the reviewed schedule and runs the one unsaved calculation. Enter `end` after the cash result. Any earlier exit is incomplete.

Retain `report.json` alongside the PNGs. It includes admitted projections, planner turn latency in milliseconds, the checked schedule and result, counters and cleanup. Speech request timings include authority checks and are distinct from audio duration. Inspect `complete`, `cleanup_confirmed`, `database.closed`, `database.gateway_counters` and `database.business_writes` before making claims. A failed turn may have a bounded `planner_hold` entry with HTTP status and rejection reason. Never substitute the requested model for a missing observed model. Recheck any material before sharing it. No audio, key, cookie, lease ID, raw provider envelope or database URL belongs in the evidence.

## Isolation and recovery

The runner uses a new private loopback port and a unique database in its own disposable container. It checks the container ID, image, port, role, schema, synthetic owner, consent, session, counters and audit reservations. Auth, consent and attempt bookkeeping exist only in the disposable database. Business writes stay stopped. There is no connection to the shared development database or hosted services. No changes to the product frontend, payment copy, production configuration or rollout are needed.

On a hold, check the terminal code. Missing Chrome or Playwright, an unavailable local Docker engine or image, a rejected WAV or key, provider access, and incomplete model output each require independent correction. Do not retry a paid run automatically. If forcibly terminated, use the exact 64-character container ID printed at startup to inspect the local Docker engine. Only if that exact disposable container remains, remove it with `docker --host npipe:////./pipe/dockerDesktopLinuxEngine rm -f -v <exact-id>` on Windows. Never use a shared database name or a prune command.
