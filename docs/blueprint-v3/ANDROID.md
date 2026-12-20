# Android: local practice build, not a release

**A08 status (20 December 2026):** source and host-side smoke checks complete for the bounded practice flow below. No Android SDK was available, so **no APK was built, signed, installed, uploaded or tested on a device**. For the hackathon the primary runnable product remains the web experience.

## What is here

- `android/src/main/java/in/sahayakai/localfixture/FixtureActivity.java` is a framework-only launcher. Telugu, Hindi and English are explicit choices. The learner/unsure path never starts the adult WebView. It loads only an extracted fictional notebook exercise, uses no network, and offers replay. It records no answers or identity and does not transition into an adult session.
- Adults who explicitly select the *example* see bounded local HTML/CSS/JS. The current rehearsal protects the household reserve, distinguishes the selling-place candidate from jurisdiction, shows two dated **simulated** information states and a counter script, checks a supplier quote, corrects one simulated OCR price, previews a bilingual plan and cancels without a ledger write. There is no real office verification, model, loan, transaction, voice, contact access, publication, payment, account or live backend. This simulation is not an authentication or legal age-verification system.
- Source of the numbers and examples: `contracts/blueprint-v3/fixtures/home_idli.v1.json`. The build copies the canonical bytes, checks the copy inside the APK, and derives a tiny separate learner-only asset. The adult UI never receives that projected lesson through its origin. Baseline: ₹6,000 total, ₹2,000 set aside, ₹4,000 spendable, ₹9,067 quote, ₹5,067 gap. A corrected ₹3,000 reserve produces a **₹6,067**, not ₹5,067, gap.
- The package requests **no permissions**. There is no INTERNET, storage, mic, contact, location or camera permission, native JS bridge, external intent launcher, telemetry, account history, saved founder draft or signing configuration. Adult rehearsal is foreground-only; backgrounding returns to the gate. Native protected mode remains protected on recreation. Screenshots are disabled. None of this qualifies as production privacy certification.
- No Gradle wrapper, Android Studio installation, Maven dependency, device connection or Google service is required *by this build script*. Reuse a licensed toolchain when available. Nothing fetches tools just because this project is opened.

## Repeatable checks from the repository root

Prerequisites: Node and the already-installed frontend dev dependencies for the host tests; Chrome stable for the browser smoke. The scripts use synthetic data and a fresh browser profile, not a user's browser or a phone.

```powershell
node --test android/test_offline.cjs
node android/browser_smoke.cjs
# Optional: JDK 17 parse-only check, no Android SDK
& "$jdk\bin\java.exe" android/tools/CheckSource.java android/src/main/java/in/sahayakai/localfixture/FixtureActivity.java
```

Verified on SybilSystem: 6/6 Node checks; three real desktop Chrome language runs at 320 CSS px with 200% root font, ≥48 CSS px buttons, no horizontal overflow in the checked screens, no attempted external page requests, protected amounts hidden, and no unintended save. Java 8 source parsed with JDK 17; the manifest and Python build script parsed. The SDK preflight returned exit 2 *before creating any build output*. These are **not** Android runtime, native target, TalkBack, speech or real-user results. The source checks are guardrails, not proof of device isolation.

## Build later without changing global settings

1. Use a licensed Android SDK on a suitable computer, or have the authorized owner review [Google's Android SDK terms](https://developer.android.com/studio/terms) and obtain the [official command-line tools](https://developer.android.com/studio#command-line-tools-only). For this path only `platforms;android-35` and `build-tools;35.0.0` are required. The [SDK manager guide](https://developer.android.com/tools/sdkmanager) explains selecting individual packages and accepting licenses. Do not auto-accept licenses or store a borrowed license file in this repo.
2. Use a Windows x64 JDK 17 ZIP from [Microsoft's official OpenJDK downloads](https://learn.microsoft.com/en-us/java/openjdk/download) with the matching SHA-256. One isolated copy has already been verified on SybilSystem. Set the two **local PowerShell variables** below. A different machine can point `$jdk` to its existing JDK home.
3. Run the build script. It checks the local tools, creates a fresh `android/out/build-*` directory, invokes javac, [D8](https://developer.android.com/tools/d8), [AAPT2](https://developer.android.com/tools/aapt2) and zipalign, and prints the unsigned APK path and SHA-256 **only if packaging succeeds**. No license, PATH, system setting or keystore is modified by the build.

```powershell
$jdk = "$env:USERPROFILE\AppData\Local\Temp\SahayakAI-blueprint-v3-tools\microsoft-openjdk-17.0.21.1-1\jdk-17.0.21.1+2"
$sdk = 'C:\path\to\your\licensed\Android\Sdk'
python -B android/build_offline.py --jdk "$jdk" --sdk "$sdk" --build-tools 35.0.0
```

The isolated Microsoft archive's expected and observed SHA-256 were both `364901796b376c427b4a0ff1caebc7ed37c0b055d6a1846b2e2258fc3b166683`; `javac -version` returned `17.0.21.1`. No system Java install was made. No Android SDK or legal terms were downloaded or accepted for this work.

## Android-specific release gate

An **unsigned candidate is not installable**. For an internal demo, a separately authorized throwaway signing flow on a test machine could produce a debug/test-signed build; that is not the blueprint's release-signed deliverable. Release signing requires the owner's authorized signing service, without exposing real keys to tooling here. See [Android app signing](https://developer.android.com/studio/publish/app-signing).

Before claiming Android support, install the signed fixture on two consented test devices, including an entry-level phone and a current API device. Verify offline first launch; the native entry, lesson and back behavior; rotation/process death/background and shared-device relock; app permissions; default-deny navigation; Telugu/Hindi font scaling and TalkBack; printed-vs-misread prices; portable-corrected budget; private plan; repeat-cancel; and a clean install/upgrade. Confirm no network and no persisted sensitive data by ordinary platform inspection. Run those tests with an authorized reviewer; do not substitute desktop viewport results. Compare the production native/framework/PWA options on actual audio lifecycle, accessible Indic rendering, offline actions and install size before extending this fixture into the product.

**Boundaries:** useful subsets of the first journey are implemented; the full web product, persistent offline replay, code-switched voice, drawn bill crop/OCR, validated PDFs, real cross-device auth, policy/provider checks, all blueprint journeys, bundled narration, store/Play declarations and deployment are **not certified by this scaffold**.
