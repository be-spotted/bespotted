import type { ColorRoles } from "../../ui/tokens/webTokens";

const HEX = /^#([0-9a-f]{6})$/i;

const channels = (hex: string) => {
  const match = HEX.exec(hex);
  if (!match) return null;
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};

// CSS color-mix(in srgb, top share%, bottom): the web tints the chat with it.
export function mixColor(top: string, bottom: string, share: number): string {
  const a = channels(top);
  const b = channels(bottom);
  if (!a || !b) return bottom;
  const amount = Math.min(1, Math.max(0, share));
  return `#${a
    .map((channel, index) => Math.round(channel * amount + b[index] * (1 - amount)).toString(16).padStart(2, "0"))
    .join("")}`;
}

// webapp/src/styles/messages.css and notifications.css, by theme.
export function chatPalette(colors: ColorRoles) {
  return {
    theirBubble: colors.surfaceRaised,
    theirBubbleLine: colors.border,
    myBubble: mixColor(colors.accent, colors.surfaceRaised, 0.16),
    myBubbleLine: mixColor(colors.accent, colors.border, 0.3),
    reaction: colors.surfaceRaised,
    reactionLine: colors.border,
    myReaction: mixColor(colors.accent, colors.surfaceRaised, 0.16),
    myReactionLine: mixColor(colors.accent, colors.border, 0.45),
    pickedEmoji: mixColor(colors.accent, colors.surfaceRaised, 0.22),
    unreadRow: mixColor(colors.accent, colors.canvas, 0.06),
  };
}

