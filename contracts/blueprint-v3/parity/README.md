# Browser / Android asset cash rehearsal parity

This is a targeted regression check for two synthetic home_idli.v1 surfaces.
It does not change the released web ZIP, either entry point or the canonical
fixture.

From the repository root, with the existing frontend Playwright dependency and
desktop Chrome installed:

    node contracts/blueprint-v3/parity/run.cjs
    python contracts/blueprint-v3/parity/check_archives.py --web-zip D:/Projects/SahayakAI-Releases/SahayakAI-web-1cb50266c5bc.zip
    # Optional, once there is an actual APK built from this checkout:
    python contracts/blueprint-v3/parity/check_archives.py --apk <actual-apk-path>

The runtime test opens the real web file entry and the independently authored
Android web content in fresh offline Chrome contexts. Android's exact source
asset paths are fulfilled in-process from disk at the app-assets origin; no
network, website or server is involved. The runner compares the web's two source
fixture projections with the canonical fixture, supplies the exact canonical
fixture bytes to the Android assets, and checks both rendered transitions
against the expected case values. The archive check independently verifies
the existing artifact's assets against the checkout. An archive check is not
another runtime test. It does not install, sign or compile an APK.

Compared on both: initial balance and reserve, corrected reserve and bill gap,
explicit baseline restore, printed quote and warning, corrected receipt, cancel,
retry and unchanged budget. Browser storage remained empty and neither script
requested an external service under these scenarios. There is no real cashbook,
approval service or finance transaction in these tests.

**Intentional current differences:** The web displays the computed mismatched
quote before manual correction. Android displays the misread and printed unit
prices, then returns to the reviewed bill without showing the mismatched
aggregate. Android's cancellation retry restarts at budget; web retry reopens
the quote. The source also has a reported-paid rehearsal on web but no such
action on Android; this runner does not test that web-only path. This is not
whole-journey or full feature parity, Android WebView/device/assistive technology
evidence, or field usability validation.
