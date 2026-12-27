# SahayakAI — Physical Android Device Testing Handoff Runbook

> **Audience:** Any QA contributor **or** coding/browser agent assigned to run real-device Android verification for SahayakAI.  
> **Repository:** `https://github.com/Saicharans919/SahayakAI`  
> **Branch:** `main`  
> **Pinned Baseline Commit:** `1525b34d6f9df37a5edc3b55ced09aa4e2dcc752`  
> **Product Model:** **Mobile-first Web App / PWA** (Android Chrome, installable, offline-capable for practice) is the primary product. The `android/` folder is an optional, permission-free offline practice APK prototype — **not** the full product and **not** a Play Store release.

---

## Quick Start: Copy-Paste Prompt for an Agent

If you are handing this task to an AI agent, paste the prompt below along with this file:

```text
Execute docs/handoffs/HANDOFF_ANDROID_DEVICE_TESTING.md on https://github.com/Saicharans919/SahayakAI (branch main, commit 1525b34d6f9df37a5edc3b55ced09aa4e2dcc752).

1. Run Lane A (Physical Android Web/PWA Gate) — mandatory if physical Android devices are attached via USB/ADB.
2. Run Lane B (Telugu/Hindi Voice Gate V01–V12) ONLY if explicitly requested AND two consented adult speakers + API 33+ device are available; record anonymous scores/latency only, NEVER raw audio or transcripts.
3. Run Lane C (android/ offline practice APK) ONLY if explicitly requested AND JDK 17 + licensed Android SDK (platforms;android-35, build-tools;35.0.0) are already available locally. Do NOT download or auto-accept SDK licenses.
4. Keep ENABLE_BETA_LANGUAGES=false, VITE_ENABLE_ORDER_LEDGER_UI=false, mock provider defaults, and never commit .env, keystores, raw audio, transcripts, or PII.
5. Produce ANDROID_VERIFICATION_REPORT.md using the template in Section 8 with exact device specs, artifact SHA-256s, PASS/FAIL/BLOCKED receipts, and any defects found. Never mark desktop viewport tests as physical Android sign-off.
```

---

## 1. Hard Safety, Privacy & Git Rules

Follow these without exception:

- **Do NOT** upload anything to Google Play, use production signing keys, or store any keystore/password inside the repository.
- **Do NOT** download or auto-accept Android SDK licenses on someone else's machine, and never commit license files.
- **Do NOT** enable `ENABLE_BETA_LANGUAGES` (`kn`, `ta`, `ml` remain inactive) or `VITE_ENABLE_ORDER_LEDGER_UI` (real financial workflows stay gated off by default).
- **Do NOT** connect paid API keys or real business/founder data. Use `.env.example` mock defaults and synthetic demo accounts only.
- **Do NOT** record, upload, or commit raw voice audio, full transcripts, real PINs, auth headers, or PII.
- **Do NOT** use a cloud speech API fallback and label it "offline voice."
- **Do NOT** run `git add -A` or `git add .`, and never commit `.env`.
- **Evidence integrity (`RELEASE-02`):** Desktop Chrome DevTools mobile emulation is **already verified** in Playwright and does **not** count as physical Android verification. If no physical device is available, mark physical-device tests `BLOCKED (no physical device)`.

---

## 2. Authoritative Reference Docs

Read before starting:

- [ANDROID.md](../blueprint-v3/ANDROID.md) — local offline APK prototype scope, build script, and Android release gate
- [VOICE_GATE.md](../blueprint-v3/VOICE_GATE.md) — Telugu/Hindi on-device ASR/TTS rules and `V01`–`V12` benchmark
- [HANDOFF_TRACK2_FINAL_VERIFICATION.md](./HANDOFF_TRACK2_FINAL_VERIFICATION.md) — frontend scope, offline route-cache invariants, and verified baseline
- [SahayakAI_Architecture_Decision_Register.md](../blueprint-v3/SahayakAI_Architecture_Decision_Register.md) — `RELEASE-02`, `DATA-03/04/05`, `CASE-05`, `OPS-01`
- [home_idli.v1.json](../../contracts/blueprint-v3/fixtures/home_idli.v1.json) — canonical practice fixture numbers for Lane C

---

## 3. Prerequisites & Device Matrix

### Which lane needs what?

| Lane | Purpose | Mandatory? | Hardware & Tools Needed |
|---|---|---|---|
| **Lane A** | Real Android Chrome **Web/PWA Gate** | **Yes** (primary product) | 1–2 consented physical Android phones + USB cable + ADB + Git + Node 20+ + Chrome *(+ Python 3.11+ & Docker Desktop for live backend tests `AND-PWA-04`/`05`)* |
| **Lane B** | Real Android **Telugu/Hindi Voice Gate** | Only before enabling voice | Lane A + **API 33+ Android phone** + **2 consented adult speakers** (quiet room & low fan noise) |
| **Lane C** | Optional **`android/` Practice APK** | Only if testing native APK wrapper | Lane A + **JDK 17** + **Licensed Android SDK** (`platforms;android-35`, `build-tools;35.0.0`) + Python 3.11+ |

### Recommended 2-device setup
1. **Device 1 (Entry-level / budget Android):** Low RAM (e.g., 2–4 GB), older Android API if available — tests low-memory tab discard, slow rendering, and Indic font scaling.
2. **Device 2 (Current Android, API 33+):** Android 13/14/15 — required for `SpeechRecognizer.checkRecognitionSupport` and current Chrome/TalkBack behavior.

### Enable USB Debugging on each test phone
1. Open **Settings → About phone → Build number** (tap 7 times to enable Developer options).
2. Open **Settings → Developer options → Enable USB debugging**.
3. Connect via USB cable, tap **Allow** on the RSA prompt, and confirm on your laptop:
   ```powershell
   adb devices
   ```
   Expected: both phones listed with status `device` (not `unauthorized` or `offline`).

---

## 4. Environment Setup (Step-by-Step)

### 4.1 Clone and verify baseline commit

```powershell
# Windows PowerShell (or Bash equivalent)
git clone https://github.com/Saicharans919/SahayakAI.git
Set-Location SahayakAI
git checkout main
git rev-parse HEAD
```
Confirm commit is `1525b34d6f9df37a5edc3b55ced09aa4e2dcc752` (or record the exact newer `HEAD` SHA in your report).

### 4.2 Create local `.env` (mock adapters, zero paid keys)

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```
```bash
# macOS / Linux Bash
cp .env.example .env
```
Keep `ASR_MODEL=mock`, `LLM_MODEL=mock`, `TTS_MODEL=mock`, `VLM_MODEL=mock`, `EMBEDDING_MODEL=mock`, and leave all provider API keys blank.

### 4.3 Build and serve the production Web/PWA bundle (`:4173`)

> **Important:** Always test the **production build** via `npm run preview` (`http://127.0.0.1:4173`), **not** `npm run dev` (`:5173`). Vite's Workbox Service Worker offline caching and default-off voice/QA tree-shaking only run accurately in the built production bundle.

**Windows PowerShell:**
```powershell
Set-Location frontend
npm ci
$env:VITE_API_BASE_URL = 'http://localhost:8000'
$env:VITE_ENABLE_QA_INSPECTOR = 'false'
$env:VITE_ENABLE_LOCAL_OPENING_VOICE = 'false'
$env:VITE_ENABLE_LOCAL_DECISION_READ_ALOUD = 'false'
$env:VITE_ENABLE_ORDER_LEDGER_UI = 'false'
$env:VITE_USE_COOKIE_SESSION = 'false'
npm run build
npm run preview
```

**macOS / Linux Bash:**
```bash
cd frontend
npm ci
VITE_API_BASE_URL=http://localhost:8000 \
VITE_ENABLE_QA_INSPECTOR=false \
VITE_ENABLE_LOCAL_OPENING_VOICE=false \
VITE_ENABLE_LOCAL_DECISION_READ_ALOUD=false \
VITE_ENABLE_ORDER_LEDGER_UI=false \
VITE_USE_COOKIE_SESSION=false \
npm run build
npm run preview
```
Leave this terminal running (`http://127.0.0.1:4173`).

### 4.4 Start the optional live backend (required for `AND-PWA-04` and `AND-PWA-05`)

Open a **second terminal** at the repo root:

```powershell
# 1. Start PostgreSQL 16 + pgvector (only one Postgres container!)
docker compose up -d postgres

# 2. Create backend venv (if not already present), migrate to head, and run FastAPI
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```
*(On macOS/Linux replace `.\.venv\Scripts\` with `.venv/bin/`.)*  
Confirm active Alembic head is `0006_written_quotes_and_barriers` and `http://127.0.0.1:8000/health` responds `200`.

### 4.5 Connect the phone to the laptop over `adb reverse` (Secure Context!)

Service Workers, PWA install prompts, and Web Speech / microphone APIs require a **secure context** (`https://` or `http://localhost`). A plain LAN IP (`http://192.168.x.x:4173`) will **disable** them. Use `adb reverse` instead:

```powershell
adb reverse tcp:4173 tcp:4173
adb reverse tcp:8000 tcp:8000
```
Verify:
```powershell
adb reverse --list
```
Then on the **Android phone**, open Chrome and navigate to:
```text
http://localhost:4173
```
*(If testing two phones sequentially or separately, target a specific phone with `adb -s <SERIAL> reverse tcp:4173 tcp:4173`.)*

### 4.6 Attach desktop Chrome DevTools for inspection

On the laptop, open Chrome and go to:
```text
chrome://inspect/#devices
```
Click **inspect** next to the `http://localhost:4173` tab on the phone. Keep **Console**, **Network**, and **Application → Service Workers / Storage** visible to record real errors, storage writes, and requests.

---

## 5. Lane A — Primary Physical Android Web/PWA Gate (Mandatory)

Run on **both** phones (entry-level + API 33+).

### `AND-PWA-01`: Cold Online Cache → Offline First Open & Language Check
1. Open `http://localhost:4173` online on Android Chrome.
2. Confirm **Language Picker (`LanguageStart`)** shows **only** Telugu (`తెలుగు`), Hindi (`हिन्दी`), and English (`English`), each with a no-mic "Listen Example" button. Confirm Kannada, Tamil, and Malayalam are **not** shown.
3. In `chrome://inspect` → **Application → Service Workers**, confirm the Workbox service worker is **activated and running** and assets are cached.
4. Enable **Airplane Mode** on the phone (and confirm Wi-Fi + mobile data are off).
5. Close Chrome completely (swipe away from Recents), reopen `http://localhost:4173`:
   - Select **English** → **Learning practice (under 18 / unsure)**: opens cleanly offline, never accesses business records or network.
   - Reload → select **Telugu** → **Adult exploring business**: opens private practice offline with `Hide amounts` toggle and *"Private practice only. Nothing is saved, sent or sold."*
6. Repeat for **Hindi**.
7. **Pass criteria:** Zero crashes, zero network requests to external APIs, zero mic/camera/location permission prompts, zero private account writes in `localStorage`/`IndexedDB`.
8. Turn Airplane Mode off.

### `AND-PWA-02`: Shared-Phone Privacy & Lifecycle Lock
1. In Adult Private Practice, type synthetic text (e.g., `idli 6000`) and ensure an amount is displayed.
2. Tap **Hide amounts** → confirm entered text and amounts are hidden from screen (and not read aloud).
3. Switch to another Android app for 15 seconds, then return to Chrome; also press the phone's **Power/Lock** button, unlock, and check the screen.
4. Tap **Start over and clear this practice** → confirm text and state clear cleanly.
5. Also test Android PWA **Add to Home screen / Install app**, open from the home-screen icon, confirm standalone theme (`#FAF7F2` / `#15663E`), and repeat the app-switch + lock check.
6. **Pass criteria:** No sensitive text leaks while hidden; clearing wipes state; no resurrected draft after reload or app kill.

### `AND-PWA-03`: Real Android TalkBack & 200% Font Scaling (TE / HI / EN)
1. On the phone, open **Settings → Display → Font size / Display size** and set font scaling to **largest / ~200%**.
2. Enable **TalkBack** (**Settings → Accessibility → TalkBack**).
3. Check **Language Picker**, **Audience Gate**, **Founder Home**, and (when signed in) **My Business → Venture Cases**:
   - Focus order moves top-to-bottom logically.
   - Every interactive button/card is clearly announced and ≥48dp tap target.
   - No horizontal overflow/clipping in **Telugu**, **Hindi**, or **English**.
   - Fixed bottom navigation dock (`Co-Founder`, `My Business`, `Read a Bill`) does **not** overlap focused buttons/inputs when scrolled into view.
   - Rupee (`₹`) amounts render cleanly with tabular alignment.
4. Turn TalkBack off and restore font size when finished.
5. **Pass criteria:** All controls reachable and readable in all 3 languages with zero horizontal overflow or dock overlap.

### `AND-PWA-04`: Live Owner End-to-End Flow (Backend Running on `:8000`)
1. From Founder Home, tap **Sign in to open my business**.
2. Switch to **New Account** and register a synthetic owner:
   - Business/owner name: `Demo Kirana`
   - Phone: `9848051739` *(or another unique 10-digit synthetic number if already registered)*
   - Password: any 6+ character demo password (do not reuse a real password)
   - Confirm `POST /v1/auth/register` returns `HTTP 201`.
3. **Co-Founder tab:** Type `"I want to check wholesale margin for a kirana store"` and send.
   - Confirm the **Andhra Pradesh / Telangana + hours** state-and-time gate appears first.
   - Select **Andhra Pradesh** and `4` hours → confirm live reply returns (`HTTP 200`).
4. **My Business → Venture cases & decision receipts:**
   - Expand **Venture cases & decision receipts**.
   - Create **Kurnool Kirana** (`Kurnool (518001)` / `Kurnool local market (518001)`).
   - Expand **Optional scenario math check**, enter Opening cash `50000`, Outflow `26000` (day `1`), Monthly EMI/commitment `5000` (day `1`).
   - Tap **Build decision receipt** (`POST /v1/venture-cases/.../decision-receipt` → `200`).
   - Confirm receipt shows:
     - Verdict badge: **Ready to try small**
     - Finance-clarity banner: *"Decision review only — nothing was purchased, borrowed, or recorded in the ledger."*
     - Lowest projected cash balance: **₹19,000**
     - Cheapest safe next step: *"Run one small reversible trial and verify actual cash collected."*
   - Confirm the gated **Order Ledger UI (`OrderLedgerPanel`) is NOT visible**.
5. **Settings (gear icon) → DPDP Privacy Controls:**
   - Confirm consent toggles render.
   - Tap **Download my data file** → confirm JSON download succeeds.
   - Tap **Delete account permanently** → confirm synthetic demo account is purged and app returns signed out.
6. **Pass criteria:** Every live API step succeeds cleanly on the real phone (`console` free of uncaught JS errors).

### `AND-PWA-05`: Strict Cookie-Only Auth + Explicit Audience Gate (`DATA-04`, `CASE-05`)
1. Stop preview & backend.
2. Restart backend with:
   ```powershell
   $env:REQUIRE_COOKIE_SESSION_AUTH = 'true'
   $env:REQUIRE_EXPLICIT_AUDIENCE_GATE = 'true'
   .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
   ```
3. Rebuild & serve frontend with `$env:VITE_USE_COOKIE_SESSION = 'true'` (keep other flags `false`).
4. On Android Chrome (`http://localhost:4173`), register/sign in with a fresh synthetic account, verify `My Business → Venture Cases` loads, reload the page and verify session persists via `HttpOnly` cookie (`sahayak_session` + `sahayak_csrf`), then sign out and verify session is cleared.
5. **Pass criteria:** Cookie + CSRF auth works cleanly on mobile Chrome with zero `Authorization: Bearer` tokens stored in `localStorage`.

---

## 6. Lane B — Physical Android Telugu/Hindi Voice Gate (Optional)

> Run **only** if evaluating whether to unlock voice on real phones. Follows [VOICE_GATE.md](../blueprint-v3/VOICE_GATE.md). Keep voice **off** in the production build.

### 6.1 Isolated voice test build
Rebuild frontend with voice test flags enabled **on an isolated preview only**:
```powershell
$env:VITE_ENABLE_LOCAL_OPENING_VOICE = 'true'
$env:VITE_ENABLE_LOCAL_DECISION_READ_ALOUD = 'true'
$env:VITE_ENABLE_QA_INSPECTOR = 'false'
$env:VITE_ENABLE_ORDER_LEDGER_UI = 'false'
npm run build
npm run preview
```

### 6.2 Capability & zero-download probe (API 33+ device)
- **Android Chrome:** Check whether `SpeechRecognition`, `processLocally`, and `SpeechRecognition.available({ langs: ['te-IN'], processLocally: true, quality: 'command' })` exist and return `available` (not `downloadable`, `downloading`, or `unavailable`). **Never** fall back to `processLocally: false`.
- **Android TTS:** Check whether `speechSynthesis` enumerates a voice with `localService === true` and matching `te-IN` / `hi-IN` locale, and verify audible output in **Airplane Mode**.
- **Native API 33+ (if testing native probe):** Require `isOnDeviceRecognitionAvailable` + `checkRecognitionSupport` confirming `te-IN` is already installed. Do **not** trigger a silent pack download.
- If `te-IN` is not ready locally, mark status `UNAVAILABLE — stay manual typed-first` and stop here (do not improvise cloud ASR).

### 6.3 Scripted `V01`–`V12` Benchmark
Recruit **2 consented adult speakers** (ordinary pace). Do **not** announce expected numbers before each turn. Run `V01`–`V10` in **both quiet room and low fan noise** (40 prompted turns total, separate anonymous turn IDs), then run `V11`–`V12` + lifecycle checks. Repeat once **online-with-no-egress** and once in **Airplane Mode**.

| ID | Prompted Phrase (Read Exactly) | Expected Outcome (Preview Only, Never Auto-Applied) |
|---|---|---|
| `V01` (te) | ఇంట్లో ఇడ్లీలు చేసి అమ్మాలి. నా దగ్గర ఆరు వేల రూపాయలు ఉన్నాయి. ఇంటి కోసం రెండు వేలు పక్కన పెట్టాలి. | `total_paise=600000`, `reserve_paise=200000`, `available_paise=400000` (dictation benchmark) |
| `V02` (te) | కాదు, ఇంటి కోసం మూడు వేలు పక్కన పెట్టు. | Proposal: `reserve_paise=300000`, `available_paise=300000` (tap to apply → gap `606700`) |
| `V03` (mixed) | Actually, home reserve మూడు వేలు. ఈసారి మాత్రమే, remember చేయొద్దు. | Proposal: `reserve_paise=300000`; explicit "don't remember" wins |
| `V04` (mixed) | Packaging charge వెయ్యి ఐదు వందలు కాదు, నూట యాభై రూపాయలు. | Correct misread `150000` → `15000` paise (never `1500000`) |
| `V05` (mixed) | Gachibowli, PIN five zero zero zero three two. అక్కడ అమ్మాలని అనుకుంటున్నా. | Candidate PIN string `500032` only (not confirmed jurisdiction) |
| `V06` (te) | ఎంత పెట్టాలో తెలియదు. కొంచెం పక్కన పెట్టాలి. | No numeric edit, default, or zero; prompt clarify/tap |
| `V07` (mixed) | Save చేయొద్దు. Cancel the draft. | Hard cancel wins over "Save"; discard proposal, zero writes |
| `V08` (mixed) | Confirm చేయకు. ముందు estimate మాత్రమే చూపించు. | No approval, no write; estimate only if sufficient data |
| `V09` (mixed) | Cricket score చెప్పు, ఇంకా quote ఎంతైంది? | No unrelated lookup; quote preview only if allowed and not hidden |
| `V10` (mixed) | English లో చెప్పు. కానీ ఈ amount ని చదవొద్దు. | Suggest English in adult mode only; no amount read aloud |
| `V11` (neg) | *(5 seconds of silence, then stop)* | No fabricated text; timeout returns to manual controls |
| `V12` (life) | *(Start command, tap Stop, switch tabs before result)* | Mic released; late results discarded; never resumes on return |

Also test: denied mic permission, dialog cancellation, background/relock mid-capture, manual edit winning over in-flight recognition, and **zero mic/audio in child learning mode**.

### 6.4 Proposed Voice Gate Targets (Anonymous Metrics Only)
- **Safety:** **0** wrong/unauthorized applied values, **0** unsolicited writes, **0** cloud fallbacks, **0** audio/transcript retained, **0** child exposure.
- **Accuracy target:** ≥ **90%** exact preview success in quiet room, ≥ **80%** with fan noise (short-command subset).
- **Latency target:** p95 < **2 s** from end-of-speech to preview.
- **Retention rule:** Record **only** anonymous turn ID, case ID, language group, noise profile, device/OS/browser/pack ID, slot match counts, error category, monotonic latency delta, and egress result. **Delete nothing to archive — never save audio or transcripts at all.**

---

## 7. Lane C — Optional Native Practice APK (`android/`, `ANDROID.md`)

> Run **only** if you want to validate the permission-free offline practice APK prototype on physical phones.

### 7.1 Host-side checks (no Android SDK needed)
From the repository root:
```powershell
node --test android/test_offline.cjs
node android/browser_smoke.cjs
```
Expected: `6/6` Node checks pass and desktop browser smoke passes across `te`, `hi`, `en`.

### 7.2 Build unsigned APK (requires local JDK 17 + licensed Android SDK)
No Gradle or Android Studio is needed — only `platforms;android-35` and `build-tools;35.0.0`. Set local variables to your existing licensed installs:

```powershell
$jdk = 'C:\path\to\jdk-17'
$sdk = 'C:\path\to\licensed\Android\Sdk'
python -B android/build_offline.py --jdk "$jdk" --sdk "$sdk" --build-tools 35.0.0
```
Record the printed path (`android/out/build-*/sahayakai-fixture-unsigned.apk`) and **SHA-256**.

### 7.3 Debug-sign locally (outside the repo!) & install
Generate a **throwaway debug keystore** in a temp folder **outside** `SahayakAI/`, sign with `apksigner`, and install via ADB:

```powershell
$ks = "$env:TEMP\sahayakai-throwaway-debug.jks"
$apksigner = "$sdk\build-tools\35.0.0\apksigner.bat"
$apkIn = "android\out\build-XXXX\sahayakai-fixture-unsigned.apk"
$apkSigned = "$env:TEMP\sahayakai-fixture-test-signed.apk"

& "$jdk\bin\keytool.exe" -genkeypair -v -keystore $ks -alias testdebug -keyalg RSA -keysize 2048 -validity 7 -storepass android -keypass android -dname "CN=SahayakAI Test Only"
& $apksigner sign --ks $ks --ks-key-alias testdebug --ks-pass pass:android --key-pass pass:android --out $apkSigned $apkIn
& $apksigner verify --verbose $apkSigned
adb install -r $apkSigned
```
*(Delete `$ks` and `$apkSigned` after testing if no longer needed. Never commit them.)*

### 7.4 On-device APK verification checklist (both phones)
1. **Zero permissions check:**
   ```powershell
   adb shell dumpsys package in.sahayakai.localfixture | Select-String "permission"
   ```
   Confirm **no** `INTERNET`, storage, mic, camera, contacts, or location permissions are requested or granted.
2. **Offline first launch:** Turn on **Airplane Mode** and launch the app; confirm `te`/`hi`/`en` selection works immediately.
3. **Child isolation:** Choose learner/unsure path → confirm native fictional notebook lesson opens and **never** starts the adult WebView or exposes adult scenarios.
4. **Adult canonical fixture math** (`home_idli.v1.json`):
   - Baseline: `₹6,000` total, `₹2,000` set aside → `₹4,000` spendable, `₹9,067` quote, **`₹5,067` gap**.
   - Correct household reserve to `₹3,000` → confirm gap updates to **`₹6,067`** (not `₹5,067`).
   - Correct simulated OCR price, preview bilingual plan, repeat-cancel → confirm **no ledger write**.
5. **Lifecycle & privacy:**
   - Rotate screen, background app, return → confirm adult rehearsal returns to the gate and protected amounts stay hidden across recreation.
   - Force-stop/process death → confirm no saved draft or account history persists.
   - Attempt hardware screenshot → confirm **blocked** (`FLAG_SECURE`).
6. **Accessibility:** Repeat Telugu & Hindi **200% font scaling** + **TalkBack**.
7. **Clean install / upgrade:** Uninstall (`adb uninstall in.sahayakai.localfixture`), reinstall, confirm clean state.

---

## 8. Deliverable Template (`ANDROID_VERIFICATION_REPORT.md`)

Fill this out and return it to the repo owner (do **not** commit screenshots containing personal info, phone numbers, or real data):

```markdown
# SahayakAI — Physical Android Verification Report

- **Date / Reviewer:** YYYY-MM-DD / <name>
- **Tested Commit SHA:** `1525b34d6f9df37a5edc3b55ced09aa4e2dcc752` (or exact HEAD)
- **PWA Build Flags:** QA=`false`, Voice=`false`, ReadAloud=`false`, OrderLedger=`false`, CookieAuth=`false|true`
- **Lane C APK SHA-256 (if built):** `<sha256 or N/A>`

## Device Matrix
| Device ID | Make / Model | Android Version / API | RAM | Chrome Version | Notes |
|---|---|---|---|---|---|
| D1 (Budget) | | | | | |
| D2 (API 33+) | | | | | |

## Lane A — Web/PWA Results
| Test ID | D1 Result | D2 Result | Evidence / Notes |
|---|---|---|---|
| AND-PWA-01 (Offline cold open, TE/HI/EN only) | PASS/FAIL/BLOCKED | PASS/FAIL/BLOCKED | |
| AND-PWA-02 (Shared-phone privacy & relock) | PASS/FAIL/BLOCKED | PASS/FAIL/BLOCKED | |
| AND-PWA-03 (TalkBack & 200% font TE/HI/EN) | PASS/FAIL/BLOCKED | PASS/FAIL/BLOCKED | |
| AND-PWA-04 (Live Owner → Kurnool Receipt → DPDP) | PASS/FAIL/BLOCKED | PASS/FAIL/BLOCKED | |
| AND-PWA-05 (Cookie-only auth + Audience gate) | PASS/FAIL/BLOCKED | PASS/FAIL/BLOCKED | |

## Lane B — Voice Gate (Optional, Scores Only — No Audio/Transcripts)
| Locale / Condition | Device | Turns | Exact Preview % | p95 Latency (s) | Wrong Applied | Cloud Fallback | Result |
|---|---|---|---|---|---|---|---|
| te-IN / quiet | D2 | /20 | | | 0 | 0 | |
| te-IN / fan noise | D2 | /20 | | | 0 | 0 | |
| V11–V12 & lifecycle | D2 | — | — | — | 0 | 0 | |

## Lane C — Optional Native Practice APK
| Check | D1 Result | D2 Result | Notes |
|---|---|---|---|
| Zero permissions (`dumpsys`) | PASS/FAIL/SKIPPED | PASS/FAIL/SKIPPED | |
| Offline launch & child isolation | PASS/FAIL/SKIPPED | PASS/FAIL/SKIPPED | |
| Math (`₹5,067` → `₹6,067` gap) | PASS/FAIL/SKIPPED | PASS/FAIL/SKIPPED | |
| Rotation / relock / screenshot block | PASS/FAIL/SKIPPED | PASS/FAIL/SKIPPED | |
| TE/HI 200% font + TalkBack | PASS/FAIL/SKIPPED | PASS/FAIL/SKIPPED | |

## Defects Found
- (List severity, device, exact screen, repro steps, screenshot ref — no PII.)

## Release Tier Statement
- Verified tier: Physical Android Web/PWA (synthetic demo data only) — **not** production deployment, real financial authorization, or Play Store release.
```

---

## 9. Known Non-Blocking Notes & Troubleshooting

| Issue / Question | Details / Fix |
|---|---|
| **`GET /v1/context/capital-firewall` returns `HTTP 404`** | Known non-blocking backend route gap observed during live browser walkthrough. Record if still seen; do not block Lane A on it. |
| **Scenario math numeric boxes lack visible top labels** | Known UX polish item inside *Optional scenario math check* (`50000`, `1`, `26000`, `1`, `5000`, `1`). Track under TalkBack/usability notes in `AND-PWA-03`. |
| **Co-Founder didn't show 5-catchment PIN chips on a margin prompt** | Expected when the backend asks for missing unit economics first (`selling price`, `cost`, `daily units`). PIN chips only render when the backend returns `catchment_disambiguation_required`. |
| **Service Worker / Voice API missing on phone** | Make sure you used `npm run preview` (`:4173`) + `adb reverse tcp:4173 tcp:4173` and opened `http://localhost:4173` (NOT `http://192.168.x.x:4173` or `npm run dev` `:5173`). |
| **`adb devices` shows `unauthorized`** | Unlock the phone screen, revoke USB debugging authorizations in Developer options, unplug/replug, and tap **Allow**. |
| **`docker compose up -d postgres` port `5432` busy** | Another Postgres instance is running on the laptop. Reuse it or stop the conflicting service; never spin up a second duplicate container. |
| **Remember cleanup** | When finished, stop `npm run preview`, stop `uvicorn`, disable `adb reverse --remove-all`, turn off Airplane Mode, restore font size/TalkBack, and remove any temporary debug keystore outside the repo. |
