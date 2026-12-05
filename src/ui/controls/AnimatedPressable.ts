import { Pressable } from "react-native";
import Animated from "react-native-reanimated";

// A Pressable whose style can take an animated transform, for the press scale
// (src/ui/motion/usePressScale.ts).
export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
