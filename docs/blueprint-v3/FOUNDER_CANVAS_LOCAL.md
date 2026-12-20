# Run the real Founder Canvas locally

From the SahayakAI project root in PowerShell, run:

```powershell
node .\frontend\scripts\founder-local.cjs
```

Wait for it to print an address. Open a **new Chrome Guest window** and paste that address into the address bar. The command won’t open Chrome for you. Select Telugu, Hindi, or English, then choose adult fictional practice. Use made-up details and stay in the typed Founder Canvas. Don’t sign in.

Press **Ctrl+C** in PowerShell to stop. It also stops after **20 minutes** and removes its temporary build. Close the Guest window when you’re done.

This is the real internal React app on this computer only, not a deployment. It uses a random `127.0.0.1` port, does not load `.env`, and will not start the project backend. The launcher serves only compiled app assets and a synthetic configuration response. It disables service-worker install, speech, capture, and external app requests. There’s no live account, market lookup, voice, Android, or fresh offline-install test.

The existing Node/Vite checkout must already be set up; the command installs nothing. To run the same build and perform an HTTP/guard/cleanup check without opening Chrome: `node .\frontend\scripts\founder-local.cjs --self-test`.
