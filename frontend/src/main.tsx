import "@fontsource-variable/anek-telugu";
import "@fontsource-variable/anek-devanagari";
import "@fontsource-variable/anek-latin";
import "./styles/tokens.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { ScreenLoading, StartupRecovery, startupLanguage } from "./components/ScreenLoading";

const root = createRoot(document.getElementById("root")!);
const language = startupLanguage();
root.render(<ScreenLoading language={language} />);

// Paint a readable status before pulling in account, navigation and translation
// code. The recovery boundary and app can load in parallel and share one
// cacheable catalog chunk; a failed chunk never starts or clears a session.
void Promise.all([import("./App"), import("./components/ErrorBoundary")])
  .then(([{ App }, { ErrorBoundary }]) => {
    root.render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>);
  })
  .catch(() => root.render(<StartupRecovery language={language} />));
