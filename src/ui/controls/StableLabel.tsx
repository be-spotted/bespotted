import React from "react";
import { Text, View, type StyleProp, type TextStyle } from "react-native";

// webapp/src/ui/StableLabel.tsx: a label as wide as the widest text it can
// show. The spare texts are laid out with no height, so they only set the
// width; a control whose text changes never resizes or moves its neighbours.
export function StableLabel({
  align = "center",
  alternatives,
  text,
  style,
}: {
  /** "start" keeps the spare room at the end (the composer chips). */
  align?: "center" | "start";
  alternatives: string[];
  text: string;
  style: StyleProp<TextStyle>;
}) {
  const others = alternatives.filter((value, index) => value !== text && alternatives.indexOf(value) === index);
  return (
    <View style={{ alignItems: align === "start" ? "flex-start" : "center" }}>
      <Text numberOfLines={1} style={style}>
        {text}
      </Text>
      {others.map((value) => (
        <Text
          key={value}
          numberOfLines={1}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[style, { height: 0, opacity: 0 }]}
        >
          {value}
        </Text>
      ))}
    </View>
  );
}
