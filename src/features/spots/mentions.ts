import type { ContentMention } from "../../app/types";

export type MentionToken = { start: number; end: number; handle: string };
export type MentionQuery = { start: number; query: string };

const MAX_HANDLE = 20;
const MIN_HANDLE = 3;

const isHandleChar = (char: string) => /^[A-Za-z0-9_]$/.test(char);
// Mirrors the backend: a letter, digit, "_" or "@" next to the handle means it
// is part of a longer word or an email address, not a mention.
const joinsHandle = (char: string | undefined) =>
  !!char && (isHandleChar(char) || char === "@" || char.toLowerCase() !== char.toUpperCase());

function handleEnd(text: string, start: number) {
  let end = start;
  while (end < text.length && isHandleChar(text[end])) end += 1;
  return end;
}

export function findMentionTokens(text: string): MentionToken[] {
  const tokens: MentionToken[] = [];
  let index = 0;
  while (index < text.length) {
    if (text[index] !== "@" || joinsHandle(text[index - 1])) {
      index += 1;
      continue;
    }
    const start = index + 1;
    const end = handleEnd(text, start);
    const length = end - start;
    if (
      !joinsHandle(text[end]) &&
      length >= MIN_HANDLE &&
      length <= MAX_HANDLE &&
      /[A-Za-z]/.test(text[start])
    ) {
      tokens.push({ start: index, end, handle: text.slice(start, end).toLowerCase() });
    }
    index = Math.max(end, start);
  }
  return tokens;
}

export type MentionSegment = { text: string; mentionUserId?: string };

export function splitMentions(
  text: string,
  mentions: readonly ContentMention[] | undefined,
): MentionSegment[] {
  if (!mentions?.length) return [{ text }];
  const byHandle = new Map(mentions.map((mention) => [mention.handle.toLowerCase(), mention.userId]));
  const segments: MentionSegment[] = [];
  let cursor = 0;
  for (const token of findMentionTokens(text)) {
    const userId = byHandle.get(token.handle);
    if (!userId) continue;
    if (token.start > cursor) segments.push({ text: text.slice(cursor, token.start) });
    segments.push({ text: text.slice(token.start, token.end), mentionUserId: userId });
    cursor = token.end;
  }
  if (cursor < text.length || !segments.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

// The "@query" the caret is in, while it can still grow into a handle.
export function mentionQueryAt(text: string, caret: number): MentionQuery | null {
  let start = caret;
  while (start > 0 && isHandleChar(text[start - 1])) start -= 1;
  const at = start - 1;
  if (at < 0 || text[at] !== "@" || joinsHandle(text[at - 1])) return null;
  const query = text.slice(start, caret);
  if (!query || query.length > MAX_HANDLE || !/[A-Za-z]/.test(query[0])) return null;
  if (isHandleChar(text[caret] ?? "")) return null;
  return { start: at, query };
}

export function insertMention(text: string, query: MentionQuery, caret: number, handle: string) {
  const after = text.slice(caret);
  const spacer = /^[^\S\r\n]/.test(after) ? "" : " ";
  const inserted = `@${handle}${spacer}`;
  // The caret goes past the space either way, or the list would open again on the same handle.
  return {
    text: `${text.slice(0, query.start)}${inserted}${after}`,
    caret: query.start + inserted.length + (spacer ? 0 : 1),
  };
}
