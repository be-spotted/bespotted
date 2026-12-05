import React from "react";
import { Text } from "react-native";

import type { AppLanguage } from "../../../app/types";
import { NEARBY_HUB_ID } from "../../../lib/configConstants";
import { LIST_EMPTY_COPY } from "../../../i18n/listEmptyCopy";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { EmptyState } from "../../../ui/lists/EmptyState";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import type { AppCopy } from "./viewTypes";

export type FeedEmptyContext = {
  activeFeedArea?: unknown;
  activeHubId: string;
  feedFollowingOnly: boolean;
  language: AppLanguage;
  readOnlyGuest: boolean;
  selectFeedAudience: (followingOnly: boolean) => void;
  startPlacing: () => void;
  t: AppCopy;
};

// webapp/src/features/map/FeedEmpty.tsx: why the feed has no posts, and the
// one way forward. A guest cannot post, so an empty feed offers a guest nothing.
export function FeedEmpty({ ctx, inline = false }: { ctx: FeedEmptyContext; inline?: boolean }) {
  const { t } = ctx;
  const title = ctx.feedFollowingOnly
    ? t.noFollowingPosts
    : ctx.activeFeedArea
      ? SHELL_COPY[ctx.language].feedAreaEmpty
      : ctx.activeHubId === NEARBY_HUB_ID
        ? t.noResults
        : t.hubEmpty;
  const action = ctx.feedFollowingOnly
    ? { label: LIST_EMPTY_COPY[ctx.language].showNearby, onPress: () => ctx.selectFeedAudience(false) }
    : ctx.readOnlyGuest
      ? undefined
      : { label: t.newSpot, onPress: ctx.startPlacing };
  return <EmptyState inline={inline} title={title} action={action} />;
}

export type FeedEndNoteContext = {
  demo: boolean;
  feedbackAvailable: boolean;
  language: AppLanguage;
  openFeedback: () => void;
};

// webapp/src/features/map/FeedEndNote.tsx: one quiet line after the last
// post of the list, the way to report a bug or an idea. Never in the card row.
export function FeedEndNote({ ctx }: { ctx: FeedEndNoteContext }) {
  const { colors } = useUiTheme();
  if (ctx.demo || !ctx.feedbackAvailable) return null;
  const copy = SHELL_COPY[ctx.language];
  return (
    <Text style={[type.caption, { paddingHorizontal: space[4], textAlign: "center", color: colors.textTertiary }]}>
      {copy.feedEndNote}{" "}
      <Text accessibilityRole="link" onPress={() => ctx.openFeedback()} suppressHighlighting style={{ color: colors.accent, textDecorationLine: "underline" }}>
        {copy.feedEndLink}
      </Text>
    </Text>
  );
}
