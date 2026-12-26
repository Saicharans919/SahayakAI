import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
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
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
  },
});
