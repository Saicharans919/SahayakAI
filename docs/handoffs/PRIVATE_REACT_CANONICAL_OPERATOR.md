# Private real React → canonical planner (typed, fixed fictional Hindi)

This operator-only path builds the actual React App in the existing compile-gated private session mode. It does **not** expose an HTTP server, deploy anything, use a hosted account, send arbitrary founder text, enable general planner routes, or change public Render's provider-disabled profile.

It uses the already-reviewed fixed Hindi/Hinglish kirana scenario and the pinned Gemini planner, with one disposable local PostgreSQL 16 container, real synthetic cookie login and CSRF, a 900-second lease, and no more than three model attempts. The browser's same-origin requests are intercepted by Playwright and relayed through a private serial pipe to the canonical Python ASGI app. The Python proof owns the model key, durable cap, exact current choice, case/revision validation, model validation and counters. No provider key is supplied to Node or the browser.

## First: provider-disabled transport check

From the repository root in private PowerShell, with the existing dependencies, local Docker Linux engine and cached pgvector/pgvector:pg16 image ready:

```powershell
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py --react --check typed
```

This deliberately does **not** exercise a mock planner or pretend to prove a live response. It verifies the real local ASGI login and actual React UI refusing a live lease when the provider is disabled, logs out, verifies zero model calls and zero business writes, and removes the exact disposable container. The dedicated GitHub workflow `Private React canonical ASGI proof (provider disabled)` independently verifies the same login/HOLD/logout path against a fresh CI PG16 service. It never runs the operator launcher or uses keys.

## Live run: authorized operator, not CI

Use a reviewed clean exact integrated SHA, outside CI and any Render environment. Verify the current provider quota/spending policy first. This is typed-only; do not add voice or real founder details. Chrome and terminal should remain side by side so the app's visibility guard stays current.

```powershell
$out = Join-Path $env:TEMP ("SahayakAI-React-" + (Get-Date -Format yyyyMMdd-HHmmss))
.\backend\.venv\Scripts\python.exe -I -B .\backend\scripts\demo_founder.py --react --actual-synthetic-gemini --record "$out"
```

- Read the terminal notice and enter the existing exact `APPROVE SYNTHETIC EGRESS` confirmation; enter the approved key only at the hidden prompt. Never use `--approved-local-key`, arguments, repository dotenv, chat, browser or recording for key entry.
- A fresh disposable synthetic Test A signs in to the actual App automatically using a newly generated synthetic password. The operator sees the fixed fictional opening.
- Click start, choose the offered answer, then click Send. Read the choice in the terminal and type `SEND` within 15 seconds, with the browser visible and request current. The bridge independently checks the exact current action again before dispatch. A declined, retired, expired, malformed, duplicate, or uncertain attempt holds; never retry inside the same run.
- After each admitted response, pause until the actual App shows the Gemini model proof with its current count. The proof captures one full-screen UI screenshot per admitted turn. Do not advance before that receipt.
- If an independently reviewed exact ₹2,000/₹1,800/₹700 two-payment schedule is entered in the optional separate cash tool, confirm in the app and type `PREVIEW` in the terminal. This is one deterministic unsaved calculation, not model arithmetic or case-linked financial advice. No uncertain day-four inflow is included.
- Close the test and use Exit to verify canonical logout. The launcher verifies the final three real admitted turns, provisional roadmap, no business writes, bounded durable reservations, and container removal. A HOLD/incomplete result is not evidence of successful live completion. Never manually bypass the cap, consent, app gate, provider validator, cleanup, or cookie/CSRF checks.

Report only the external evidence directory and exact cleanup outcome. Privately inspect/redact evidence before sharing. The ordinary public site does not inherit this capability; a production or other-language/open-input profile needs separate validated scope and approval.
