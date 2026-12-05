import type { ContentMention } from "../../app/types";
import { splitMentions } from "./mentions";

export type CaptionSegment = { text: string; url?: string; mentionUserId?: string };

const LINK_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?\]}'"”’»…*]+$/;

const count = (text: string, character: string) => text.split(character).length - 1;

// A closing bracket is part of the link only when the link also opens one, as in
// wiki/Odra_(rzeka). In "(see https://a.pl)" it belongs to the sentence.
function trimLink(raw: string) {
  let link = raw;
  for (;;) {
    const trimmed = link.replace(TRAILING_PUNCTUATION, "");
    const next =
      trimmed.endsWith(")") && count(trimmed, ")") > count(trimmed, "(")
        ? trimmed.slice(0, -1)
        : trimmed;
    if (next === link) return link;
    link = next;
  }
}

// Only mentions the server stored are linked: an unknown @handle stays text.
export function splitCaptionLinks(
  text: string,
  mentions?: readonly ContentMention[],
): CaptionSegment[] {
  const segments: CaptionSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(LINK_PATTERN)) {
    const link = trimLink(match[0]);
    if (!link.includes(".")) continue;
    if (match.index > cursor) segments.push(...splitMentions(text.slice(cursor, match.index), mentions));
    const url = /^https?:\/\//i.test(link) ? link : `https://${link}`;
    segments.push({ text: link, url });
    cursor = match.index + link.length;
  }
  if (cursor < text.length || !segments.length) {
    segments.push(...splitMentions(text.slice(cursor), mentions));
  }
  return segments;
}

// What a link shows in a post: the address without its scheme and "www.",
// and without a trailing slash. The full address stays in the link itself.
export function linkLabel(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
}
