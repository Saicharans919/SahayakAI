# Marathi Plan Review copy check

From the root of SahayakAI, run:

```powershell
node .\frontend\scripts\founder-marathi-review.cjs
```

Open the printed **127.0.0.1** address in a fresh Chrome Guest window. The command never launches Chrome or starts the project backend. Press **Ctrl+C** to stop; it also stops after 20 minutes. It serves only the separately built review page and its local assets, with no persistent browser state. There are no settings to enable or accounts to sign in to.

This page uses the real Founder Canvas **Plan Review** markup. This review build uses current Marathi Plan Review, operating-status, and next-action labels. The five fixtures do not cover the live Trial button or every customer decision. Choose one of five made-up states to compare the wording or the hidden-text view. Buttons do not navigate to app steps; selecting Skip only changes the current example. Reload restores the original example.

The draft is **not a language launch or a native review sign-off**. It does not test the rest of Founder Canvas, phone input, screen readers, speech or Android. The main app's locale and access gates are unchanged.

```powershell
node .\frontend\scripts\founder-marathi-review.cjs --self-test
node .\frontend\scripts\founder-marathi-review.cjs --browser-test
```

The first checks the built content and loopback boundary. The second additionally checks Windows Chrome in a fresh temporary profile at 320 px and 200% root text, the five states, keyboard focus, and local Devanagari font rendering when the existing font package is present. Neither requires an install or a live service. The launcher does not load dotenv, the app shell, or the PWA config. Temporary files are limited to a unique ignored directory under `frontend/test-results` and removed on a clean stop.
