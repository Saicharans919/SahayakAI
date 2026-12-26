import { AlertTriangle, LogOut, RotateCcw } from "lucide-react";
import { Component, type ReactNode } from "react";

import { getTranslations, type Language } from "../i18n";
import { purgeAllSensitiveCaches } from "../offline/cachePurge";
import { setOfflineSyncOwner } from "../offline/syncWorker";
import { audioController } from "../voice/audioController";

interface ErrorBoundaryProps {
  children: ReactNode;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  language: Language;
  clearState: "idle" | "clearing" | "failed";
}

function readStoredLanguage(): Language {
  try {
    const raw = window.localStorage.getItem("sahayak_lang");
    if (raw === "te" || raw === "hi" || raw === "en") {
      return raw;
    }
  } catch {
    // Ignore storage access errors
  }
  return "en";
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, language: "en", clearState: "idle" };
  private clearing = false;

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true, language: readStoredLanguage(), clearState: "idle" };
  }

  componentDidCatch(): void {
    // Do not log exception text or component details from a private screen.
    console.error("SahayakAI screen could not open");
  }

  private reload = (): void => {
    if (this.props.onReset) {
      this.props.onReset();
      return;
    }
    window.location.reload();
  };

  private handleReload = (): void => {
    if (this.clearing || this.state.clearState !== "idle") return;
    this.reload();
  };

  private handleClearDevice = async (): Promise<void> => {
    if (this.clearing) return;
    this.clearing = true;
    this.setState({ clearState: "clearing" });
    // The crashed session is unmounted. Stop any global queue or TTS work
    // which may have outlived it. No server request or assertion of revocation:
    // the fallback might also be shown before an adult session starts.
    try {
      setOfflineSyncOwner(null);
      audioController.stop(true);
      await purgeAllSensitiveCaches({ requireComplete: true });
      this.reload();
    } catch {
      this.setState({ clearState: "failed" });
    } finally {
      this.clearing = false;
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const lang = this.state.language;
    const t = getTranslations(lang);
    const help = t.founderHelp;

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
            <h1 className="text-xl font-extrabold text-ink">{help.errorTitle}</h1>
            <p className="text-sm text-inkMuted">{help.errorBody}</p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              data-testid="error-boundary-reload-btn"
              onClick={this.handleReload}
              disabled={this.state.clearState !== "idle"}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-base font-bold text-primaryInk"
            >
              <RotateCcw className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{help.reload}</span>
            </button>
            <button
              type="button"
              data-testid="error-boundary-reset-btn"
              disabled={this.state.clearState === "clearing"}
              aria-busy={this.state.clearState === "clearing"}
              onClick={() => void this.handleClearDevice()}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-danger bg-dangerSoft px-4 py-3 text-base font-bold text-dangerInk disabled:opacity-50"
            >
              <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{help.clearDevice}</span>
            </button>
            {this.state.clearState === "failed" && <p role="alert">{help.clearDeviceFailed}</p>}
          </div>
          <p className="text-sm text-inkMuted">{t.appTitle}</p>
        </div>
      </div>
    );
  }
}
