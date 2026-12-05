import React from "react";
import { Pressable, Text, View } from "react-native";

import { useUiTheme } from "../theme/UiTheme";
import { radius, space, type } from "../tokens/webTokens";

const MIN_HEIGHT = 48;

// webapp/src/ui/HeaderPerson.tsx: a person as a panel's title (the open
// post's author): a 40px picture, the name and, under it, the @handle. With
// `open` it opens their profile.
export function HeaderPerson({
  picture,
  name,
  handle,
  open,
}: {
  picture: React.ReactNode;
  name: string;
  handle?: string | null;
  open?: { label: string; onOpen: () => void };
}) {
  const { colors } = useUiTheme();
  const body = (
    <>
      {picture}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={[type.body, { fontWeight: "700", color: colors.textPrimary }]}>
          {name}
        </Text>
        {handle ? (
          <Text numberOfLines={1} style={[type.body, { color: colors.textSecondary }]}>
            {handle}
          </Text>
        ) : null}
      </View>
    </>
  );
  const row = { flex: 1, minWidth: 0, minHeight: MIN_HEIGHT, paddingHorizontal: space[2], flexDirection: "row", alignItems: "center", gap: space[3] } as const;
  if (!open) {
    return (
      <View accessible accessibilityRole="header" style={row}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${open.label}: ${name}`}
      onPress={open.onOpen}
      style={({ pressed }) => [row, { borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceHover : "transparent" }]}
    >
      {body}
    </Pressable>
  );
}
