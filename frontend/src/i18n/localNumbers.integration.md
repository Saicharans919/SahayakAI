# React numeric fields: extraction and later activation

**Status: review-only source.** `src/i18n/localNumbers.ts` is not imported by the app. Its twelve exact locale keys describe decimal input compatibility, not available languages. It does not change the current Telugu, Hindi and English Founder Canvas gate.

## Single seam for the React app

After the coordinated freeze, replace the numeric definition block and `formatPaise` in `src/features/founder_canvas/model.ts` with imports/re-exports of `exactNumber`, `NumberDraft`, `formatPaise`, and `ExactNumber as CanvasNumber` from `src/i18n/localNumbers.ts`. Keep the React model's `CanvasLocale` / `canvasLocales` and all activation decisions independent. Other Canvas files can continue importing from `model.ts`, including the estimate and written quote; remove the old React scanner/formatter in the same integration, not run both. Keep exact paise as numbers only within the JavaScript safe integer range.

The implemented default lexical grammar matches the existing offline `locale-readiness/local-numbers.js` and pinned Canvas. The old classic-script offline component has a different return shape (paise vs value), allows caller-specified limits (for example, first-customer handover), and belongs to separate archived preview sources. Do not load it via browser globals in the React app or rewrite pinned bytes to share code. If future maintenance unifies those paths, use an explicitly versioned classic adapter with its existing custom-limit and wire-shape tests, not a blind import.

## What changes and what does not

- Exact locale key only. ASCII or the selected decimal script, but not both in one token. Assamese and Bengali share Eastern Nagari digits; Hindi and Marathi share Devanagari. No locale per language inferred from a regional tag or display settings.
- Default domain: quantity 1–500, INR 0–99,999,999 paise, 32 code-unit cap, one literal ASCII dot and up to two paise digits. Empty string stays missing, explicit monetary zero is valid, signed amounts/spacing/grouping are invalid. The formatter's nonnegative safe integer input can exceed the individual field cap, for calculated totals.
- The scanner never replaces authored text, trims during input, normalizes scripts, guesses missing values, or takes a raw string from a provider. Consumers keep the locale attached at the last edit. A display-language switch must not silently re-interpret held text or change another prose field.
- Newly covered contexts need native phrasing, appropriate number/input hints, Tamil and ASCII keyboard/IME tests, re-render/locale-switch and privacy/safety tests on the actual integrated route, and narrow/wide keyboard/screen-reader/device checks before opening a pack. Tamil input support here says nothing about Tamil dictation, ASR or playback.

Run the pure, pinned comparison with `node --test frontend/src/i18n/localNumbers.test.mjs`. It loads only named project Git blobs and the pure implementation; no UI, hardware, provider, installation or external traffic.
