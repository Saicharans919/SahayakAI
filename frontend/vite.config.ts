import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const fictionalStage = process.env.VITE_RENDER_READ_ONLY_STAGING === "true";
const authTestStage = !fictionalStage && process.env.VITE_RENDER_AUTH_TEST === "true";
export default defineConfig({
  // One explicit process build flag controls both application mode and transport
  // aliases. A Vite env-file value alone cannot enable a fictional session
  // without its isolated storage/network boundary. Ordinary builds are false.
  define: {
    "import.meta.env.VITE_RENDER_READ_ONLY_STAGING": JSON.stringify(fictionalStage ? "true" : "false"),
    "import.meta.env.VITE_RENDER_AUTH_TEST": JSON.stringify(authTestStage ? "true" : "false"),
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
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "SahayakAI · సహాయక్ AI",
        short_name: "SahayakAI",
        description: "Voice-first everyday business helper for Indian micro-entrepreneurs",
        theme_color: "#15663E",
        background_color: "#FAF7F2",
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
        ...(fictionalStage || authTestStage ? {
          directoryIndex: null,
          navigateFallback: null,
          runtimeCaching: [{urlPattern: ({request,url}) => request.mode === "navigate" && url.origin === self.location.origin && url.pathname === "/",
            handler: "NetworkOnly" as const, options:{precacheFallback:{fallbackURL:"/index.html"}}}],
        } : {}),
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
  },
});
