import { createContext } from "react";
import { makeMutable, type SharedValue } from "react-native-reanimated";

const STILL = makeMutable(0);

// How far the docked composer's frame moves Publish against the sheet while
// a drag is under way, so the button stays on the bottom edge.
export const ComposerFooterShift = createContext<SharedValue<number>>(STILL);
