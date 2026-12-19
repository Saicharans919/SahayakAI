import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  apiClient,
  ApiError,
  type AuthTokenResponse,
  type BootstrapConfigResponse,
  type CapitalFirewallStatusResponse,
  type ConsentRecordResponse,
  type DomainPackConfig,
  type QaPersonaResetResponse,
} from "../api/client";
import type { SessionPhase } from "../api/requestPolicy";
import { toBcp47Language, toShortLanguage, type Language } from "../i18n";
import { DEFAULT_SLICE_FLAGS, FALLBACK_DOMAIN_PACKS } from "../i18n/domainPacksFallback";
import { ensureLanguageFontLoaded } from "../i18n/fontLoader";
import { purgeAllSensitiveCaches, SAHAYAK_LOGOUT_SIGNAL_KEY } from "../offline/cachePurge";
import { audioController } from "../voice/audioController";
import { useInactivityLock } from "./useInactivityLock";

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

function readStoredLocked(): boolean {
  try {
    return window.localStorage.getItem(LOCKED_STORAGE_KEY) === "1";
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

function readStoredLang(): Language | null {
  try {
    const raw = window.localStorage.getItem(LANG_STORAGE_KEY);
    return raw ? toShortLanguage(raw) : null;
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
  onProfileHydrated?: (profile: {
    businessCategory: DomainPackConfig["business_category"];
    entryMode: "start_new" | "already_running";
    unitLabel: string;
    offeringName: string;
    dailyHours: number;
    skills: string[];
    equipment: string[];
    confirmed: boolean;
    firewall: CapitalFirewallStatusResponse | null;
  }) => void;
}

export function SessionProvider({
  children,
  initialLanguage,
  initialSliceFlags,
  onProfileHydrated,
}: SessionProviderProps) {
  const [authToken, setAuthToken] = useState<string | null>(readStoredToken);
  // P0 fix: persist locked state across page refreshes so F5 NEVER bypasses PIN!
  const [phase, setPhase] = useState<SessionPhase>(() => {
    if (readStoredLocked()) return "locked";
    return readStoredToken() ? "authenticated" : "guest";
  });
  const [generation, setGeneration] = useState(1);
  const generationRef = useRef(1);

  const [founderId, setFounderId] = useState<string | null>(null);
  const [founderName, setFounderName] = useState("");
  const [hasPin, setHasPinState] = useState<boolean>(readStoredHasPin);
  const [inactivityTimeoutSec, setInactivityTimeoutSec] = useState(300);

  const [language, setLanguage] = useState<Language | null>(() =>
    initialLanguage !== undefined ? initialLanguage : readStoredLang(),
  );
  const explicitSessionLangRef = useRef(false);
  const [theme, setThemeState] = useState<ThemeMode>(readStoredTheme);
  const [silentMode, setSilentMode] = useState(false);
  const [slowVoice, setSlowVoiceState] = useState<boolean>(readStoredSlowVoice);
  const [practiceMode, setPracticeMode] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);

  const [bootstrap, setBootstrap] = useState<BootstrapConfigResponse | null>(null);
  const [sliceFlags, setSliceFlags] = useState<Record<string, boolean>>(
    initialSliceFlags ?? DEFAULT_SLICE_FLAGS,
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
    generationRef.current += 1;
    setGeneration(generationRef.current);
    return generationRef.current;
  }, []);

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
        const [me, profile, fw, consentList] = await Promise.all([
          apiClient.getMe(token),
          apiClient.getBusinessProfile(token),
          apiClient.getCapitalFirewall(token).catch(() => null),
          apiClient.listConsents(token).catch(() => null),
        ]);
        if (reqGen !== generationRef.current) return;

        setFounderId(me.id);
        setFounderName(me.display_name);
        setHasPin(me.has_pin);
        setInactivityTimeoutSec(me.inactivity_timeout_sec || 300);
        const storedLang = readStoredLang();
        if (storedLang && explicitSessionLangRef.current) {
          const serverShort = me.preferred_language
            ? toShortLanguage(me.preferred_language)
            : null;
          if (serverShort !== storedLang) {
            void apiClient
              .updatePreferences({ preferred_language: toBcp47Language(storedLang) }, token)
              .catch(() => {});
          }
        } else if (me.preferred_language && !storedLang && !explicitSessionLangRef.current) {
          const prefLang = toShortLanguage(me.preferred_language);
          setLanguage(prefLang);
          try {
            window.localStorage.setItem(LANG_STORAGE_KEY, prefLang);
          } catch {
            // Ignore storage errors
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
          dailyHours: Number(profile.daily_hours) || 4,
          skills: profile.skills ?? [],
          equipment: profile.equipment ?? [],
          confirmed: profile.status === "confirmed",
          firewall: fw,
        });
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
            window.localStorage.removeItem(TOKEN_STORAGE_KEY);
            window.localStorage.removeItem(LOCKED_STORAGE_KEY);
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
    [bumpGeneration, setHasPin],
  );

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
    audioController.stop(true);
    try {
      window.localStorage.setItem(LOCKED_STORAGE_KEY, "1");
    } catch {
      // Ignore storage errors
    }
    setPhase("locked");
  }, []);

  const unlockSession = useCallback(() => {
    try {
      window.localStorage.removeItem(LOCKED_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setPhase(authToken ? "authenticated" : "guest");
  }, [authToken]);

  useInactivityLock({
    enabled: phase === "authenticated" && Boolean(authToken),
    timeoutSec: inactivityTimeoutSec,
    onLock: lockNow,
  });

  const setSessionFromAuth = useCallback(
    (res: AuthTokenResponse) => {
      bumpGeneration();
      setAuthToken(res.access_token);
      setFounderId(res.founder_id);
      setFounderName(res.display_name);
      setCapitalFirewall(null);
      setPracticeMode(false);
      setPhase("authenticated");
      try {
        window.localStorage.removeItem(LOCKED_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      const localLang = explicitSessionLangRef.current ? language : readStoredLang();
      if (localLang) {
        const serverLang = res.preferred_language ? toShortLanguage(res.preferred_language) : null;
        if (serverLang !== localLang) {
          void apiClient
            .updatePreferences({ preferred_language: toBcp47Language(localLang) }, res.access_token)
            .catch(() => {});
        }
      } else if (res.preferred_language) {
        const prefLang = toShortLanguage(res.preferred_language);
        setLanguage(prefLang);
        try {
          window.localStorage.setItem(LANG_STORAGE_KEY, prefLang);
        } catch {
          // Ignore storage errors
        }
      }
      try {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token);
      } catch {
        // Ignore storage errors
      }
    },
    [bumpGeneration, language],
  );

  const setSessionFromQaReset = useCallback(
    (res: QaPersonaResetResponse) => {
      bumpGeneration();
      setAuthToken(res.access_token);
      setFounderId(res.founder_id);
      setFounderName(res.display_name);
      setCapitalFirewall(null);
      setPracticeMode(false);
      setPhase("authenticated");
      try {
        window.localStorage.removeItem(LOCKED_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      if (!explicitSessionLangRef.current && res.preferred_language) {
        const prefLang = toShortLanguage(res.preferred_language);
        setLanguage(prefLang);
        try {
          window.localStorage.setItem(LANG_STORAGE_KEY, prefLang);
        } catch {
          // Ignore storage errors
        }
      }
      try {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token);
      } catch {
        // Ignore storage errors
      }
    },
    [bumpGeneration],
  );

  const logoutAndPurge = useCallback(async () => {
    audioController.stop(true);
    const tokenToLogout = authToken;
    bumpGeneration();
    if (tokenToLogout) {
      await apiClient.logout(tokenToLogout).catch(() => {});
    }
    await purgeAllSensitiveCaches();
    setAuthToken(null);
    setFounderId(null);
    setFounderName("");
    setHasPinState(false);
    setCapitalFirewall(null);
    setConsents([]);
    setPracticeMode(false);
    setPhase("locked");
  }, [authToken, bumpGeneration]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === SAHAYAK_LOGOUT_SIGNAL_KEY && ev.newValue) {
        audioController.stop(true);
        bumpGeneration();
        setAuthToken(null);
        setFounderId(null);
        setFounderName("");
        setHasPinState(false);
        setCapitalFirewall(null);
        setConsents([]);
        setPracticeMode(false);
        setPhase("locked");
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [bumpGeneration]);

  const refreshAccount = useCallback(async () => {
    if (!authToken || phase === "locked") return;
    await hydrateAccount(authToken, generationRef.current);
  }, [authToken, phase, hydrateAccount]);

  return (
    <SessionContext.Provider
      value={{
        phase,
        generation,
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
        togglePracticeMode: () => setPracticeMode((prev) => !prev),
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
