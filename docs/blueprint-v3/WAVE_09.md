# Wave 9: local evidence checklist and exact quote numerals

- Source revision `9f67ceaec6ffe31c3366af4a26f682a8fc1a1202`. ZIP `SahayakAI-evidence-checklist-9f67ceaec6ff.zip`, 402,635 bytes, 27 members. SHA-256 `5de741b4aa8bf604b6eb2b8af2d95b9f0915b80765e1f87cf5adbb7282f6f842`. Independent verification matched 26 listed member hashes, all ZIP CRCs, and all 25 payload hashes in the build manifest.
- Extract all files and open `web/open-business-intake/index.html` in Chrome. Earlier releases remain untouched.
- Build and independent verify each exercised 18 file-entry Chrome 159 runs across five suites: intake (3), evidence (4), quote comparison (4), first-customer (3), cost (4). Each suite covered Telugu at 360x800 and 1366x768 and English at 1280x800; evidence, quote and cost added Hindi at 390x844. The two separate missing-script trials passed in both rounds.
- A supported evidence-needed answer can offer an optional one-topic checklist. It distinguishes selling, operating and delivery roles, keeps missing scope unknown, and suggests what to check without supplying or authenticating a quote, rule, office or lending decision. The original answer remains usable when a checklist dependency is missing. Guarded answers offer no checklist.
- Both quote comparison and cost practice accept actual Telugu, Devanagari, and ASCII digits at the tested locales; they distinguish unknown from explicit zero and do not silently round accepted paise. Exact offered terms and local delivery scope remain required. The preview is fictional, not local market evidence or real finance. It has no new live language, voice, Android, provider, or deployment proof.
- Reproduce verification without rebuilding: `python -B release/evidence-checklist-preview/package.py verify --revision 9f67ceaec6ffe31c3366af4a26f682a8fc1a1202`.

## Continue independently

Keep equal language-pack gates and any sample transcript UI separate from the pinned preview. Preserve founder control, locality-specific evidence and consent boundaries. A practice check never upgrades data to 'verified'.
