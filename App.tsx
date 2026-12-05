import type { ComponentType } from "react";

import AppRoot from "./src/app/AppRoot";

// The primitives gallery exists only in dev builds started with
// EXPO_PUBLIC_UI_GALLERY=1; a release bundle folds the branch away.
const App: ComponentType =
  __DEV__ && process.env.EXPO_PUBLIC_UI_GALLERY === "1"
    ? (require("./src/ui/gallery/UiGalleryApp") as typeof import("./src/ui/gallery/UiGalleryApp")).default
    : AppRoot;

export default App;
