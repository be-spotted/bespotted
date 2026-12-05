import { Image } from "expo-image";
import React from "react";
import { Text, View } from "react-native";

import { useAppToast } from "../../app/AppOverlays";
import type { AppLanguage } from "../../app/types";
import type { BespottedApi } from "../../lib/api/client";
import type { ScheduledSpot } from "../../lib/api/types";
import { copyOrOriginal } from "../../lib/imageSizes";
import { mediaUrlFor } from "../../lib/media";
import { Button } from "../../ui/controls/Button";
import { Icon } from "../../ui/controls/Icon";
import { Alert } from "../../ui/overlays/alertQueue";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space, type } from "../../ui/tokens/webTokens";
import { formatPublishAt, SCHEDULE_COPY } from "../spots/schedule";
import { useScheduledSpots } from "./useScheduledSpots";

const THUMB = 48;

// webapp ScheduledSpotsSection: the owner's posts that wait for their publish
// time, above their published posts. Nothing shows when none wait.
export function ScheduledSpotsSection({ api, language, userId }: { api: BespottedApi; language: AppLanguage; userId: string }) {
  const { colors } = useUiTheme();
  const toast = useAppToast();
  const copy = SCHEDULE_COPY[language];
  const scheduled = useScheduledSpots(api, userId);

  const askCancel = (item: ScheduledSpot) =>
    Alert.alert(copy.cancelTitle, copy.cancelBody, [
      { text: copy.keep, style: "cancel" },
      {
        text: copy.cancelConfirm,
        style: "destructive",
        onPress: async () => {
          const result = await scheduled.cancel(item.id);
          toast(result === "cancelled" ? copy.cancelled : result === "published" ? copy.alreadyPublished : copy.cancelFailed);
        },
      },
    ]);

  if (scheduled.failed) {
    return (
      <View
        accessibilityRole="alert"
        style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: colors.border }}
      >
        <Text style={[type.body, { flex: 1, color: colors.textSecondary }]}>{copy.loadFailed}</Text>
        <Button mode="text" size="compact" label={copy.retry} onPress={scheduled.retry} />
      </View>
    );
  }
  if (!scheduled.items.length) return null;
  return (
    <View accessibilityLabel={copy.listTitle} style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <View style={{ gap: space[1], paddingTop: space[3], paddingHorizontal: space[4], paddingBottom: space[2] }}>
        <Text accessibilityRole="header" style={[type.section, { color: colors.textPrimary }]}>
          {copy.listTitle}
        </Text>
        <Text style={[type.caption, { color: colors.textSecondary }]}>{copy.listHelp}</Text>
      </View>
      {scheduled.items.map((item) => {
        const thumb = mediaUrlFor(copyOrOriginal(item.imageUrl, item.imageSmallUrl));
        const when = formatPublishAt(item.publishAt, language);
        return (
          <View
            key={item.id}
            style={{ flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[4], borderTopWidth: 1, borderTopColor: colors.border }}
          >
            {thumb ? (
              <Image
                source={{ uri: thumb }}
                contentFit="cover"
                style={{ width: THUMB, height: THUMB, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised }}
              />
            ) : null}
            <View style={{ flex: 1, minWidth: 0, gap: space[1] }}>
              <Text numberOfLines={2} style={[type.body, { color: colors.textPrimary }]}>
                {item.caption}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: space[1] }}>
                <Icon name="clock-outline" size={16} color={colors.textSecondary} />
                <Text style={[type.caption, { flexShrink: 1, color: colors.textSecondary }]}>
                  {item.awaitingCheck ? copy.awaitingCheck : copy.publishesAt(when)}
                  {item.isAnonymous ? ` · ${copy.anonymous}` : ""}
                </Text>
              </View>
            </View>
            <Button
              mode="text"
              size="compact"
              danger
              label={copy.cancel}
              accessibilityLabel={`${copy.cancel}: ${when}`}
              loading={scheduled.cancellingId === item.id}
              disabled={scheduled.cancellingId !== null}
              onPress={() => askCancel(item)}
            />
          </View>
        );
      })}
    </View>
  );
}
