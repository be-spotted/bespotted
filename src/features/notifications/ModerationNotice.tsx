import React, { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";

import type { AppLanguage, NotificationItem } from "../../app/types";
import { NOTIFICATIONS_COPY } from "../../i18n/notificationsCopy";
import { IconAvatar } from "../../ui/lists/Avatar";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { nativeTargetMin, space, type } from "../../ui/tokens/webTokens";
import { MODERATION_APPEAL_EMAIL, moderationAppealUrl, moderationNoticeText } from "../map/notifications/notificationInbox";
import { NotificationRow } from "./NotificationRow";
import type { NotificationGlyph } from "./notificationRowText";

const PICTURE = 40;

// webapp/src/features/settings/ModerationNotice.tsx: a notice scans like any
// notification, the title, the date and one line of the decision. A tap opens
// the whole statement the law asks for in place, as short lines, then
// labelled lines for the quoted content, the appeal and the reference.
export function ModerationNotice({
  item,
  language,
  timestamp,
  icon,
  unread,
  onExpand,
  onOpenPost,
}: {
  item: NotificationItem;
  language: AppLanguage;
  timestamp: string;
  icon: NotificationGlyph;
  unread: boolean;
  onExpand: () => void;
  onOpenPost: () => void;
}) {
  const { colors } = useUiTheme();
  const [open, setOpen] = useState(false);
  const text = moderationNoticeText(item, language);
  if (!text) return null;
  const info = item.moderation;
  const copy = NOTIFICATIONS_COPY[language];
  const line = [type.body, { color: colors.textPrimary }];
  const label = [type.caption, { marginTop: space[2], color: colors.textTertiary }];
  const value = [type.caption, { marginTop: 2, color: colors.textSecondary }];
  const reference = text.referenceLabel && info?.reference ? info.reference : null;
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <NotificationRow
        leading={<IconAvatar icon={icon} size={PICTURE} />}
        actor={text.title}
        kind=""
        date={timestamp}
        caption={text.parts[0] ?? null}
        unread={unread}
        strongCaption={false}
        open={open}
        divider={false}
        accessibilityLabel={[text.title, timestamp, text.parts[0]].filter(Boolean).join(", ")}
        onPress={() => {
          if (!open) onExpand();
          setOpen(!open);
        }}
      />
      {open ? (
        <View style={{ gap: space[1], paddingLeft: space[4] + PICTURE + space[3], paddingRight: space[4], paddingBottom: space[3] }}>
          {text.parts.slice(1).map((part) => (
            <Text key={part} style={line}>
              {part}
            </Text>
          ))}
          {info?.preview && !text.quoted ? (
            <View>
              <Text style={label}>{copy.content}</Text>
              <Text style={value}>{`„${info.preview}”`}</Text>
            </View>
          ) : null}
          {text.appeal ? (
            <View>
              <Text style={label}>{copy.appeal}</Text>
              <Text style={value}>
                {text.appeal.lead}
                <Text
                  accessibilityRole="link"
                  style={{ color: colors.accent, textDecorationLine: "underline" }}
                  onPress={() => void Linking.openURL(moderationAppealUrl(item, language)).catch(() => undefined)}
                >
                  {MODERATION_APPEAL_EMAIL}
                </Text>
                {text.appeal.tail}
              </Text>
            </View>
          ) : null}
          {reference ? (
            <View>
              <Text style={label}>{(text.referenceLabel ?? "").replace(/[:\s]+$/, "")}</Text>
              <Text selectable style={[value, { fontVariant: ["tabular-nums"] }]}>
                {reference}
              </Text>
            </View>
          ) : null}
          {text.openPost ? (
            <Pressable
              accessibilityRole="button"
              onPress={onOpenPost}
              hitSlop={{ top: (nativeTargetMin - 24) / 2, bottom: (nativeTargetMin - 24) / 2 }}
              style={{ alignSelf: "flex-start", paddingVertical: space[1] }}
            >
              <Text style={[type.caption, { color: colors.accent, textDecorationLine: "underline" }]}>{text.openPost}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
