import { useEffect, useState } from "react";
import type { ViewStyle } from "react-native";

// MapLibre draws a ViewAnnotation from a picture of its view and keeps the
// view itself in a container far off the screen. That container gets its place
// only when the map is laid out again, and React Native lays the map out only
// when its frame changes: until then the view lies in the map's corner, a
// second pin over the map. One pixel of height, under the feed, gives the map
// that layout each time an annotation appears.
export function useAnnotationHome(shown: boolean): ViewStyle {
  const [nudge, setNudge] = useState(0);
  useEffect(() => {
    if (shown) setNudge((current) => current ^ 1);
  }, [shown]);
  return { bottom: -nudge };
}
