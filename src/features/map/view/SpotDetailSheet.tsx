import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { Platform, View, type TextInput } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedRef, useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";

import type { AppLanguage, Spot, SpotWithMetrics } from "../../../app/types";
import { ImeKeyboardAvoidingView } from "../../../ui/ImeKeyboardAvoidingView";
import { PhotoViewer, usePhotoViewer } from "../../../ui/overlays/PhotoViewer";
import { SheetFrame } from "../../../ui/overlays/Sheet";
import { useSheetGrow } from "../../../ui/overlays/useSheetGrow";
import { useSheetPull } from "../../../ui/overlays/useSheetPull";
import { space } from "../../../ui/tokens/webTokens";
import type { GoBackContext } from "../navigation/useLayerBack";
import type { PostDetailFormat } from "../postDetail/PostDetailBody";
import { PostHead, PostMain, type PostHandlers } from "../postDetail/PostView";
import { PostLikeBurst } from "../postDetail/PostLikeBurst";
import { postBack, postCover } from "../postDetail/postCover";
import { usePostDoubleTap } from "../postDetail/usePostDoubleTap";
import { useShowSpotOnMap, type ShowSpotOnMapInput } from "../postDetail/useShowSpotOnMap";
import { postViewerPhoto } from "../../spots/postViewerPhoto";
import { InlineRepliesSection, type InlineRepliesContext } from "../replies/InlineRepliesSection";
import { ReplyComposer, type ReplyComposerContext } from "../replies/ReplyComposer";
import type { RenderTopicPills } from "./viewTypes";

export type SpotDetailSheetContext = GoBackContext &
  InlineRepliesContext &
  ReplyComposerContext &
  PostDetailFormat &
  ShowSpotOnMapInput & {
    askReport: (spot: Spot) => void;
    language: AppLanguage;
    openSpotEditor: (spot: SpotWithMetrics) => void;
    renderTopicPills: RenderTopicPills;
    selectedAuthorHandle: string;
    selectedAvatarUrl: string | null;
    shareSpot: (spot: Spot) => void | Promise<void>;
    toggleLike: (spot: Spot) => void | Promise<void>;
    toggleSave: (spot: Spot) => void | Promise<void>;
    topUiInset: number;
  };

// webapp/src/features/spots/SpotDetailSheet.tsx: the open post over the
// whole screen. Its header goes back one step, the replies sit right under
// the post and the reply field stays above the keyboard. It grows out of the
// card or row that opened it, a finger can pull it back down from its top,
// and it shrinks back on every way out while `closing` keeps it mounted.
// PostDetailSlot keeps it mounted while `hidden`, so nothing of one post may
// stay for the next: it opens at its top, with no photo or like burst open.
export function SpotDetailSheet({ ctx, closing = false, hidden = false, onClosed }: { ctx: SpotDetailSheetContext; closing?: boolean; hidden?: boolean; onClosed?: () => void }) {
  const { selected, replying, openReplies, t, language } = ctx;
  const grow = useSheetGrow({ closing, onClosed, backLead: postBack });
  const scrollTop = useSharedValue(0);
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollTop.value = event.contentOffset.y;
  });
  const pull = useSheetPull({ grow, scrollTop, closing, onBack: ctx.goBack });
  const viewer = usePhotoViewer();
  const replyInputRef = useRef<TextInput | null>(null);
  const showOnMap = useShowSpotOnMap(ctx);
  const doubleTap = usePostDoubleTap({
    spot: selected,
    readOnlyGuest: ctx.readOnlyGuest,
    onThank: (spot) => void ctx.toggleLike(spot),
    onOpenPhoto: (index) => {
      const photo = selected ? postViewerPhoto(selected, language, index) : null;
      if (photo) viewer.open(photo);
    },
  });
  // The post's controls act on the post shown now, through one handler
  // object that never changes (PostView.tsx).
  const live = useRef({ ctx, doubleTap, showOnMap });
  live.current = { ctx, doubleTap, showOnMap };
  const on = useMemo<PostHandlers>(() => {
    const act = (run: (c: SpotDetailSheetContext, spot: SpotWithMetrics) => unknown) => () => {
      const spot = live.current.ctx.selected;
      if (spot) void run(live.current.ctx, spot);
    };
    return {
      back: () => live.current.ctx.goBack(),
      openProfile: (userId) => void live.current.ctx.openProfile(userId),
      openTopic: (topic) => live.current.ctx.openTopicHub(topic),
      edit: act((c, spot) => c.openSpotEditor(spot)),
      report: act((c, spot) => c.askReport(spot)),
      like: act((c, spot) => c.toggleLike(spot)),
      // The reply button goes to the field; a guest gets the sign-in prompt.
      reply: () => {
        if (live.current.ctx.canInteract("reply")) replyInputRef.current?.focus();
      },
      save: act((c, spot) => c.toggleSave(spot)),
      share: act((c, spot) => c.shareSpot(spot)),
      showOnMap: act((_, spot) => live.current.showOnMap(spot)),
      postPress: (event) => live.current.doubleTap.onPostPress(event),
      photoPress: (event, index) => live.current.doubleTap.onPhotoPress(event, index),
    };
  }, []);
  const { formatDetailTimestamp, formatEventTag, formatSpotDistance, visibilityLabelFor } = ctx;
  const format = useMemo(
    () => ({ formatDetailTimestamp, formatEventTag, formatSpotDistance, visibilityLabelFor }),
    [formatDetailTimestamp, formatEventTag, formatSpotDistance, visibilityLabelFor],
  );

  useLayoutEffect(() => {
    if (!hidden) postCover.value = closing ? 0 : 1;
  }, [closing, hidden]);
  useLayoutEffect(
    () => () => {
      postCover.value = 0;
    },
    [],
  );
  // Hidden: the next post opens at its top.
  useLayoutEffect(() => {
    if (!hidden) return;
    scroller.current?.scrollTo({ y: 0, animated: false });
    scrollTop.value = 0;
  }, [hidden]);
  useEffect(() => {
    if (!closing) return;
    viewer.close();
    doubleTap.clearBurst();
  }, [closing]);

  useEffect(() => {
    if (!closing && selected && replying?.id !== selected.id) void openReplies(selected);
  }, [closing, openReplies, replying?.id, selected]);

  if (!selected) return null;

  return (
    <SheetFrame grow={grow} label={t.post} closing={closing}>
      <ImeKeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "android" ? "height" : "padding"}>
        <View style={{ flex: 1, paddingTop: ctx.topUiInset }}>
          <GestureDetector gesture={pull}>
            <View style={{ flex: 1 }}>
              <PostHead
                spot={selected}
                handle={ctx.selectedAuthorHandle}
                avatarUrl={ctx.selectedAvatarUrl}
                language={language}
                t={t}
                readOnlyGuest={ctx.readOnlyGuest}
                demo={ctx.demo}
                on={on}
              />
              <Animated.ScrollView
                ref={scroller}
                keyboardShouldPersistTaps="handled"
                overScrollMode="never"
                onScroll={onScroll}
                scrollEventThrottle={16}
                contentContainerStyle={{ paddingBottom: space[2] }}
              >
                <PostMain spot={selected} language={language} t={t} format={format} renderTopicPills={ctx.renderTopicPills} paused={closing} on={on} />
                {replying?.id === selected.id ? <InlineRepliesSection ctx={ctx} /> : null}
              </Animated.ScrollView>
            </View>
          </GestureDetector>
          <ReplyComposer ctx={ctx} inputRef={replyInputRef} />
        </View>
      </ImeKeyboardAvoidingView>
      {doubleTap.burst ? <PostLikeBurst key={doubleTap.burst.key} burst={doubleTap.burst} onDone={doubleTap.clearBurst} /> : null}
      <PhotoViewer photo={viewer.photo} onClose={viewer.close} />
    </SheetFrame>
  );
}
