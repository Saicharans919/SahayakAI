# Locale parity: pinned copy and tested scope

This is a source inventory, not a readiness score. The [same release bar](../LANGUAGE_PACK_PARITY.md) applies to all twelve locales. Telugu, Hindi and English are first in sequence, not exempt from native, device or speech review.

## Revisions

| Scope | Exact source revision |
| --- | --- |
| Wave 6 integrated source (earlier intake and companion drafts) | `e3db06e84173add4e729f2d411f8b1966588c01a` |
| Wave 8 cost source and next-step intake additions | `34aa9ede99c0995cf18471111c4ddb78ca053a25` |
| [Wave 9](../WAVE_09.md), inventory target below | `9f67ceaec6ffe31c3366af4a26f682a8fc1a1202` |
| [Wave 10](../WAVE_10.md), written-quote review | `07a11d5846fc84f0ce618aecaad0daff34c0e202` |
| [Wave 11](../WAVE_11.md), first-order close | `4f4b50d1198fbebcf0ffdab9d9c0215274cfd1d4` |
| [Wave 12](../WAVE_12.md), vernacular and local numbers | `68fcabb72cbfb26ded3a01990109492d746d1ddc` |
| [Wave 13](../WAVE_13.md), founder-control build and independently verified archive | `c104febd479990a16d25a9970d32abeb57e92ed8` |
| Post-Wave 13 tracked draft inventory below | `90be10e1c9f6d5b7bf813b0343f6cbe1db905bf8` |

## Wave 9-scope copy at the post-Wave 13 inventory pin

**B** = bundled in the offline preview, not a draft or a readiness claim. **D9** = unreleased copy and test pair explicitly pinned to Wave 9. **D6/D8** = paired older draft; the scoped source is byte-identical at Wave 9. **Split** = draft/test files cover the static key inventory across the components below, not a merged or enabled pack. **—** = no tracked draft pair in this pin. The numbers in the headings count dictionary keys, not UI tests.

| Locale | Extra digits in pure parser | Intake 88 | Operations 62 | Quotes 72 | First customer host 79 | Result view 54 | Cost host 23 | Worksheet 88 | Evidence view 43 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Telugu (`te`) | Telugu | B | B | B | B | B | B | B | B |
| Hindi (`hi`) | Devanagari | B | B | B | B | B | B | B | B |
| English (`en`) | None; ASCII | B | B | B | B | B | B | B | B |
| Tamil (`ta`) | Tamil decimal | Split | D6 | Split | D6 | D6 | D8 | D8 | D9 |
| Kannada (`kn`) | Kannada | Split | D6 | Split | D6 | D6 | D8 | D8 | D9 |
| Malayalam (`ml`) | Malayalam | Split | D6 | Split | D6 | D6 | D8 | D8 | D9 |
| Marathi (`mr`) | Devanagari | D9 | D9 | D9 | D9 | D9 | D9 | D9 | D9 |
| Bengali (`bn`) | Bengali | D9 | D9 | D9 | D9 | D9 | D9 | D9 | D9 |
| Gujarati (`gu`) | Gujarati | D9 | D9 | D9 | D9 | D9 | D9 | — | D9 |
| Punjabi (`pa`) | Gurmukhi | D9 | — | — | — | — | — | — | — |
| Odia (`or`) | Odia | — | — | — | — | — | — | — | — |
| Assamese (`as`) | Bengali–Assamese | — | — | — | — | — | — | — | — |

The [paired drafts](../../../frontend/locale-readiness/drafts/) for `ta`/`kn`/`ml` split intake into 72 base, 12 Wave 8 next-step and four Wave 9 evidence-handoff strings; the last file also supplies the separate 43-key evidence view. Their quote scope combines 67 earlier keys with a shared five-key numeric delta. Pure [number parsing](../../../frontend/locale-readiness/local-numbers.js) also accepts ASCII for all twelve. A script mapping or draft parity test does not enable a locale, prove product typing or validate displayed currency. The Punjabi intake pair was committed after the Wave 13 build; it is not in that ZIP.

## What the later previews do not inherit

- **Waves 10–11:** intake added three written-quote and three first-order handoff strings (88 → 94), plus separate written-quote review (70 keys) and first-order close (47). Tamil (466932f, 60f0106), Kannada (b9fb2e4, e214e65) and Malayalam (ab3a954, 0537669) now have exact-key inactive draft pairs for these additions. No runtime or native-acceptance claim follows from them. Unchanged old dictionary keys do not carry over review of the new inline mounts and transitions.
- **Wave 12:** first-customer host grew from 79 to 86 with seven number hints, error and edit strings. The tested time/quantity path accepts Telugu, Devanagari or ASCII as appropriate, not the other locales' scripts in the active host. Bounded typed first-buyer/current-rate/loan cues and local-script privacy checks are separate from translated UI, not broad language understanding.
- **Wave 13:** intake grew from 94 to 99 with five typed-clear confirmation strings. Exact typed requests in the three active locales require a separate Clear choice; Keep or Escape leaves the practice intact. The bounded new setup, workflow and office routes give only planning or evidence-needed states. They add neither other-language routing nor addresses, actual prices, rules or permissions. The Wave 9 inactive drafts cover neither these strings nor later typed behavior. The separate Tamil late-preview draft (077766d) covers seven Wave 12 number strings, five Wave 13 clear-confirmation strings, and eight Wave 14 delivery strings. Kannada (e214e65) and Malayalam (0537669) have matching source-only scopes. None adds runtime bindings, typed-clear aliases, or routing proof. Wave 15 adds optional clarification and companion-language wording; inactive packs do not yet cover that release delta.

## Evidence actually observed

- **Bundled Telugu, Hindi and English:** [Wave 12](../WAVE_12.md) recorded 38 desktop Chrome journeys and nine separate omissions in both build and independent verification. Wave 13 independently repeated the build's 42 offline Chrome journeys across eleven suites and ten separate missing-script trials from the saved ZIP. Telugu ran at 360×800 and 1366×768, English at 1280×800; Hindi ran at 390×844 except in the ordinary-intake and ordinary first-customer suites. Hindi *was* included in dedicated typed-routing, privacy, typed-clear and handover-number tests. Some small Telugu cases used 200% CSS text/reflow. Numeric tests use Telugu, Devanagari and ASCII in the corresponding locales. Quote/cost display uses `en-IN` currency formatting, not a native-digit display test. These are bounded scripted desktop cases, not native wording signoff, actual phone/IME use, accessibility certification or speech testing.
- **Tamil, private fixture only:** the [review entry](../../../frontend/locale-readiness/fixtures/tamil-evidence-review/README.md) was run successfully before commit `eab84eb9b6d15ac907ecdbb242baf6ccb8f48af9` in Chrome 159.0.8154.112. It rendered all 52 exact Wave 9 strings (4 host, 43 evidence view, 5 quote number) at 360×800 with 200% root text and 1280×800 at 100%. Keyboard/focus, scripted role/blocked/missing states and layout passed with no observed page network, storage or sensor events. Preset Tamil and ASCII tokens used the actual pinned parser (including unknown vs zero); this did **not** exercise free-form Tamil typing/IME, the active router, whole journey, OS-level egress, native review, devices or speech. The fixture is not in the picker or release ZIP.

## Next review

After this matrix's pin, source-only draft checks passed for the Gujarati cost worksheet (88 Wave 9 keys, c4b72ea) and the Odia and Assamese operating rehearsal views (62 Wave 9 keys each, 6a83450 and 8a8437a). The Odia and Assamese intake drafts (88 keys each) also landed after the matrix. These changes leave the active picker and saved ZIP unchanged.

The private [Tamil Wave 10–14 fixture](../../../frontend/locale-readiness/fixtures/tamil-late-review/README.md) (0a62d45) independently passed Chrome 159 at 360×800 with 200% text and 1280×800 at normal size. It displays all 143 exact new strings and exercises five preset flows, keyboard focus, and the pinned pure number parser. It is not an active Tamil route, real device/IME test or language signoff. Start qualified native review with the two Tamil fixtures before considering activation. Before any selector change, require complete current bindings plus native-written prompts, retained authored text through locale changes, keyboard/focus and narrow/wide/enlarged rendering, actual devices/IME and assistive technology. Keep offline ASR **and** TTS as separate consented [voice gates](../VOICE_GATE.md), with no silent cloud fallback or cross-locale substitution. Apply this sequence to every pack; no draft is production-enabled by this inventory.
