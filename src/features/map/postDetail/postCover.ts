import { makeMutable } from "react-native-reanimated";

import { makeBackLead } from "../../../ui/motion/backLead";

// 1 while an open post covers the map, from its first frame until it starts
// going back. The screen does not render what lies under the post when it
// opens or closes; what floats over the map hides by this, on the UI thread,
// as it did when the post's open state still rendered it away.
export const postCover = makeMutable(0);

// Back on the open post starts its shrink at once (useSheetGrow backLead).
export const postBack = makeBackLead();
