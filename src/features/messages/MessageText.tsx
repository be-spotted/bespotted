import React from "react";
import { Linking, Text } from "react-native";

import { useUiTheme } from "../../ui/theme/UiTheme";
import { type } from "../../ui/tokens/webTokens";
import { linkLabel, splitCaptionLinks } from "../spots/captionLinks";

// A private message links only web addresses, each shown as one short line:
// the domain and the start of the path. The link keeps the full address.
export function MessageText({ text }: { text: string }) {
  const { colors } = useUiTheme();
  return (
    <Text style={[type.body, { color: colors.textPrimary }]}>
      {splitCaptionLinks(text).map((segment, index) =>
        segment.url ? (
          <Text
            key={index}
            accessibilityRole="link"
            accessibilityHint={segment.url}
            numberOfLines={1}
            onPress={() => void Linking.openURL(segment.url as string).catch(() => undefined)}
            style={{ color: colors.accent }}
          >
            {linkLabel(segment.text)}
          </Text>
        ) : (
          segment.text
        ),
      )}
    </Text>
  );
}
