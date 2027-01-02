import {reportedHours} from "../features/cofounder_context/personal-context";
import { flushSync } from "react-dom";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  apiClient,
  ApiError,
  COOKIE_SESSION_SENTINEL,
  clearActiveCsrfToken,
  getActiveCsrfToken,
  isCookieSessionMode,
  setActiveCsrfToken,
  type AuthTokenResponse,
  type BootstrapConfigResponse,
  type CapitalFirewallStatusResponse,
  type ConsentRecordResponse,
  type DomainPackConfig,
  type QaPersonaResetResponse,
} from "../api/client";
import type { SessionPhase } from "../api/requestPolicy";
import { resolveEnabledLanguage, toBcp47Language, type Language } from "../i18n";
import { DEFAULT_SLICE_FLAGS, FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { ensureLanguageFontLoaded } from "../i18n/fontLoader";
import { SAHAYAK_LOGOUT_SIGNAL_KEY } from "../offline/cachePurge";
import { emitSyncUpdated, getOfflineDb } from "../offline/db";
import { setOfflineSyncOwner } from "../offline/syncWorker";
import { COFOUNDER_STORAGE_KEY } from "./coFounderStore";
import { audioController } from "../voice/audioController";
import { useInactivityLock } from "./useInactivityLock";
import {TestOrderRecoveryScope} from "../features/order_ledger/test-recovery";

export type ThemeMode = "light" | "dark" | "high-contrast";

export const TOKEN_STORAGE_KEY = "sahayak_auth_token";
export const LANG_STORAGE_KEY = "sahayak_lang";
export const THEME_STORAGE_KEY = "sahayak_theme";
export const LOCKED_STORAGE_KEY = "sahayak_session_locked";
export const HAS_PIN_STORAGE_KEY = "sahayak_has_pin";
export const SLOW_VOICE_STORAGE_KEY = "sahayak_slow_voice";

export interface CapitalFirewallViewState {
  totalSavingsInr: number;
  householdReserveInr: number;
  businessLimitInr: number;
  spentSoFarInr: number;
  remainingLimitInr: number;
  exceedsBusinessLimit: boolean;
  hydrated: boolean;
}

export interface SessionContextValue {
  phase: SessionPhase;
  generation: number;
  /** In-memory test-account ledger references; never stored across sessions. */
  testOrderRecovery?:TestOrderRecoveryScope;
  authToken: string | null;
  founderId: string | null;
  founderName: string;
  hasPin: boolean;
  inactivityTimeoutSec: number;
  language: Language | null;
  effectiveLanguage: Language;
  theme: ThemeMode;
  silentMode: boolean;
  slowVoice: boolean;
  practiceMode: boolean;
  hideAmounts: boolean;
  bootstrap: BootstrapConfigResponse | null;
  sliceFlags: Record<string, boolean>;
  domainPacks: DomainPackConfig[];
  consents: ConsentRecordResponse[];
  capitalFirewall: CapitalFirewallViewState | null;
  hydrating: boolean;
  selectLanguage: (lang: Language, persistRemote?: boolean) => void;
  setTheme: (next: ThemeMode) => void;
  setSilentMode: (next: boolean) => void;
  toggleSilentMode: () => void;
  setSlowVoice: (next: boolean) => void;
  toggleSlowVoice: () => void;
  setPracticeMode: (next: boolean) => void;
  togglePracticeMode: () => void;
  setHideAmounts: (next: boolean) => void;
  toggleHideAmounts: () => void;
  lockNow: () => void;
  unlockSession: () => void;
  setSessionFromAuth: (res: AuthTokenResponse) => void;
  setSessionFromQaReset: (res: QaPersonaResetResponse) => void;
  refreshAccount: () => Promise<void>;
  refreshCapitalFirewall: () => Promise<CapitalFirewallStatusResponse | null>;
  refreshConsents: () => Promise<void>;
  logoutAndPurge: () => Promise<void>;
  /** Test-only local retirement when an exact server read shows a different cookie owner. */
  retireMismatchedOwner?: () => Promise<void>;
  setHasPin: (next: boolean) => void;
  setInactivityTimeoutSec: (sec: number) => void;
  setSliceFlags: (flags: Record<string, boolean>) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function ownerPrivacyKey(key: string, owner: string): string {
  return key + ":" + encodeURIComponent(owner);
}

let privacySequence = 0;
const nextPrivacySignal = () => `${Date.now()}:${++privacySequence}`;

function storeTabLock() {
  try { window.sessionStorage.setItem(LOCKED_STORAGE_KEY, "1"); } catch { /* best effort */ }
}

function clearTabLock() {
  try { window.sessionStorage.removeItem(LOCKED_STORAGE_KEY); } catch { /* best effort */ }
}

function ownerLocked(owner: string): boolean {
  try { return Boolean(window.localStorage.getItem(ownerPrivacyKey(LOCKED_STORAGE_KEY, owner))); }
  catch { return false; }
}

async function purgeOwnerRecords(owner: string): Promise<void> {
  const db = await getOfflineDb();
  const names = ["pending_operations", "drafts", "receipts"] as const;
  const tx = db.transaction(names, "readwrite");
  for (const name of names) {
    const index = tx.objectStore(name).index("by-owner");
    let cursor = await index.openCursor(IDBKeyRange.only(owner));
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }
  }
  await tx.done;
  emitSyncUpdated();
}

function readStoredLocked(): boolean {
  try {
    return window.sessionStorage.getItem(LOCKED_STORAGE_KEY) === "1" ||
      window.localStorage.getItem(LOCKED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readStoredHasPin(): boolean {
  try {
    return window.localStorage.getItem(HAS_PIN_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readStoredSlowVoice(): boolean {
  try {
    return window.localStorage.getItem(SLOW_VOICE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readStoredLang(betaEnabled: boolean): Language | null {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return resolveEnabledLanguage(raw, betaEnabled);
  } catch {
    return null;
  }
}

function readStoredTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "dark" || raw === "high-contrast" || raw === "light") {
      return raw;
    }
  } catch {
    // Ignore storage issues
  }
  return "light";
}

interface SessionProviderProps {
  children: ReactNode;
  initialLanguage?: Language | null;
  initialSliceFlags?: Record<string, boolean>;
  /** Deliberate owner entry starts without any previous device credential. */
  requireFreshAuth?: boolean;
  onProfileHydrated?: (profile: {
    businessCategory: DomainPackConfig["business_category"];
    entryMode: "start_new" | "already_running";
    unitLabel: string;
    offeringName: string;
    dailyHours: number|null;
    skills: string[];
    equipment: string[];
    confirmed: boolean;
    firewall: CapitalFirewallStatusResponse | null;
  }, ownerId: string, sessionGeneration: number) => void;
}

function LiveSessionProvider({
  children,
  initialLanguage,
  initialSliceFlags,
  requireFreshAuth = false,
  onProfileHydrated,
}: SessionProviderProps) {
  const cookieMode = isCookieSessionMode();
  const [authToken, setAuthToken] = useState<string | null>(
    () => (requireFreshAuth || cookieMode ? null : readStoredToken()),
  );
  // P0 fix: persist locked state across page refreshes so F5 NEVER bypasses PIN!
  const [phase, setPhase] = useState<SessionPhase>(() => {
    if (requireFreshAuth) return "guest";
    if (readStoredLocked()) return "locked";
    if (cookieMode) return "guest";
    return readStoredToken() ? "authenticated" : "guest";
  });
  const [generation, setGeneration] = useState(1);
  const generationRef = useRef(1);

  const [founderId, setFounderId] = useState<string | null>(null);
  const testRecovery=useRef<{owner:string;generation:number;scope:TestOrderRecoveryScope}|null>(null);
  const recoveryOwner=import.meta.env.VITE_RENDER_AUTH_TEST==="true"&&phase==="authenticated"&&authToken===COOKIE_SESSION_SENTINEL&&
    (founderId==="a1000000-0000-4000-8000-000000000001"||founderId==="a1000000-0000-4000-8000-000000000002")?founderId:null;
  if(testRecovery.current&&(testRecovery.current.owner!==recoveryOwner||testRecovery.current.generation!==generation)){
    testRecovery.current.scope.retire();testRecovery.current=null;
  }
  if(recoveryOwner&&!testRecovery.current)testRecovery.current={owner:recoveryOwner,generation,scope:new TestOrderRecoveryScope()};

  const [founderName, setFounderName] = useState("");
  const [hasPin, setHasPinState] = useState<boolean>(() => !requireFreshAuth && readStoredHasPin());
  const [inactivityTimeoutSec, setInactivityTimeoutSec] = useState(300);

  // Explicit fixture/QA opt-in only. The stored locale, account preference and
  // bootstrap response cannot enable an inactive draft language.
  const betaEnabled = initialSliceFlags?.ENABLE_BETA_LANGUAGES === true;
  const [selectedLanguage, setLanguage] = useState<Language | null>(() =>
    initialLanguage !== undefined
      ? resolveEnabledLanguage(initialLanguage, betaEnabled)
      : requireFreshAuth ? null : readStoredLang(betaEnabled),
  );
  const language = resolveEnabledLanguage(selectedLanguage, betaEnabled);
  const betaEnabledRef = useRef(betaEnabled);
  betaEnabledRef.current = betaEnabled;
  const explicitSessionLangRef = useRef(false);
  const [theme, setThemeState] = useState<ThemeMode>(() => requireFreshAuth ? "light" : readStoredTheme());
  const [silentMode, setSilentMode] = useState(false);
  const [slowVoice, setSlowVoiceState] = useState<boolean>(() => !requireFreshAuth && readStoredSlowVoice());
  const [practiceMode, setPracticeModeState] = useState(false);
  const deferredPrivacy = useRef<"lock" | "logout" | null>(null);
  const unlockGeneration = useRef<number | null>(null);
  const signingOut = useRef(false);
  const [hideAmounts, setHideAmounts] = useState(false);

  const [bootstrap, setBootstrap] = useState<BootstrapConfigResponse | null>(null);
  const [rawSliceFlags, setSliceFlags] = useState<Record<string, boolean>>(
    initialSliceFlags ?? DEFAULT_SLICE_FLAGS,
  );
  const sliceFlags = useMemo(
    () => ({ ...rawSliceFlags, ENABLE_BETA_LANGUAGES: betaEnabled }),
    [rawSliceFlags, betaEnabled],
  );
  const [domainPacks, setDomainPacks] = useState<DomainPackConfig[]>(FALLBACK_DOMAIN_PACKS);
  const [consents, setConsents] = useState<ConsentRecordResponse[]>([]);
  const [capitalFirewall, setCapitalFirewall] = useState<CapitalFirewallViewState | null>(null);
  const [hydrating, setHydrating] = useState(false);

  const effectiveLanguage: Language = language ?? "en";

  const onProfileHydratedRef = useRef(onProfileHydrated);
  onProfileHydratedRef.current = onProfileHydrated;

  const setHasPin = useCallback((next: boolean) => {
    setHasPinState(next);
    try {
      if (next) {
        window.localStorage.setItem(HAS_PIN_STORAGE_KEY, "1");
      } else {
        window.localStorage.removeItem(HAS_PIN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setSlowVoice = useCallback((next: boolean) => {
    setSlowVoiceState(next);
    try {
      window.localStorage.setItem(SLOW_VOICE_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleSlowVoice = useCallback(() => {
    setSlowVoiceState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SLOW_VOICE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const bumpGeneration = useCallback(() => {
    testRecovery.current?.scope.retire();testRecovery.current=null;
    generationRef.current += 1;
    setGeneration(generationRef.current);
    return generationRef.current;
  }, []);

  const enterLock = useCallback(() => {
    storeTabLock();
    unlockGeneration.current = null;
    clearActiveCsrfToken();
    audioController.stop(true);
    setOfflineSyncOwner(null);
    bumpGeneration();
    setHydrating(false);
    setConsents([]);
    setPhase("locked");
  }, [bumpGeneration]);

  const deactivateSession = useCallback(() => {
    enterLock();
    clearActiveCsrfToken();
    setAuthToken(null);
    setFounderId(null);
    setFounderName("");
    setHasPinState(false);
    setCapitalFirewall(null);
    setConsents([]);
    setPracticeModeState(false);
    deferredPrivacy.current = null;
  }, [enterLock]);

  const setPracticeMode = useCallback((next: boolean) => {
    if (!next && deferredPrivacy.current) {
      const deferred = deferredPrivacy.current;
      deferredPrivacy.current = null;
      if (deferred === "logout") { deactivateSession(); return; }
      enterLock();
    }
    setPracticeModeState(next);
  }, [deactivateSession, enterLock]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("lang", effectiveLanguage);
    void ensureLanguageFontLoaded(effectiveLanguage);
  }, [theme, effectiveLanguage]);

  // Fetch bootstrap config once
  useEffect(() => {
    let active = true;
    void apiClient
      .getBootstrap()
      .then((cfg) => {
        if (!active) return;
        setBootstrap(cfg);
        if (!initialSliceFlags) {
          setSliceFlags(cfg.slices);
        }
        if (cfg.domain_packs && cfg.domain_packs.length > 0) {
          setDomainPacks(cfg.domain_packs as unknown as DomainPackConfig[]);
        }
      })
      .catch(() => {
        // Offline / jsdom fallback keeps DEFAULT_SLICE_FLAGS & FALLBACK_DOMAIN_PACKS
      });
    return () => {
      active = false;
    };
  }, [initialSliceFlags]);

  const refreshCapitalFirewall = useCallback(async (): Promise<CapitalFirewallStatusResponse | null> => {
    if (!authToken || phase === "locked") return null;
    const reqGen = generationRef.current;
    try {
      const fw = await apiClient.getCapitalFirewall(authToken);
      if (reqGen !== generationRef.current) return null;
      if (fw === null) {
        setCapitalFirewall(null);
        return null;
      }
      setCapitalFirewall({
        totalSavingsInr: Number(fw.total_savings_inr),
        householdReserveInr: Number(fw.household_reserve_inr),
        businessLimitInr: Number(fw.business_limit_inr),
        spentSoFarInr: Number(fw.spent_so_far_inr),
        remainingLimitInr: Number(fw.remaining_limit_inr),
        exceedsBusinessLimit: fw.exceeds_business_limit,
        hydrated: true,
      });
      return fw;
    } catch {
      if (reqGen === generationRef.current) {
        setCapitalFirewall(null);
      }
      return null;
    }
  }, [authToken, phase]);

  const refreshConsents = useCallback(async (): Promise<void> => {
    if (!authToken || phase === "locked") return;
    const reqGen = generationRef.current;
    try {
      const res = await apiClient.listConsents(authToken);
      if (reqGen !== generationRef.current) return;
      setConsents(res.consents ?? []);
    } catch {
      // Leave consents untouched if offline
    }
  }, [authToken, phase]);

  const hydrateAccount = useCallback(
    async (token: string, reqGen: number) => {
      setHydrating(true);
      try {
        const me = await apiClient.getMe(token);
        if (reqGen !== generationRef.current) return;

        // A new tab verifies its owner before loading private profile, amounts or consents.
        if (ownerLocked(me.id)) {
          if (unlockGeneration.current !== reqGen) {
            setFounderId(me.id);
            setHasPin(me.has_pin);
            enterLock();
            return;
          }
          try { window.localStorage.removeItem(ownerPrivacyKey(LOCKED_STORAGE_KEY, me.id)); } catch { /* best effort */ }
        }
        unlockGeneration.current = null;
        const [profile, fw, consentList] = await Promise.all([
          apiClient.getBusinessProfile(token),
          apiClient.getCapitalFirewall(token).catch(() => null),
          apiClient.listConsents(token).catch(() => null),
        ]);
        if (reqGen !== generationRef.current) return;
        // The owner was not yet published while this request was in flight.
        // Honor a sibling lock that arrived during profile hydration as well.
        if (ownerLocked(me.id)) {
          setFounderId(me.id);
          setHasPin(me.has_pin);
          enterLock();
          return;
        }

        setFounderId(me.id);
        setFounderName(me.display_name);
        setHasPin(me.has_pin);
        setInactivityTimeoutSec(me.inactivity_timeout_sec || 300);
        // A freshly authenticated owner continues in the explicit welcome
        // locale; do not consult old device preferences or silently update
        // the newly identified account's locale.
        const storedLang = requireFreshAuth ? null : readStoredLang(betaEnabledRef.current);
        if (!requireFreshAuth && storedLang && explicitSessionLangRef.current) {
          const serverShort = resolveEnabledLanguage(me.preferred_language, betaEnabledRef.current);
          if (serverShort !== storedLang) {
            void apiClient
              .updatePreferences({ preferred_language: toBcp47Language(storedLang) }, token)
              .catch(() => {});
          }
        } else if (!requireFreshAuth && me.preferred_language && !storedLang && !explicitSessionLangRef.current) {
          const prefLang = resolveEnabledLanguage(me.preferred_language, betaEnabledRef.current);
          if (prefLang) {
            setLanguage(prefLang);
            try {
              window.localStorage.setItem(LANG_STORAGE_KEY, prefLang);
            } catch {
              // Ignore storage errors
            }
          }
        }
        if (fw) {
          setCapitalFirewall({
            totalSavingsInr: Number(fw.total_savings_inr),
            householdReserveInr: Number(fw.household_reserve_inr),
            businessLimitInr: Number(fw.business_limit_inr),
            spentSoFarInr: Number(fw.spent_so_far_inr),
            remainingLimitInr: Number(fw.remaining_limit_inr),
            exceedsBusinessLimit: fw.exceeds_business_limit,
            hydrated: true,
          });
        } else {
          setCapitalFirewall(null);
        }
        if (consentList) {
          setConsents(consentList.consents ?? []);
        }
        onProfileHydratedRef.current?.({
          businessCategory: profile.business_category,
          entryMode: profile.entry_mode,
          unitLabel: profile.unit_label,
          offeringName: profile.offering_name,
          dailyHours: reportedHours(profile.daily_hours),
          skills: profile.skills ?? [],
          equipment: profile.equipment ?? [],
          confirmed: profile.status === "confirmed",
          firewall: fw,
        }, me.id, reqGen);
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.status === 401 || err.status === 404) &&
          reqGen === generationRef.current
        ) {
          bumpGeneration();
          setAuthToken(null);
          setFounderId(null);
          setFounderName("");
          setHasPin(false);
          setConsents([]);
          setCapitalFirewall(null);
          setPhase("guest");
          try {
            if (readStoredToken() === token) window.localStorage.removeItem(TOKEN_STORAGE_KEY);
            clearTabLock();
          } catch {
            // Ignore storage errors
          }
        }
      } finally {
        if (reqGen === generationRef.current) {
          setHydrating(false);
        }
      }
    },
    [bumpGeneration, enterLock, setHasPin, requireFreshAuth],
  );

  // In cookie-only mode (non-shared-phone entry), hydrate active HttpOnly session from /v1/auth/session.
  // Never run this on shared-phone fresh entry (requireFreshAuth=true).
  useEffect(() => {
    if (!isCookieSessionMode() || requireFreshAuth || authToken || phase !== "guest") return;
    let active = true;
    const reqGen = generationRef.current;
    void apiClient
      .getAuthSession()
      .then((res) => {
        if (!active || reqGen !== generationRef.current || !res.authenticated) return;
        setActiveCsrfToken(res.csrf_token ?? null);
        setFounderId(res.founder_id);
        setAuthToken(COOKIE_SESSION_SENTINEL);
        setPhase("authenticated");
      })
      .catch(() => {
        // Unauthenticated or offline — remain silently in guest phase.
      });
    return () => {
      active = false;
    };
  }, [requireFreshAuth, authToken, phase]);

  // Hydrate ONLY when unlocked and authenticated (never leak/fetch data while PIN-locked!)
  useEffect(() => {
    if (!authToken) {
      setCapitalFirewall(null);
      setConsents([]);
      setHydrating(false);
      return;
    }
    if (phase === "locked") {
      setHydrating(false);
      return;
    }
    const reqGen = generationRef.current;
    void hydrateAccount(authToken, reqGen);
  }, [authToken, phase, hydrateAccount]);

  const selectLanguage = useCallback(
    (lang: Language, persistRemote = true) => {
      if (resolveEnabledLanguage(lang, betaEnabledRef.current) !== lang) return;
      explicitSessionLangRef.current = true;
      setLanguage(lang);
      try {
        window.localStorage.setItem(LANG_STORAGE_KEY, lang);
      } catch {
        // Ignore storage errors
      }
      if (persistRemote && authToken && phase === "authenticated") {
        void apiClient
          .updatePreferences({ preferred_language: toBcp47Language(lang) }, authToken)
          .catch(() => {});
      }
    },
    [authToken, phase],
  );

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const lockNow = useCallback(() => {
    enterLock();
    if (!founderId || practiceMode) return;
    try {
      window.localStorage.setItem(ownerPrivacyKey(LOCKED_STORAGE_KEY, founderId), nextPrivacySignal());
    } catch { /* Keep this tab locked even when storage is unavailable. */ }
  }, [enterLock, founderId, practiceMode]);

  const unlockSession = useCallback(() => {
    clearTabLock();
    unlockGeneration.current = generationRef.current;
    try {
      window.localStorage.removeItem(LOCKED_STORAGE_KEY); // legacy local boolean
      if (founderId && !practiceMode) window.localStorage.removeItem(ownerPrivacyKey(LOCKED_STORAGE_KEY, founderId));
    } catch { /* best effort */ }
    setPhase(authToken ? "authenticated" : "guest");
  }, [authToken, founderId, practiceMode]);

  useInactivityLock({
    enabled: phase === "authenticated" && Boolean(authToken),
    timeoutSec: inactivityTimeoutSec,
    onLock: lockNow,
  });

  const setSessionFromAuth = useCallback(
    (res: AuthTokenResponse) => {
      if (generationRef.current !== generation) return;
      // A new owner must not inherit the previous owner's voice grant.
      setConsents([]);
      signingOut.current = false;
      deferredPrivacy.current = null;
      clearTabLock();
      const sessionGeneration = bumpGeneration();
      unlockGeneration.current = sessionGeneration;
      const inCookieMode = isCookieSessionMode();
      setActiveCsrfToken(res.csrf_token ?? null);
      setAuthToken(inCookieMode ? COOKIE_SESSION_SENTINEL : res.access_token);
      setFounderId(res.founder_id);
      setFounderName(res.display_name);
      setCapitalFirewall(null);
      setPracticeModeState(false);
      setPhase("authenticated");
      try {
        window.localStorage.removeItem(LOCKED_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      const localLang = requireFreshAuth ? null
        : explicitSessionLangRef.current
          ? resolveEnabledLanguage(language, betaEnabledRef.current)
          : readStoredLang(betaEnabledRef.current);
      if (!requireFreshAuth && localLang) {
        const serverLang = resolveEnabledLanguage(res.preferred_language, betaEnabledRef.current);
        if (serverLang !== localLang) {
          void apiClient
            .updatePreferences(
              { preferred_language: toBcp47Language(localLang) },
              inCookieMode ? COOKIE_SESSION_SENTINEL : res.access_token,
            )
            .catch(() => {});
        }
      } else if (!requireFreshAuth && res.preferred_language) {
        const prefLang = resolveEnabledLanguage(res.preferred_language, betaEnabledRef.current);
        if (prefLang) {
          setLanguage(prefLang);
          try {
            window.localStorage.setItem(LANG_STORAGE_KEY, prefLang);
          } catch {
            // Ignore storage errors
          }
        }
      }
      try {
        if (inCookieMode) {
          window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        } else {
          window.localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token);
        }
      } catch {
        // Ignore storage errors
      }
    },
    [bumpGeneration, language, requireFreshAuth, generation],
  );

  const setSessionFromQaReset = useCallback(
    (res: QaPersonaResetResponse) => {
      if (requireFreshAuth || generationRef.current !== generation) return;
      setConsents([]);
      signingOut.current = false;
      deferredPrivacy.current = null;
      clearTabLock();
      const sessionGeneration = bumpGeneration();
      unlockGeneration.current = sessionGeneration;
      clearActiveCsrfToken();
      setAuthToken(res.access_token);
      setFounderId(res.founder_id);
      setFounderName(res.display_name);
      setCapitalFirewall(null);
      setPracticeModeState(false);
      setPhase("authenticated");
      try {
        window.localStorage.removeItem(LOCKED_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      if (!explicitSessionLangRef.current && res.preferred_language) {
        const prefLang = resolveEnabledLanguage(res.preferred_language, betaEnabledRef.current);
        if (prefLang) {
          setLanguage(prefLang);
          try {
            window.localStorage.setItem(LANG_STORAGE_KEY, prefLang);
          } catch {
            // Ignore storage errors
          }
        }
      }
      try {
        if (isCookieSessionMode()) {
          window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        } else {
          window.localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token);
        }
      } catch {
        // Ignore storage errors
      }
    },
    [bumpGeneration, requireFreshAuth, generation],
  );

  const retireMismatchedOwner = useCallback(async () => {
    // Only the isolated fresh-entry Test surface may use this boundary. The
    // browser cookie might now belong to another owner: never send logout
    // against that cookie. Locally abandon stale identity and owner records.
    if(import.meta.env.VITE_RENDER_AUTH_TEST!=="true"||!requireFreshAuth||!founderId)return;
    const staleOwner=founderId, staleToken=authToken;
    clearActiveCsrfToken();
    flushSync(()=>{deactivateSession();setPhase("guest");});
    try{
      // Clear only the stale owner's cached records and this tab's credential.
      const key=ownerPrivacyKey(COFOUNDER_STORAGE_KEY,staleOwner);
      window.localStorage.removeItem(key);
      window.localStorage.removeItem(ownerPrivacyKey(COFOUNDER_STORAGE_KEY,`@practice:${staleOwner}`));
      if(readStoredToken()===staleToken)window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      clearTabLock();
    }catch{/* Local authorization has already been retired. */}
    await Promise.allSettled([purgeOwnerRecords(staleOwner)]);
  },[requireFreshAuth,founderId,authToken,deactivateSession]);

  const logoutAndPurge = useCallback(async () => {
    if (signingOut.current) return;
    signingOut.current = true;
    const tokenToLogout = authToken;
    const csrfToLogout = getActiveCsrfToken();
    const owner = founderId || (!authToken ? "guest" : null);

    // Tear down UI, capture, requests and queue leases before any network or DB await.
    clearActiveCsrfToken();
    flushSync(deactivateSession);
    try {
      const persistedToken = readStoredToken();
      if (founderId) {
        const signalKey = ownerPrivacyKey(SAHAYAK_LOGOUT_SIGNAL_KEY, founderId);
        window.localStorage.setItem(signalKey, nextPrivacySignal());
        window.localStorage.removeItem(signalKey);
        window.localStorage.removeItem(ownerPrivacyKey(LOCKED_STORAGE_KEY, founderId));
      }
      if (persistedToken === tokenToLogout) {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
        window.localStorage.removeItem(HAS_PIN_STORAGE_KEY);
        window.localStorage.removeItem(LOCKED_STORAGE_KEY);
        if (!tokenToLogout) {
          for (const key of [LANG_STORAGE_KEY, THEME_STORAGE_KEY, SLOW_VOICE_STORAGE_KEY]) {
            window.localStorage.removeItem(key);
          }
        }
      }
      if (owner) {
        const key = owner === "guest" ? COFOUNDER_STORAGE_KEY : ownerPrivacyKey(COFOUNDER_STORAGE_KEY, owner);
        window.localStorage.removeItem(key);
        window.localStorage.removeItem(ownerPrivacyKey(COFOUNDER_STORAGE_KEY, `@practice:${owner}`));
      }
      // Clear all sessionStorage keys except the active tab's lock sentinel
      try {
        const keepLock = window.sessionStorage.getItem(LOCKED_STORAGE_KEY);
        window.sessionStorage.clear();
        if (keepLock === "1") {
          window.sessionStorage.setItem(LOCKED_STORAGE_KEY, "1");
        }
      } catch { /* ignore storage errors */ }
    } catch { /* In-memory logout succeeds even if storage is unavailable. */ }

    const clearCaches = async () => {
      try {
        if (typeof window !== "undefined" && "caches" in window && window.caches) {
          const keys = await window.caches.keys();
          await Promise.allSettled(keys.map((k) => window.caches.delete(k)));
        }
      } catch { /* ignore cache storage errors */ }
    };

    const jobs: Promise<unknown>[] = [
      owner ? purgeOwnerRecords(owner) : Promise.resolve(),
      clearCaches(),
    ];
    if (tokenToLogout) jobs.push(apiClient.logout(tokenToLogout, undefined, false, csrfToLogout));
    await Promise.allSettled(jobs);
    signingOut.current = false;
  }, [authToken, founderId, deactivateSession]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      // Removals never unlock a sibling tab. A credential-removal notification
      // also catches a same-session tab still resolving its founder ID on startup.
      const ownerLogout = founderId && ev.key === ownerPrivacyKey(SAHAYAK_LOGOUT_SIGNAL_KEY, founderId) && ev.newValue;
      const sameCredentialRemoved = authToken && ev.key === TOKEN_STORAGE_KEY && ev.newValue === null && ev.oldValue === authToken;
      const ownerLock = founderId && ev.key === ownerPrivacyKey(LOCKED_STORAGE_KEY, founderId) && ev.newValue;
      if (ev.key === SAHAYAK_LOGOUT_SIGNAL_KEY && ev.newValue) {
        // Crash cleanup purges ALL device records, so unlike an owner-scoped
        // sign-out it also retires tabs holding another older token immediately.
        flushSync(deactivateSession);
      } else if (ownerLogout || sameCredentialRemoved) {
        if (practiceMode) deferredPrivacy.current = "logout";
        else flushSync(deactivateSession);
      } else if (ownerLock) {
        if (practiceMode) { if (!deferredPrivacy.current) deferredPrivacy.current = "lock"; }
        else flushSync(enterLock);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [founderId, authToken, practiceMode, enterLock, deactivateSession]);

  const refreshAccount = useCallback(async () => {
    if (!authToken || phase === "locked") return;
    await hydrateAccount(authToken, generationRef.current);
  }, [authToken, phase, hydrateAccount]);

  return (
    <SessionContext.Provider
      value={{
        phase,
        generation,
        testOrderRecovery:testRecovery.current?.scope,
        authToken,
        founderId,
        founderName,
        hasPin,
        inactivityTimeoutSec,
        language,
        effectiveLanguage,
        theme,
        silentMode,
        slowVoice,
        practiceMode,
        hideAmounts,
        bootstrap,
        sliceFlags,
        domainPacks,
        consents,
        capitalFirewall,
        hydrating,
        selectLanguage,
        setTheme,
        setSilentMode,
        toggleSilentMode: () => setSilentMode((prev) => !prev),
        setSlowVoice,
        toggleSlowVoice,
        setPracticeMode,
        togglePracticeMode: () => setPracticeMode(!practiceMode),
        setHideAmounts,
        toggleHideAmounts: () => setHideAmounts((prev) => !prev),
        lockNow,
        unlockSession,
        setSessionFromAuth,
        setSessionFromQaReset,
        refreshAccount,
        refreshCapitalFirewall,
        refreshConsents,
        logoutAndPurge,
        retireMismatchedOwner,
        setHasPin,
        setInactivityTimeoutSec,
        setSliceFlags,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useSession must be used inside SessionProvider");
  }
  return ctx;
}

function FictionalSessionProvider({children,initialLanguage,onProfileHydrated}:SessionProviderProps) {
  const [language,setLanguage]=useState<Language>(initialLanguage??"en");
  const [theme,setTheme]=useState<ThemeMode>("light");
  const [hideAmounts,setHideAmounts]=useState(false);
  const [practiceMode,setPracticeMode]=useState(false);
  const [phase,setPhase]=useState<SessionPhase>("authenticated");
  const [slowVoice,setSlowVoice]=useState(false);
  const [sliceFlags,setSliceFlags]=useState<Record<string,boolean>>({...DEFAULT_SLICE_FLAGS,ENABLE_OFFLINE_SYNC:false});
  const leave=async()=>{window.location.replace("/")};
  const fw={totalSavingsInr:15000,householdReserveInr:5000,businessLimitInr:10000,spentSoFarInr:0,remainingLimitInr:10000,exceedsBusinessLimit:false,hydrated:true};
  useEffect(()=>{
    document.documentElement.lang=language;document.documentElement.dataset.theme=theme;
    void ensureLanguageFontLoaded(language);
  },[language,theme]);
  useEffect(()=>{
    onProfileHydrated?.({businessCategory:"retail_vending",entryMode:"already_running",unitLabel:"pack",offeringName:"Fictional daily essentials",dailyHours:4,skills:[],equipment:[],confirmed:true,firewall:{total_savings_inr:"15000",household_reserve_inr:"5000",business_limit_inr:"10000"} as CapitalFirewallStatusResponse},"fictional-founder",1);
  },[onProfileHydrated]);
  const noop=()=>{};
  return <SessionContext.Provider value={{
    phase,generation:1,authToken:"fictional-demo-only",founderId:"fictional-founder",founderName:"Demo business",
    hasPin:false,inactivityTimeoutSec:300,language,effectiveLanguage:language,theme,silentMode:true,slowVoice,practiceMode,hideAmounts,
    bootstrap:null,sliceFlags,domainPacks:FALLBACK_DOMAIN_PACKS,consents:[],capitalFirewall:fw,hydrating:false,
    selectLanguage:setLanguage,setTheme,setSilentMode:noop,toggleSilentMode:noop,setSlowVoice,toggleSlowVoice:()=>setSlowVoice(v=>!v),
    setPracticeMode,togglePracticeMode:()=>setPracticeMode(v=>!v),setHideAmounts,toggleHideAmounts:()=>setHideAmounts(v=>!v),
    lockNow:()=>{setPhase("locked");void leave()},unlockSession:()=>void leave(),setSessionFromAuth:noop,setSessionFromQaReset:noop,
    refreshAccount:async()=>{},refreshCapitalFirewall:async()=>null,refreshConsents:async()=>{},logoutAndPurge:leave,
    setHasPin:noop,setInactivityTimeoutSec:noop,setSliceFlags
  }}>{children}</SessionContext.Provider>;
}
export function SessionProvider(props:SessionProviderProps) {
  return import.meta.env.VITE_RENDER_READ_ONLY_STAGING === "true" ? <FictionalSessionProvider {...props}/> : <LiveSessionProvider {...props}/>;
}
