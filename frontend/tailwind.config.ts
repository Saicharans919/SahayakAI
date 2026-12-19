import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-active)", "system-ui", "-apple-system", "sans-serif"],
      },
      colors: {
        canvas: "var(--canvas)",
        backdrop: "var(--backdrop)",
        surface: "var(--canvas)",
        surfaceRaised: "var(--surface)",
        surfaceSubtle: "var(--surface-subtle)",
        ink: "var(--ink)",
        inkMuted: "var(--ink-muted)",
        primary: "var(--primary)",
        primaryHover: "var(--primary-hover)",
        primarySoft: "var(--primary-soft)",
        primaryInk: "var(--primary-ink)",
        voiceAccent: "var(--voice-accent)",
        voiceAccentHover: "var(--voice-accent-hover)",
        voiceAccentInk: "var(--voice-accent-ink)",
        accent: "var(--caution)",
        accentInk: "var(--caution-solid-ink)",
        danger: "var(--danger)",
        dangerSoft: "var(--danger-soft)",
        dangerInk: "var(--danger-ink)",
        dangerSolidInk: "var(--danger-solid-ink)",
        borderSubtle: "var(--border)",
        borderStrong: "var(--border-strong)",
        practiceBg: "var(--caution-soft)",
        practiceInk: "var(--caution-ink)",
      },
    },
  },
  plugins: [],
} satisfies Config;
