import React from "react";
import type { GestureResponderEvent } from "react-native";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";
import { POST_VIEW_COPY } from "../../../i18n/postViewCopy";
import type { RenderTopicPills } from "../view/viewTypes";
import { PostDetailActions } from "./PostDetailActions";
import { PostDetailBody, type PostDetailFormat } from "./PostDetailBody";
import { PostDetailHeader } from "./PostDetailHeader";

// What the post's controls do; one object for the post's whole life, so a
// render of the replies under it does not render the post again.
export type PostHandlers = {
  back: () => void;
  openProfile: (userId: string) => void;
  openTopic: (topic: string) => void;
  edit: () => void;
  report: () => void;
  like: () => void;
  reply: () => void;
  save: () => void;
  share: () => void;
  showOnMap: () => void;
  postPress: (event: GestureResponderEvent) => void;
  photoPress: (event: GestureResponderEvent, index: number) => void;
};

type PostViewProps = {
  spot: SpotWithMetrics;
  handle: string;
  avatarUrl: string | null;
  language: AppLanguage;
  t: (typeof COPY)[AppLanguage];
  readOnlyGuest: boolean;
  demo: boolean;
  format: PostDetailFormat;
  renderTopicPills: RenderTopicPills;
  paused: boolean;
  on: PostHandlers;
};

// The open post's header, body and action row: what one post shows, apart
// from its replies.
export const PostHead = React.memo(function PostHead({ spot, handle, avatarUrl, language, t, readOnlyGuest, demo, on }: Omit<PostViewProps, "format" | "renderTopicPills" | "paused">) {
  return (
    <PostDetailHeader
      spot={spot}
      handle={spot.isAnonymous ? "" : handle}
      avatarUrl={avatarUrl}
      copy={{
        anonymousAuthor: t.anonymousAuthor,
        anonymousPost: t.anonymousPost,
        editPost: t.editPost,
        more: POST_VIEW_COPY[language].more,
        openProfile: t.openProfile,
        reportPost: t.reportPost,
      }}
      language={language}
      readOnlyGuest={readOnlyGuest}
      demo={demo}
      onBack={on.back}
      onOpenProfile={() => on.openProfile(spot.authorId)}
      onEdit={on.edit}
      onReport={on.report}
    />
  );
});

export const PostMain = React.memo(function PostMain({ spot, language, t, format, renderTopicPills, paused, on }: Omit<PostViewProps, "handle" | "avatarUrl" | "readOnlyGuest" | "demo">) {
  const copy = POST_VIEW_COPY[language];
  return (
    <>
      <PostDetailBody
        spot={spot}
        language={language}
        format={format}
        meetupSafetyNote={t.meetupSafetyNote}
        paused={paused}
        renderTopicPills={renderTopicPills}
        onOpenProfile={on.openProfile}
        onOpenTopic={on.openTopic}
        onPostPress={on.postPress}
        onPhotoPress={on.photoPress}
      />
      <PostDetailActions
        spot={spot}
        language={language}
        copy={{ reply: t.reply, saveSpot: t.saveSpot, savedSpot: t.savedSpot, showOnMap: copy.showOnMap, thank: t.thank }}
        onLike={on.like}
        onReply={on.reply}
        onShowOnMap={on.showOnMap}
        onSave={on.save}
        onShare={on.share}
      />
    </>
  );
});
