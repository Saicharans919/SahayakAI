# Owner-run Android Chrome practice

Use only your own trusted private Wi-Fi. Put the Windows computer and the Android phone on that network. Find the computer’s **Wi-Fi IPv4 address** in Windows network details. From the SahayakAI project root, substitute it for the placeholder and run:

```powershell
node .\frontend\scripts\founder-local.cjs --phone "YOUR-WIFI-IPv4"
```

This is an explicit phone option; the ordinary launcher still listens on the computer only. The command requires an exact private IPv4 address and binds only to that address. It does not look for interfaces, change the firewall, open Chrome, or start the project backend. If the device cannot connect or Windows asks to change firewall permissions, stop rather than opening the port or switching to a public network.

Open the exact printed **http://** address in an **Incognito tab in Android Chrome**. Keep the complete link private; it grants temporary access to the page and assets. Do not send it through a public link-sharing service. On the phone, choose **Telugu**, then adult fictional practice. Type only: for example, rehearse what to show a first buyer for a made-up tea stall, or plan one fictional farm-direct request through handover. Use no real names, numbers, addresses, quotes, or figures. Don’t sign in, buy, book, or send a message.

The server closes after **10 minutes** or when you press **Ctrl+C** on the computer. Close the Incognito tab when done. The token and random port change for each run. This is unencrypted HTTP on your Wi-Fi: someone able to observe that network may see the access link and page traffic. It is not a privacy boundary for real data, a deployment, an APK, an installable PWA, a voice test, or proof of offline use without the computer. The page disables capture and speech, serves only its own built assets and a synthetic bootstrap, and won’t reach a live service.

To check the token and HTTP policy without opening a LAN listener or a browser, run `node .\frontend\scripts\founder-local.cjs --phone-self-test`. It builds with existing local dependencies, uses 127.0.0.1 only, and removes its temporary build. Passing it does not verify a specific Android handset, wireless network, input method, or screen reader.
