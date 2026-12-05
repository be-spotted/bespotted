import React, { useEffect, type RefObject } from "react";
import { Pressable, Text, View, type TextInput } from "react-native";

import type { AppLanguage, Reply, Spot, SpotWithMetrics } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { MENTION_COPY } from "../../../i18n/mentionCopy";
import { POST_VIEW_COPY } from "../../../i18n/postViewCopy";
import type { BespottedApi } from "../../../lib/api/client";
import { copyOrOriginal } from "../../../lib/imageSizes";
import { mediaUrlFor } from "../../../lib/media";
import { Button } from "../../../ui/controls/Button";
import { Avatar } from "../../../ui/lists/Avatar";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { radius, space, type } from "../../../ui/tokens/webTokens";
import { MentionSuggestions } from "../../spots/MentionSuggestions";
import { useMentionField } from "../../spots/useMentionField";
import { ReplyInput } from "./ReplyInput";
import type { ReplyCopy } from "./replyCopy";

const AVATAR = 36;
const FIELD_MIN_HEIGHT = 44;

export type ReplyComposerContext = {
  api: BespottedApi;
  bottomUiInset: number;
  currentUserId: string;
  demo: boolean;
  editingReply: Reply | null;
  effectiveUserAvatar: string | null | undefined;
  language: AppLanguage;
  profileAvatarSmallUrl?: string | null;
  profileDisplayName: string;
  readOnlyGuest: boolean;
  replyBody: string;
  replyCopy: ReplyCopy;
  replySending: boolean;
  replyTarget: Reply | null;
  replying: SpotWithMetrics | null;
  requireAuth: (reason: string) => boolean;
  selected: SpotWithMetrics | null;
  sendReply: () => void | Promise<void>;
  setReplyBody: (body: string) => void;
  spots: Spot[];
  t: (typeof COPY)[AppLanguage];
  userName: string;
};

// webapp/src/features/spots/InlineReplies.tsx InlineReplyComposer: the reply
// field pinned under the open post, above the keyboard. A guest gets the
// field's own empty shape, which opens the sign-in prompt. Replies are always
// signed, so under an anonymous post one muted line says under which name.
export function ReplyComposer({ ctx, inputRef }: { ctx: ReplyComposerContext; inputRef: RefObject<TextInput | null> }) {
  const { colors } = useUiTheme();
  const { t, replyTarget, replyBody, editingReply, language } = ctx;
  const mentions = useMentionField({ source: ctx, value: replyBody, onChange: ctx.setReplyBody });
  const sendLabel = editingReply ? ctx.replyCopy.save : t.reply;

  useEffect(() => {
    if (replyTarget || editingReply) mentions.fieldRef.current?.focus();
  }, [editingReply, mentions.fieldRef, replyTarget]);

  if (!ctx.replying) return null;
  const frame = {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: space[2],
    paddingTop: 10,
    paddingHorizontal: 10,
    paddingBottom: ctx.bottomUiInset + 20,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  } as const;

  if (ctx.readOnlyGuest) {
    return (
      <View style={frame}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.writeReply}
          onPress={() => ctx.requireAuth("reply")}
          style={{
            flex: 1,
            minHeight: FIELD_MIN_HEIGHT,
            justifyContent: "center",
            paddingHorizontal: 14,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.borderStrong,
            backgroundColor: colors.surface,
          }}
        >
          <Text style={{ fontSize: 16, lineHeight: 24, color: colors.textTertiary }}>{t.writeReply}</Text>
        </Pressable>
      </View>
    );
  }

  const send = () => void ctx.sendReply();
  const signedAs = ctx.selected?.isAnonymous
    ? POST_VIEW_COPY[language].replyAs(ctx.profileDisplayName.trim() || ctx.userName)
    : null;
  return (
    <View style={frame}>
      {signedAs ? (
        <Text style={[type.caption, { flexBasis: "100%", paddingHorizontal: space[1], color: colors.textSecondary }]}>{signedAs}</Text>
      ) : null}
      <Avatar uri={mediaUrlFor(copyOrOriginal(ctx.effectiveUserAvatar, ctx.profileAvatarSmallUrl))} name={ctx.userName} size={AVATAR} />
      <View style={{ flex: 1, minWidth: 0 }}>
        {mentions.open ? (
          <MentionSuggestions
            suggestions={mentions.suggestions}
            label={MENTION_COPY[language].list}
            placement="above"
            onPick={mentions.pick}
          />
        ) : null}
        <ReplyInput
          ref={(node) => {
            mentions.fieldRef.current = node;
            inputRef.current = node;
          }}
          accessibilityLabel={t.writeReply}
          onChangeText={ctx.setReplyBody}
          onSubmit={send}
          onSelectionChange={mentions.fieldProps.onSelectionChange}
          onBlur={mentions.fieldProps.onBlur}
          placeholder={replyTarget ? `${t.reply}: ${replyTarget.authorName}` : t.writeReply}
          value={replyBody}
        />
      </View>
      <Button
        mode="contained"
        size="compact"
        icon="send"
        iconOnly
        label={sendLabel}
        loading={ctx.replySending}
        disabled={!replyBody.trim() || ctx.replySending}
        onPress={send}
      />
    </View>
  );
}
