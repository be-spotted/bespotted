import { Image } from "expo-image";
import React, { useState } from "react";
import { Text, View } from "react-native";

import { cachedMediaSource, signedMediaExpiry, stableMediaCacheKey } from "../../lib/mediaUrl";
import { Icon, type IconName } from "../controls/Icon";
import { useUiTheme } from "../theme/UiTheme";
import { initialOf } from "./labels";


// webapp/src/ui/Avatar.tsx ProfileAvatar: the picture, or the person's
// initial on a neutral disc when there is none or it fails to load. Never the
// brand mark, so no user's post looks official.
export function Avatar({ uri, name, size }: { uri?: string | null; name: string; size: number }) {
  const { colors } = useUiTheme();
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const round = { width: size, height: size, borderRadius: size / 2 };
  if (uri && uri !== failedUri) {
    // Every list answer signs the same picture again. Cached by its path it is
    // fetched once and stays with no network; any other address may name its
    // picture in the query, so it is its own key.
    const signed = signedMediaExpiry(uri) !== null;
    return (
      <Image
        source={signed ? cachedMediaSource(uri) : { uri }}
        accessible
        accessibilityLabel={name}
        accessibilityRole="image"
        contentFit="cover"
        // expo-image's default "disk" skips the memory cache, so every row
        // that scrolls back in decoded its avatar from disk again.
        cachePolicy="memory-disk"
        recyclingKey={signed ? stableMediaCacheKey(uri) : uri}
        onError={() => setFailedUri(uri)}
        style={[round, { backgroundColor: colors.surfaceHover }]}
      />
    );
  }
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={name}
      style={[
        round,
        {
          backgroundColor: colors.surfaceHover,
          borderWidth: 1,
          borderColor: colors.border,
          alignItems: "center",
          justifyContent: "center",
        },
      ]}
    >
      <Text
        allowFontScaling={false}
        style={{
          color: colors.textSecondary,
          fontSize: Math.round(size * 0.42),
          fontWeight: "600",
          includeFontPadding: false,
        }}
      >
        {initialOf(name)}
      </Text>
    </View>
  );
}

// webapp/src/ui/IconAvatar.tsx: an icon in a person's place (an anonymous
// author, a system notice), a ringed circle of the avatar's size.
export function IconAvatar({ icon, size, label }: { icon: IconName; size: number; label?: string }) {
  const { colors } = useUiTheme();
  return (
    <View
      accessible={!!label}
      accessibilityRole={label ? "image" : undefined}
      accessibilityLabel={label}
      importantForAccessibility={label ? "yes" : "no-hide-descendants"}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1,
        borderColor: colors.borderStrong,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={icon} size={Math.round(size / 2)} color={colors.textSecondary} />
    </View>
  );
}
