import React from "react";
import { Text, View } from "react-native";

import { Button } from "../../ui/controls/Button";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { radius, space, type } from "../../ui/tokens/webTokens";
import { ChatInput } from "./ChatInput";
import type { ChatMode, ChatSpot } from "./messageLogic";
import type { MessagesCopy } from "./messagesCopy";

const QUOTE_MIN_HEIGHT = 58;

export type ChatFooterProps = {
  mode: ChatMode | null;
  personName: string;
  copy: MessagesCopy;
  cancelLabel: string;
  bottomInset: number;
  draft: string;
  sending: boolean;
  quote: ChatSpot | null;
  onDraft: (value: string) => void;
  onSend: () => void;
  onDropQuote: () => void;
  onAccept: () => void;
  onDecline: () => void;
};

// The bottom of a chat (webapp ChatView): the composer, or a notice in its
// place: accept or decline for a request, a waiting note after the first
// message, or that the person takes no messages.
export function ChatFooter(props: ChatFooterProps) {
  const { colors } = useUiTheme();
  const { mode, copy, bottomInset } = props;
  const notice = {
    paddingHorizontal: space[4],
    paddingTop: space[3],
    paddingBottom: space[3] + bottomInset,
    gap: space[3],
    borderTopWidth: 1,
    borderTopColor: colors.border,
  };
  if (mode === "request") {
    return (
      <View style={notice}>
        <Text style={[type.body, { color: colors.textSecondary }]}>
          <Text style={{ fontWeight: "700", color: colors.textPrimary }}>{props.personName}</Text> {copy.requestNotice}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: space[2] }}>
          <Button mode="outlined" label={copy.decline} onPress={props.onDecline} />
          <Button mode="contained" label={copy.accept} onPress={props.onAccept} />
        </View>
      </View>
    );
  }
  const waiting =
    mode === "pending" ? copy.pendingNotice
    : mode === "closed" ? copy.closedNotice
    : mode === "unavailable" ? copy.unavailableNotice
    : null;
  if (waiting) {
    return (
      <View accessibilityRole="text" accessibilityLiveRegion="polite" style={notice}>
        <Text style={[type.body, { color: colors.textSecondary }]}>{waiting}</Text>
      </View>
    );
  }
  if (mode !== "open" && mode !== "first") return null;
  return (
    <View>
      {props.quote ? (
        <View
          style={{
            minHeight: QUOTE_MIN_HEIGHT,
            marginTop: space[2],
            marginHorizontal: space[3],
            paddingLeft: space[3],
            paddingRight: space[1],
            flexDirection: "row",
            alignItems: "center",
            borderRadius: radius.sm,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceRaised,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[type.caption, { color: colors.textSecondary }]}>{copy.aboutPost}</Text>
            <Text numberOfLines={1} style={[type.label, { color: colors.textPrimary }]}>
              {props.quote.caption}
            </Text>
          </View>
          <Button size="compact" label={props.cancelLabel} onPress={props.onDropQuote} />
        </View>
      ) : null}
      {mode === "first" ? (
        <Text style={[type.caption, { color: colors.textSecondary, paddingHorizontal: space[4], paddingTop: space[2] }]}>
          {copy.firstHint}
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: "row",
          alignItems: "flex-end",
          gap: space[2],
          paddingHorizontal: 10,
          paddingTop: 10,
          paddingBottom: 10 + bottomInset,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }}
      >
        <ChatInput value={props.draft} placeholder={copy.placeholder} onChange={props.onDraft} />
        <Button
          mode="contained"
          size="compact"
          label={copy.send}
          loading={props.sending}
          disabled={!props.draft.trim() || props.sending}
          onPress={props.onSend}
          style={{ minHeight: 44 }}
        />
      </View>
    </View>
  );
}
