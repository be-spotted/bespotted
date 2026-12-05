import React, { useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { makeMutable, useDerivedValue, useSharedValue } from "react-native-reanimated";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import { GROW_LEADS, setGrowLeadEnabled, type GrowLead } from "../motion/growLead";
import { useMotion } from "../motion/motion";
import { useUiTheme } from "../theme/UiTheme";
import { SheetWindow, type GrowLook } from "./SheetWindow";
import type { SheetGrow } from "./useSheetGrow";

const STILL = makeMutable(0);

function Plate({ lead, width, height, background }: { lead: GrowLead; width: SheetGrow["width"]; height: SheetGrow["height"]; background: string }) {
  // A plate draws only inside its box: without one it would be the whole screen.
  const alpha = useDerivedValue(() => (lead.box.value ? lead.plate.value : 0));
  const grow = useMemo<GrowLook>(() => ({ box: lead.box, share: lead.share, drop: STILL, alpha, width, height }), [alpha, height, lead, width]);
  return <SheetWindow grow={grow} background={background} />;
}

// The plates a tap grows at once (growLead.ts), under the screens that take
// them over. At rest they are transparent and draw nothing. It has no props:
// a render of the screen around it does not render it.
export const GrowLeadPlates = React.memo(function GrowLeadPlates() {
  const { colors } = useUiTheme();
  const { reduced } = useMotion();
  const window = useSafeAreaFrame();
  const width = useSharedValue(window.width);
  const height = useSharedValue(window.height);
  useEffect(() => {
    width.value = window.width;
    height.value = window.height;
  }, [height, width, window.height, window.width]);
  useEffect(() => {
    setGrowLeadEnabled(!reduced);
    return () => setGrowLeadEnabled(false);
  }, [reduced]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {GROW_LEADS.map((lead, index) => (
        <Plate key={index} lead={lead} width={width} height={height} background={colors.canvas} />
      ))}
    </View>
  );
});
