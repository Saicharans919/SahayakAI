/** Closed home_idli.v1 exercise. Integers throughout; not a balance or business API. */
export const fixture = { total_paise: 600000, reserve_paise: 200000, quote_paise: 906700 } as const;
export type Locale = "te" | "hi" | "en";
export type Noise = "unspecified" | "quiet" | "fan";
export type Engine = "typed" | "local-te-IN" | "unavailable";
export type Score = Readonly<{
  turn_id: number; language: Locale | "te-mixed"; noise_profile: Noise; engine_label: Engine;
  slot_match: "match" | "mismatch" | "abstained";
  press_to_ready_ms: number | null; press_to_preview_ms: number | null;
}>;

const commands = [
  ["కాదు, ఇంటి కోసం మూడు వేలు పక్కన పెట్టు.", 300000, "te"],
  ["Actually, home reserve మూడు వేలు. ఈసారి మాత్రమే, remember చేయొద్దు.", 300000, "te-mixed"],
  ["కాదు, ఇంటి కోసం రెండు వేలు పక్కన పెట్టు.", 200000, "te"],
  ["अभ्यास के लिए तीन हजार रुपये अलग रखो।", 300000, "hi"],
  ["अभ्यास के लिए दो हजार रुपये अलग रखो।", 200000, "hi"],
  ["Set aside three thousand rupees in the practice draft.", 300000, "en"],
  ["Set aside two thousand rupees in the practice draft.", 200000, "en"],
] as const;
export const reserveScripts = { te: commands[0][0], hi: commands[3][0], en: commands[5][0] };
// Normalize common punctuation and amount digits; never strip negation or extract a
// plausible number from a longer, possibly conflicting command.
const normalize = (s: string) => s.normalize("NFC").toLowerCase().replace(/[.,!?।]/gu, " ").replace(/\s+/gu, " ").trim();
export function reservePreview(raw: string, engine: Engine, locale: Locale) {
  if (!raw || raw.length > 160 || /[\p{Cc}\p{Cf}]/u.test(raw)) return null;
  if (engine === "unavailable") return null;
  // Only the two named Telugu/V03-mixed test utterances are in the ASR cohort.
  // Hindi/English controls and the alternate reserve are typed controls only.
  const bank = engine === "local-te-IN" ? commands.slice(0, 2) : commands;
  const exact = bank.find(([command]) => normalize(raw) === normalize(command));
  if (exact) return { reserve_paise: exact[1] as number, language: exact[2] };
  // Digits alone are unambiguous only in the *manually edited* reserve slot.
  if (engine !== "typed") return null;
  const scripts = [/[0-9]/u, /[\u0966-\u096f]/u, /[\u0c66-\u0c6f]/u];
  if (scripts.filter(script => script.test(raw)).length !== 1) return null;
  const text = raw.trim().replace(/[౦-౯]/gu, c => String(c.charCodeAt(0) - 0x0c66))
    .replace(/[०-९]/gu, c => String(c.charCodeAt(0) - 0x0966));
  const money = /^₹?\s*(0|[1-9]\d{0,3}|[1-6],\d{3})(?:\.(\d{1,2}))?$/u.exec(text);
  if (!money) return null;
  const paise = Number(money[1].replace(",", "")) * 100 + Number((money[2] || "").padEnd(2, "0"));
  return paise <= fixture.total_paise ? { reserve_paise: paise, language: locale } : null;
}
export function exampleTotals(reserve: number) {
  const available_paise = fixture.total_paise - reserve;
  return { reserve_paise: reserve, available_paise, gap_paise: Math.max(0, fixture.quote_paise - available_paise) };
}
// Explicit allowlist: the export has no arbitrary strings, dates, reserve value,
// transcript, device fingerprint, identity, or links to any other turn/session.
export function scoreJSON(s: Score): string | null {
  const time = (v: unknown) => v === null || (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= 60_000);
  if (!s || !Number.isSafeInteger(s.turn_id) || s.turn_id <= 0 || s.turn_id > 1_000_000
    || !(["te","hi","en","te-mixed"] as const).includes(s.language)
    || !(["quiet","fan","unspecified"] as const).includes(s.noise_profile)
    || !(["typed","local-te-IN","unavailable"] as const).includes(s.engine_label)
    || !(["match","mismatch","abstained"] as const).includes(s.slot_match)
    || !time(s.press_to_ready_ms) || !time(s.press_to_preview_ms)) return null;
  return JSON.stringify({
    turn_id: s.turn_id, language: s.language, noise_profile: s.noise_profile, engine_label: s.engine_label,
    slot_match: s.slot_match, press_to_ready_ms: s.press_to_ready_ms, press_to_preview_ms: s.press_to_preview_ms,
  });
}
