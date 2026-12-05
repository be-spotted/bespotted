import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { KeyboardController } from "react-native-keyboard-controller";
import Animated from "react-native-reanimated";
import { useSafeAreaFrame } from "react-native-safe-area-context";

import type { AppLanguage } from "../../app/types";
import { UI_COPY } from "../../i18n/copyUi";
import { Button } from "../../ui/controls/Button";
import { IconButton } from "../../ui/controls/IconButton";
import { Pill } from "../../ui/controls/Pill";
import { usePopGrow } from "../../ui/motion/usePopGrow";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { elevation, radius, space, type } from "../../ui/tokens/webTokens";
import { TOP_BAR_AVATAR } from "../map/view/TopBar";
import { FEEDBACK_LAYER } from "./feedbackLayer";
import { SUPPORT_COPY } from "./supportCopy";

type Kind = "bug" | "idea";

const MAX_LENGTH = 2000;
const COUNTER_FROM = 1800;
// moderation.css .feedback-note: min(320px, 100vw - 16px), GAP under the
// avatar, at least EDGE from the screen's side.
const NOTE_WIDTH = 320;
const WINDOW_MARGIN = 16;
const GAP = 4;
const EDGE = 8;
const CLOSE_BOX = 36;
const FIELD = { fontSize: 16, lineHeight: 22, minHeight: 66, maxHeight: 180 } as const;

export type FeedbackNoteContext = {
  clearFeedbackError: () => void;
  closeFeedback: () => void;
  feedbackError: "rate_limited" | "send_failed" | null;
  feedbackOpen: boolean;
  feedbackSending: boolean;
  fullScreenOpen: boolean;
  language: AppLanguage;
  profileEditorOpen?: boolean;
  savedSpotsOpen?: boolean;
  searchFullscreenOpen?: boolean;
  submitFeedback: (category: Kind | "other", message: string) => Promise<boolean>;
  topUiInset: number;
};

type Draft = { kind: Kind | null; message: string };

// webapp/src/features/moderation/FeedbackNote.tsx: the feedback form, a small
// note that grows out of the avatar, docs/UI_GUIDELINES.md "Settings". One
// field; the kind is optional and nothing is chosen at first, which sends
// "other". Closing keeps the words until they are sent, so the avatar, a
// sheet or Back never costs a message.
export function FeedbackNote({ ctx }: { ctx: FeedbackNoteContext }) {
  const [draft, setDraft] = useState<Draft>({ kind: null, message: "" });
  const { feedbackOpen: open, closeFeedback } = ctx;

  // A sheet or the search that opens later takes the whole screen and the
  // avatar with it, so the note goes too and does not lie on top.
  const covered = ctx.fullScreenOpen || !!ctx.searchFullscreenOpen || !!ctx.savedSpotsOpen || !!ctx.profileEditorOpen;
  const wasCovered = useRef(covered);
  useEffect(() => {
    if (open && covered && !wasCovered.current) closeFeedback();
    wasCovered.current = covered;
  }, [open, covered, closeFeedback]);

  if (!open) return null;
  return <NoteCard ctx={ctx} draft={draft} setDraft={setDraft} />;
}

function NoteCard({
  ctx,
  draft,
  setDraft,
}: {
  ctx: FeedbackNoteContext;
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
}) {
  const { colors } = useUiTheme();
  const window = useSafeAreaFrame();
  const grow = usePopGrow(true);
  const copy = SUPPORT_COPY[ctx.language];
  const { kind, message } = draft;
  const field = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const stillFocused = useRef(false);
  stillFocused.current = focused;
  // The field unmounts with the note and Keyboard.dismiss blurs it by its
  // React tag, which misses then: the keyboard stayed up with no field. This
  // hides it natively, whichever way the note closes.
  useEffect(
    () => () => {
      if (stillFocused.current) void KeyboardController.dismiss();
    },
    [],
  );
  const empty = message.trim().length === 0;

  const width = Math.min(NOTE_WIDTH, window.width - WINDOW_MARGIN);
  const right = Math.max(EDGE, TOP_BAR_AVATAR.right);
  const avatarTop = ctx.topUiInset + TOP_BAR_AVATAR.top;
  const top = avatarTop + TOP_BAR_AVATAR.size + GAP;
  // It grows out of the middle of the avatar.
  const half = TOP_BAR_AVATAR.size / 2;
  const origin = [width - (TOP_BAR_AVATAR.right - right) - half, avatarTop + half - top, 0];
  const counter = message.length >= COUNTER_FROM ? `${message.length}/${MAX_LENGTH}` : null;
  const kinds: ReadonlyArray<{ value: Kind; label: string }> = [
    { value: "bug", label: copy.bug },
    { value: "idea", label: copy.idea },
  ];
  const send = () =>
    void ctx.submitFeedback(kind ?? "other", message).then((sent) => {
      if (sent) setDraft({ kind: null, message: "" });
    });

  return (
    <View pointerEvents="box-none" style={FEEDBACK_LAYER}>
      {/* A tap beside an empty note puts it away; written words are never
          lost to a stray tap, so there it only puts the keyboard away. With
          words and no keyboard the map keeps its taps. */}
      {empty || focused ? (
        <Pressable
          accessibilityElementsHidden
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
          onPress={() => {
            if (empty) {
              ctx.closeFeedback();
              return;
            }
            field.current?.blur();
            void KeyboardController.dismiss();
          }}
        />
      ) : null}
      <Animated.View
        accessibilityLabel={copy.feedbackTitle}
        style={[
          styles.note,
          {
            top,
            right,
            width,
            borderColor: colors.border,
            backgroundColor: colors.surfaceRaised,
            transformOrigin: origin,
          },
          grow,
        ]}
      >
        <View style={styles.head}>
          <Text style={[type.label, { color: colors.textSecondary }]}>{copy.feedbackTo}</Text>
          <IconButton
            icon="close"
            size={20}
            box={CLOSE_BOX}
            label={UI_COPY[ctx.language].uiClose}
            tone="variant"
            onPress={ctx.closeFeedback}
          />
        </View>
        <TextInput
          ref={field}
          autoFocus
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          multiline
          maxLength={MAX_LENGTH}
          accessibilityLabel={copy.feedbackPrompt}
          placeholder={copy.feedbackPrompt}
          placeholderTextColor={colors.textTertiary}
          value={message}
          onChangeText={(next) => {
            ctx.clearFeedbackError();
            setDraft((current) => ({ ...current, message: next }));
          }}
          selectionColor={colors.accent}
          cursorColor={colors.accent}
          textAlignVertical="top"
          style={[styles.field, { color: colors.textPrimary }]}
        />
        {ctx.feedbackError || counter ? (
          <View style={styles.status}>
            {ctx.feedbackError ? (
              <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={[type.caption, styles.grow, { color: colors.danger }]}>
                {ctx.feedbackError === "rate_limited" ? copy.feedbackRateLimited : copy.feedbackFailed}
              </Text>
            ) : null}
            {counter ? <Text style={[type.caption, styles.counter, { color: colors.textSecondary }]}>{counter}</Text> : null}
          </View>
        ) : null}
        <View style={styles.foot}>
          <View accessibilityLabel={copy.feedbackKindLabel} style={styles.kinds}>
            {kinds.map((option) => {
              const on = kind === option.value;
              return (
                <Pill
                  key={option.value}
                  small
                  label={option.label}
                  selected={on}
                  onPress={() => {
                    ctx.clearFeedbackError();
                    setDraft((current) => ({ ...current, kind: on ? null : option.value }));
                  }}
                />
              );
            })}
          </View>
          <Button
            mode="contained"
            label={copy.send}
            loading={ctx.feedbackSending}
            disabled={message.trim().length < 3 || ctx.feedbackSending}
            onPress={send}
          />
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  note: {
    position: "absolute",
    paddingTop: space[2],
    paddingRight: space[2],
    paddingBottom: space[2],
    paddingLeft: space[4],
    borderWidth: 1,
    borderRadius: radius.lg,
    boxShadow: elevation.mapPopup,
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  field: {
    ...FIELD,
    paddingTop: space[1],
    paddingRight: space[2],
    paddingBottom: 0,
    paddingLeft: 0,
    fontWeight: "400",
  },
  status: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: space[2],
    paddingTop: space[1],
    paddingRight: space[2],
  },
  grow: { flexShrink: 1 },
  counter: { marginLeft: "auto" },
  foot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[2],
    marginTop: space[2],
  },
  kinds: { flexDirection: "row", flexWrap: "wrap", gap: space[2], flexShrink: 1 },
});
