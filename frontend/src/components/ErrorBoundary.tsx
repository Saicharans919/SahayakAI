import { AlertTriangle, RotateCcw, Trash2 } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";

import { getTranslations, type Language } from "../i18n";

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

function readStoredLanguage(): Language {
  try {
    const raw = window.localStorage.getItem("sahayak_lang");
    if (raw === "te" || raw === "hi" || raw === "en" || raw === "kn" || raw === "ta" || raw === "ml") {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return "en";
}

function clearLocalSessionKeys(): void {
  try {
    window.localStorage.removeItem("sahayak_auth_token");
  } catch {
    // Ignore storage access errors
  }
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Keep console visibility for debugging without exposing raw stack traces to citizens
    console.error("SahayakAI UI ErrorBoundary caught error:", error.message, info.componentStack);
  }

  private handleReload = (): void => {
    this.setState({ hasError: false });
    if (this.props.onReset) {
      this.props.onReset();
      return;
    }
    window.location.reload();
  };

  private handleResetSession = (): void => {
    clearLocalSessionKeys();
    this.setState({ hasError: false });
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = readStoredLanguage();
    const t = getTranslations(lang);
    const title =
      lang === "te"
        ? "ఏదో సాంకేతిక సమస్య వచ్చింది"
        : lang === "hi"
          ? "कुछ तकनीकी समस्या आ गई"
          : "Something went wrong";
    const body =
      lang === "te"
        ? "దయచేసి పేజీని మళ్లీ లోడ్ చేయండి. మీ సేవ్ చేసిన ఖాతా వివరాలు సురక్షితంగా ఉంటాయి."
        : lang === "hi"
          ? "कृपया पेज को फिर से लोड करें। आपका सेव किया गया डेटा सुरक्षित रहेगा।"
          : "Please reload the app. Your saved records remain safe.";
    const reloadLabel =
      lang === "te" ? "మళ్లీ లోడ్ చేయండి" : lang === "hi" ? "फिर से लोड करें" : "Reload App";
    const resetLabel =
      lang === "te"
        ? "లాకల్ సెషన్ రీసెట్ చేయండి"
        : lang === "hi"
          ? "लोकल सेशन रीसेट करें"
          : "Reset Local Session";

    return (
      <div
        role="alert"
        data-testid="error-boundary-fallback"
        className="flex min-h-dvh w-full items-center justify-center bg-backdrop p-4 text-ink"
      >
        <div className="w-full max-w-[400px] space-y-4 rounded-3xl border border-danger bg-surfaceRaised p-6 text-center shadow-sm">
          <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-dangerSoft text-danger">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-extrabold text-ink">{title}</h1>
            <p className="text-sm text-inkMuted">{body}</p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              data-testid="error-boundary-reload-btn"
              onClick={this.handleReload}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk"
            >
              <RotateCcw className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{reloadLabel}</span>
            </button>
            <button
              type="button"
              data-testid="error-boundary-reset-btn"
              onClick={this.handleResetSession}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-borderSubtle bg-surfaceSubtle px-4 py-3 text-sm font-bold text-ink"
            >
              <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{resetLabel}</span>
            </button>
          </div>
          <p className="text-xs text-inkMuted">{t.appTitle}</p>
        </div>
      </div>
    );
  }
}
