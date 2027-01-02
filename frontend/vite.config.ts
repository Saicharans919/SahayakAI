import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const fictionalStage = process.env.VITE_RENDER_READ_ONLY_STAGING === "true";
const authTestStage = !fictionalStage && process.env.VITE_RENDER_AUTH_TEST === "true";
export default defineConfig(({mode}) => {
  const privateBase=authTestStage&&process.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API!=="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE!=="true"&&process.env.VITE_USE_COOKIE_SESSION==="true"&&process.env.VITE_API_BASE_URL==="";
  const privateLive = mode==="private-planner-proof"&&privateBase&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE==="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION!=="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE!=="true";
  const sessionBase=privateBase&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION==="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE!=="true";
  const privateVoice=mode==="private-planner-voice-proof"&&sessionBase&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE==="true";
  const privateSession=(mode==="private-planner-session-proof"&&sessionBase&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE!=="true")||privateVoice;
  const privateProof=privateLive||privateSession;
  const ownerBase=!fictionalStage&&!authTestStage&&!privateProof&&process.env.VITE_USE_COOKIE_SESSION==="true"&&process.env.VITE_API_BASE_URL===""&&
    process.env.VITE_ENABLE_FOUNDER_PLANNER_LOCAL_API!=="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_UI_FIXTURE!=="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE!=="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION!=="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE!=="true";
  const ownerLive=mode==="authenticated-owner-planner"&&ownerBase&&process.env.VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE==="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST!=="true";
  const ownerContractTest=mode==="owner-planner-contract-test"&&ownerBase&&process.env.VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST==="true"&&process.env.VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE!=="true";
  if((mode==="authenticated-owner-planner"&&!ownerLive)||(mode==="owner-planner-contract-test"&&!ownerContractTest))throw new Error("Owner planner build requires the explicit isolated profile flags.");
  if((mode==="private-planner-proof"||mode==="private-planner-session-proof"||mode==="private-planner-voice-proof")&&!privateProof)throw new Error("Private planner proof requires explicit isolated build flags.");
  return {
  // One explicit process build flag controls both application mode and transport
  // aliases. A Vite env-file value alone cannot enable a fictional session
  // without its isolated storage/network boundary. Ordinary builds are false.
  define: {
    "import.meta.env.VITE_RENDER_READ_ONLY_STAGING": JSON.stringify(fictionalStage ? "true" : "false"),
    "import.meta.env.VITE_RENDER_AUTH_TEST": JSON.stringify(authTestStage ? "true" : "false"),
    "import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_LIVE": JSON.stringify(privateLive ? "true" : "false"),
    "import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_SESSION": JSON.stringify(privateSession ? "true" : "false"),
    "import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_PRIVATE_VOICE": JSON.stringify(privateVoice ? "true" : "false"),
    "import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_AUTHENTICATED_LIVE": JSON.stringify(ownerLive ? "true" : "false"),
    "import.meta.env.VITE_ENABLE_FOUNDER_PLANNER_OWNER_CONTRACT_TEST": JSON.stringify(ownerContractTest ? "true" : "false"),
    ...(fictionalStage ? {
    "window.localStorage": "globalThis.__sahayakDemoLocal",
    "window.sessionStorage": "globalThis.__sahayakDemoSession",
    "fetch": "globalThis.__sahayakDemoFetch",
    "window.fetch": "globalThis.__sahayakDemoFetch",
    "window.open": "globalThis.__sahayakDemoNoOpen",
    "navigator.clipboard": "globalThis.__sahayakDemoNoClipboard",
    "navigator.share": "globalThis.__sahayakDemoFetch",
    "navigator.sendBeacon": "globalThis.__sahayakDemoNoOpen",
    } : {}),
  },
  envDir: "..",
  plugins: [
    react(),
    // Use the installed app emblem as the browser icon too. The explicitly
    // isolated proof profiles and token-scoped phone launcher do not get this
    // tag (the phone launcher supplies its own plugin list and no publicDir).
    ...(!privateProof ? [{
      name: "sahayakai-brand-favicon",
      transformIndexHtml: () => [{
        tag: "link",
        attrs: { rel: "icon", type: "image/svg+xml", href: "/icon.svg" },
        injectTo: "head" as const,
      }],
    }] : []),
    ...(!privateProof&&!ownerContractTest ? [VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "SahayakAI · సహాయక్ AI",
        short_name: "SahayakAI",
        description: "Voice-first everyday business helper for Indian micro-entrepreneurs",
        theme_color: "#0e5e56",
        background_color: "#faf8f3",
        display: "standalone",
        lang: "te",
        icons: [
          {
            src: "icon.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,woff,woff2}"],
        // Public fictional hosting: online root navigations must request the
        // current build, not an older precached index. Keep the installed
        // precache as an offline fallback, never persist user state/content.
        ...(fictionalStage || authTestStage || ownerLive ? {
          directoryIndex: null,
          navigateFallback: null,
          runtimeCaching: [{urlPattern: ({request,url}) => request.mode === "navigate" && url.origin === self.location.origin && url.pathname === "/",
            handler: "NetworkOnly" as const, options:{precacheFallback:{fallbackURL:"/index.html"}}}],
        } : {}),
      },
    })] : []),
  ],
  server: {
    port: 5173,
    host: privateProof||ownerContractTest ? "127.0.0.1" : true,
  },
  };
});
