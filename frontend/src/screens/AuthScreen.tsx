import { LogIn, UserCheck, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { apiClient, type AuthTokenResponse } from "../api/client";
import { formatApiError } from "../api/requestPolicy";
import { ActionButton } from "../components/ActionButton";
import { ScreenHeader } from "../components/ScreenHeader";
import { StatusNotice } from "../components/StatusNotice";
import { toBcp47Language, type Language, type TranslationBundle } from "../i18n";

interface AuthScreenProps {
  t: TranslationBundle;
  language: Language;
  showDemoBar: boolean;
  initialMode?: "login" | "register";
  onAuthenticated: (res: AuthTokenResponse) => void;
  onBack: () => void;
}

const authTestStage=import.meta.env.VITE_RENDER_AUTH_TEST==="true";
const testText={en:{id:"Test account",password:"Test account password",choose:"Choose your assigned account",subtitle:"Choose your test account and use the password given by the test owner. Do not use a personal account password."},te:{id:"పరీక్ష ఖాతా",password:"పరీక్ష ఖాతా పాస్‌వర్డ్",choose:"మీకు ఇచ్చిన ఖాతా ఎంచుకోండి",subtitle:"మీకు ఇచ్చిన పరీక్ష ఖాతా ఎంచుకోండి. పరీక్ష కోసం ఇచ్చిన పాస్‌వర్డ్ వాడండి. మీ సొంత పాస్‌వర్డ్ కాదు."},hi:{id:"टेस्ट खाता",password:"टेस्ट खाते का पासवर्ड",choose:"अपना दिया हुआ खाता चुनें",subtitle:"दिया हुआ टेस्ट खाता चुनें। टेस्ट का दिया पासवर्ड लगाएँ, अपना निजी पासवर्ड नहीं।"}} as const;
const devDemoBuildEnabled = import.meta.env.VITE_ENABLE_QA_INSPECTOR === "true";
const DEMO_ACCOUNTS = devDemoBuildEnabled ? [
  { key: "lakshmi", phone: "9000000001", labelKey: "demoLakshmi" as const },
  { key: "ramesh", phone: "9000000003", labelKey: "demoRamesh" as const },
  { key: "anitha", phone: "9000000002", labelKey: "demoAnitha" as const },
] as const : [] as const;

const DEMO_PASSWORD = devDemoBuildEnabled ? "DemoPass123!" : "";

export function AuthScreen({
  t,
  language,
  showDemoBar,
  initialMode="login",
  onAuthenticated,
  onBack,
}: AuthScreenProps) {
  const testCopy=testText[language==="te"||language==="hi"?language:"en"];
  const [mode, setMode] = useState<"login" | "register">(authTestStage?"login":initialMode);
  const [phone, setPhone] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      const res =
        (authTestStage || mode === "login")
          ? await apiClient.login({ phone: phone.trim(), password })
          : await apiClient.register({
              phone: phone.trim(),
              display_name: displayName.trim(),
              password,
              preferred_language: toBcp47Language(language),
              ...(pin.trim() ? { pin: pin.trim() } : {}),
            });
      onAuthenticated(res);
    } catch (err) {
      setErrorMsg(formatApiError(err, language));
    } finally {
      setBusy(false);
    }
  }

  async function handleDemoSignIn(demoPhone: string) {
    if (!devDemoBuildEnabled || !showDemoBar) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await apiClient.login({ phone: demoPhone, password: DEMO_PASSWORD });
      onAuthenticated(res);
    } catch (err) {
      setErrorMsg(formatApiError(err, language));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="auth-screen" className="space-y-4">
      <ScreenHeader
        title={t.auth.title}
        subtitle={authTestStage?testCopy.subtitle:t.auth.subtitle}
        backLabel={t.backHome}
        onBack={onBack}
      />

      {errorMsg && (
        <StatusNotice tone="danger" testId="auth-error-notice">
          {errorMsg}
        </StatusNotice>
      )}

      {/* Mode Tabs */}
      {!authTestStage && <div className="grid grid-cols-2 gap-2" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          data-testid="auth-tab-login"
          onClick={() => {
            setMode("login");
            setErrorMsg(null);
          }}
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-sm font-bold ${
            mode === "login"
              ? "border-primary bg-primary text-primaryInk"
              : "border-borderSubtle bg-surfaceRaised text-ink"
          }`}
        >
          <LogIn className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.auth.tabLogin}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          data-testid="auth-tab-register"
          onClick={() => {
            setMode("register");
            setErrorMsg(null);
          }}
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border px-3 py-2 text-sm font-bold ${
            mode === "register"
              ? "border-primary bg-primary text-primaryInk"
              : "border-borderSubtle bg-surfaceRaised text-ink"
          }`}
        >
          <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t.auth.tabRegister}</span>
        </button>
      </div>}

      {/* Real Auth Form */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
      >
        {authTestStage ? <label className="block space-y-1 text-sm font-bold text-ink"><span>{testCopy.id}</span><select required data-testid="auth-phone-input" value={phone} onChange={e=>setPhone(e.target.value)} className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3"><option value="">{testCopy.choose}</option><option value="0000000001">Test A</option><option value="0000000002">Test B</option></select></label> : <label className="block space-y-1 text-sm font-bold text-ink">
          <span>{t.auth.phoneLabel}</span>
          <input
            type="tel"
            inputMode="numeric"
            required
            minLength={10}
            maxLength={15}
            data-testid="auth-phone-input"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={t.auth.phonePlaceholder}
            className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-base font-medium text-ink"
          />
        </label>}

        {!authTestStage && mode === "register" && (
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{t.auth.nameLabel}</span>
            <input
              type="text"
              required
              minLength={1}
              maxLength={120}
              data-testid="auth-name-input"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={t.auth.namePlaceholder}
              className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-base font-medium text-ink"
            />
          </label>
        )}

        <label className="block space-y-1 text-sm font-bold text-ink">
          <span>{authTestStage?testCopy.password:t.auth.passwordLabel}</span>
          <input
            type="password"
            required
            minLength={6}
            maxLength={128}
            data-testid="auth-password-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={authTestStage?testCopy.password:t.auth.passwordPlaceholder}
            autoComplete={authTestStage?"off":undefined}
            className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-base font-medium text-ink"
          />
        </label>

        {!authTestStage && mode === "register" && (
          <label className="block space-y-1 text-sm font-bold text-ink">
            <span>{t.auth.pinOptionalLabel}</span>
            <input
              type="password"
              inputMode="numeric"
              pattern="\d{4,6}"
              maxLength={6}
              data-testid="auth-pin-input"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="2468"
              className="min-h-[48px] w-full rounded-xl border border-borderSubtle bg-surfaceSubtle px-3.5 py-2.5 text-base font-medium tabular-nums text-ink"
            />
          </label>
        )}

        <ActionButton
          type="submit"
          fullWidth
          disabled={busy}
          data-testid="auth-submit-btn"
        >
          {mode === "login" ? t.auth.loginBtn : t.auth.registerBtn}
        </ActionButton>
      </form>

      {/* Non-production 1-Tap Demo Sign-In Bar */}
      {devDemoBuildEnabled && showDemoBar && (
        <section
          data-testid="demo-signin-bar"
          className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surfaceRaised p-4"
        >
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-ink">{t.auth.demoSectionTitle}</h2>
          </div>
          <p className="text-sm text-inkMuted">{t.auth.demoPasswordNote}</p>
          <div className="grid grid-cols-1 gap-2">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.key}
                type="button"
                disabled={busy}
                data-testid={`demo-signin-${acct.key}`}
                onClick={() => void handleDemoSignIn(acct.phone)}
                className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-borderSubtle bg-surfaceSubtle px-4 py-2.5 text-left text-sm font-bold text-ink transition-colors hover:border-primary disabled:opacity-50"
              >
                <span>{t.auth[acct.labelKey]}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <ActionButton variant="ghost" fullWidth onClick={onBack}>
        {t.auth.continueGuest}
      </ActionButton>
    </div>
  );
}
