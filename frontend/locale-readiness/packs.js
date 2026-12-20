/* Locale readiness validator. Accept only the build/release team's internal
 * evidence manifest, never a request, untrusted client state or a model claim.
 * A well-formed record references human or release-runner evidence; this code
 * does not authenticate signoff, open artifacts, translate or run browsers.
 * No provider dispatch or UX/router logic. Preserving authored context when
 * someone changes language mid-journey is an app-level acceptance requirement.
 */
(function install(root, create) {
  const api = create();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.LocaleReadiness = api;
})(globalThis, function createLocaleReadiness() {
  "use strict";

  // Alphabetic inventory, not a release priority. All languages use the same gates.
  const plannedLocales = Object.freeze(["as", "bn", "en", "gu", "hi", "kn", "ml", "mr", "or", "pa", "ta", "te"]);
  const explicitFallbacks = new Set(["te", "hi", "en"]);
  const checks = Object.freeze({
    nativeCopy: ["allRequiredCopy", "everydayLanguage", "meaningAndPrivacy"],
    cli: ["keyCoverage", "placeholderParity", "journeyContracts"],
    rendered: ["narrow", "wide", "enlargedText", "legibleScript", "keyboardJourney"],
    tts: ["correctLanguage", "intelligibleSpeech", "offline", "stopControl"],
    asr: ["correctLanguage", "representativeUtterances", "offline", "permissionDenialFallback"],
  });
  const freeze = Object.freeze;
  const object = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const ref = (x) => typeof x === "string" && x === x.trim() && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/.test(x);
  const textValue = (x) => typeof x === "string" && x.trim() !== ""
    && !/^(?:TODO|TBD|NOT[ _-]TRANSLATED|MISSING[ _-]COPY)$/iu.test(x.trim())
    && !x.includes("\uFFFD");
  const own = (o, key) => object(o) && Object.hasOwn(o, key) ? o[key] : undefined;

  function requiredKeyset(keys) {
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > 2000) return null;
    const list = Array.from(keys);
    if (!list.every(ref) || new Set(list).size !== list.length) return null;
    return [...list].sort().join("|");
  }

  function proof(record, kind, bound) {
    if (!object(record) || record.status !== "verified" || !ref(record.artifactRef)
        || !Object.keys(bound).every((key) => record[key] === bound[key])
        || !checks[kind].every((key) => own(record.checks, key) === true)) return false;
    if (kind === "nativeCopy") return record.method === "native_human_review";
    if (kind === "cli") return record.method === "offline_cli";
    // Running browser automation from a CLI is fine; raw JS/CLI/DOM-emulator
    // checks alone are not evidence of rendered layout.
    if (kind === "rendered") return ["rendered_browser", "cli_driven_rendered_browser"].includes(record.method);
    return record.method === "offline_on_device"
      && ["browser", "device"].includes(record.runner);
  }

  function readPack(pack, locale, scope) {
    const scoped = scope !== null && object(pack) && pack.locale === locale
      && pack.surface === scope.surface && pack.surfaceRevision === scope.surfaceRevision
      && ref(pack.packRevision);
    const flags = freeze({
      pack: scoped && own(pack.flags, "pack") === true,
      text: scoped && own(pack.flags, "text") === true,
      tts: scoped && own(pack.flags, "tts") === true,
      asr: scoped && own(pack.flags, "asr") === true,
    });
    const binding = scoped
      ? { surface: scope.surface, surfaceRevision: scope.surfaceRevision,
        locale, packRevision: pack.packRevision, keyset: scope.keyset }
      : null;
    const completeText = scoped && scope.keys.every((key) => textValue(own(pack.strings, key)));
    const verified = (kind) => scoped && proof(own(pack.evidence, kind), kind, binding);
    const nativeCopyVerified = verified("nativeCopy");
    const cliVerified = verified("cli");
    const renderedLayoutVerified = verified("rendered");
    const textReady = completeText && nativeCopyVerified && cliVerified && renderedLayoutVerified;
    const localTtsVerified = verified("tts");
    const localAsrVerified = verified("asr");
    const textEnabled = textReady && flags.pack && flags.text;
    const ttsReady = textReady && localTtsVerified;
    const asrReady = textReady && localAsrVerified;
    // Per-channel fields are diagnostics. Only a complete placed journey is
    // selectable, so no unfinished text-only or one-direction voice pack appears.
    const released = textEnabled && ttsReady && asrReady && flags.tts && flags.asr;
    return freeze({
      inScope: scoped, completeText, nativeCopyVerified, cliVerified, renderedLayoutVerified,
      textReady, localTtsVerified, localAsrVerified, ttsReady, asrReady, flags, released,
    });
  }

  function evaluate(input) {
    const config = object(input) ? input : {};
    const keyset = requiredKeyset(config.requiredKeys);
    const scope = ref(config.surface) && ref(config.surfaceRevision) && keyset !== null
      ? { surface: config.surface, surfaceRevision: config.surfaceRevision,
        keys: Array.from(config.requiredKeys), keyset }
      : null;
    const packs = freeze(Object.fromEntries(plannedLocales.map((locale) =>
      [locale, readPack(own(config.packs, locale), locale, scope)])));
    const releasedLocales = freeze(plannedLocales.filter((locale) => packs[locale].released));

    const requested = plannedLocales.includes(config.requestedLocale) ? config.requestedLocale : null;
    const fallback = explicitFallbacks.has(config.fallbackLocale) ? config.fallbackLocale : null;
    let selectionMode = "unavailable";
    let selectedLocale = null;
    if (requested !== null && packs[requested].released) {
      selectedLocale = requested;
      selectionMode = "requested";
    } else if (fallback !== null && packs[fallback].released) {
      selectedLocale = fallback;
      selectionMode = "explicit_fallback";
    }
    // Even when the operator selects a viable fallback label, do not switch a
    // mic or TTS session behind the scenes. The app must select that language
    // explicitly for speech again, preserving the user's authored text.
    return freeze({
      surface: scope === null ? null : scope.surface,
      packs,
      releasedLocales,
      selection: freeze({
        requestedLocale: requested,
        selectedLocale,
        mode: selectionMode,
        textReady: selectedLocale !== null,
        localTtsReady: selectionMode === "requested",
        localAsrReady: selectionMode === "requested",
        reselectForSpeech: selectionMode === "explicit_fallback",
      }),
    });
  }

  return freeze({ evaluate, plannedLocales });
});
