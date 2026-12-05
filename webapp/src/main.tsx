import React from "react";
import { createRoot } from "react-dom/client";

import { AppErrorBoundary } from "./app/AppErrorBoundary";
import AppRoot from "./app/AppRoot";
import { SsoCallbackRedirect } from "./features/auth/SsoCallbackRedirect";
import { startBootLocation } from "./features/map/bootLocation";
import { mapLayer } from "./features/map/mapChunk";
import { registerAppWorkerLater } from "./lib/appWorker";
import { installChunkRecovery } from "./lib/chunkRecovery";
import { installPressFeedback } from "./lib/pressFeedback";
import { reportWebError } from "./lib/webErrors";
import { installTapOrigins } from "./ui/tapOrigin";

import "maplibre-gl/dist/maplibre-gl.css";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/auth.css";
import "./styles/feed.css";
import "./styles/feedCarousel.css";
import "./styles/feedSwitcher.css";
import "./styles/spots.css";
import "./styles/posts.css";
import "./styles/postComments.css";
import "./styles/thread.css";
import "./styles/lists.css";
import "./styles/layout.css";
import "./styles/recentSearch.css";
import "./styles/mapPreviews.css";
import "./styles/controls.css";
import "./styles/badge.css";
import "./styles/sheets.css";
import "./styles/spotDetail.css";
import "./styles/composer.css";
import "./styles/dateTimePicker.css";
import "./styles/dialogs.css";
import "./styles/profile.css";
import "./styles/crop.css";
import "./styles/settings.css";
import "./styles/notifications.css";
import "./styles/moderation.css";
import "./styles/shell.css";
import "./styles/panel.css";
import "./styles/menu.css";
import "./styles/photoViewer.css";
import "./styles/messages.css";
// Last: hit areas over every control style.
import "./styles/targets.css";

installPressFeedback();
installTapOrigins();
installChunkRecovery();

const isSsoCallback = window.location.pathname === "/sso-callback";
if (!isSsoCallback) {
  void mapLayer.preload().catch(() => undefined);
  startBootLocation();
  registerAppWorkerLater();
}

// A crash caught by AppErrorBoundary never reaches window "error".
createRoot(document.getElementById("root") as HTMLElement, {
  onCaughtError: (error) => {
    console.error(error);
    reportWebError(error, "react");
  },
}).render(
  <React.StrictMode>
    <AppErrorBoundary>
      {isSsoCallback ? <SsoCallbackRedirect /> : <AppRoot />}
    </AppErrorBoundary>
  </React.StrictMode>,
);
