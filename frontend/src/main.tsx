import "@fontsource-variable/anek-telugu";
import "@fontsource-variable/anek-devanagari";
import "@fontsource-variable/anek-latin";
import "./styles/tokens.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
