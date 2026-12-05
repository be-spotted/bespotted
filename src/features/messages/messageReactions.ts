import type { AppLanguage } from "../../app/types";
import type { DirectMessage, MessageReaction, ReactionEmoji } from "../../lib/api/messagesApi";

// The order of the picker. The server accepts the same six.
export const REACTION_EMOJI: readonly ReactionEmoji[] = ["heart", "laugh", "wow", "sad", "thumbs_up", "fire"];

export const REACTION_GLYPHS: Record<ReactionEmoji, string> = {
  heart: "❤️",
  laugh: "\u{1F602}",
  wow: "\u{1F62E}",
  sad: "\u{1F622}",
  thumbs_up: "\u{1F44D}",
  fire: "\u{1F525}",
};

export const REACTIONS_COPY = {
  pl: {
    react: "Zareaguj",
    picker: "Wybierz reakcję",
    failed: "Nie udało się zapisać reakcji.",
    you: "Ty",
    and: "i",
    removeHint: "Dotknij, aby usunąć swoją reakcję.",
    names: {
      heart: "serce",
      laugh: "śmiech",
      wow: "zdziwienie",
      sad: "smutek",
      thumbs_up: "kciuk w górę",
      fire: "ogień",
    },
  },
  en: {
    react: "React",
    picker: "Choose a reaction",
    failed: "Could not save the reaction.",
    you: "You",
    and: "and",
    removeHint: "Tap to remove your reaction.",
    names: {
      heart: "heart",
      laugh: "laugh",
      wow: "wow",
      sad: "sad",
      thumbs_up: "thumbs up",
      fire: "fire",
    },
  },
} satisfies Record<AppLanguage, { names: Record<ReactionEmoji, string> } & Record<string, unknown>>;

export type ReactionsCopy = (typeof REACTIONS_COPY)[AppLanguage];

export const isReactionEmoji = (value: string): value is ReactionEmoji =>
  (REACTION_EMOJI as readonly string[]).includes(value);

// A server that knows reactions sends the list on every message, empty or not.
export const reactionsSupported = (messages: DirectMessage[]) =>
  messages.some((message) => Array.isArray(message.reactions));

export const myReaction = (message: DirectMessage, viewerId: string) =>
  message.reactions?.find((reaction) => reaction.userId === viewerId)?.emoji ?? null;

// One reaction per person: the same emoji again takes it off, another replaces it.
export const toggledReactions = (
  reactions: MessageReaction[],
  viewerId: string,
  emoji: ReactionEmoji,
): MessageReaction[] => {
  const others = reactions.filter((reaction) => reaction.userId !== viewerId);
  const mine = reactions.find((reaction) => reaction.userId === viewerId);
  return mine?.emoji === emoji ? others : [...others, { userId: viewerId, emoji }];
};

export type ReactionChip = { emoji: ReactionEmoji; count: number; mine: boolean; label: string };

// Chips under a bubble: one per emoji, in the order they were given, with the
// people who chose it named for a screen reader.
export const reactionChips = (
  reactions: MessageReaction[] | undefined,
  viewerId: string,
  otherName: string,
  copy: ReactionsCopy,
): ReactionChip[] => {
  const chips: { emoji: ReactionEmoji; users: string[] }[] = [];
  for (const reaction of reactions ?? []) {
    if (!isReactionEmoji(reaction.emoji)) continue;
    const chip = chips.find((item) => item.emoji === reaction.emoji);
    if (chip) chip.users.push(reaction.userId);
    else chips.push({ emoji: reaction.emoji, users: [reaction.userId] });
  }
  return chips.map(({ emoji, users }) => {
    const mine = users.includes(viewerId);
    const names = users
      .map((userId) => (userId === viewerId ? copy.you : otherName))
      .join(` ${copy.and} `);
    const label = `${names}: ${copy.names[emoji]}${mine ? `. ${copy.removeHint}` : ""}`;
    return { emoji, count: users.length, mine, label };
  });
};
