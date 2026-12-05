import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "../../webapp/src/styles/tokens.css";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/controls.css";
import "./styles/surfaces.css";
import "./styles/table.css";
import "./styles/content.css";
import "./styles/stats.css";
import "./styles/audience.css";
import "./styles/places.css";
import "./styles/hub.css";
import { App } from "./App";
import { SSO_CALLBACK_PATH } from "./config";
import { preloadPage } from "./shell/pageModules";
import { pageFromHash } from "./shell/pages";

// The open page's code downloads while Clerk loads, not after it.
if (window.location.pathname !== SSO_CALLBACK_PATH) void preloadPage(pageFromHash(window.location.hash));

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
