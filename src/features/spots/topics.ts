export const MAX_SPOT_TOPICS = 5;
export const TOPIC_MAX_CHARS = 200;

export type SpotTopicsError = "too_many" | "too_long" | null;

export const parseSpotTopics = (value: string | null | undefined) => {
  if (!value) return [];
  return Array.from(
    new Set(
      value
        .split(",")
        .map((item) => item.trim().toLowerCase().replace(/^#+/, ""))
        .filter(Boolean),
    ),
  );
};

export const prepareSpotTopics = (value: string | null | undefined) => {
  const items = parseSpotTopics(value);
  const normalized = items.join(",");
  const error: SpotTopicsError =
    items.length > MAX_SPOT_TOPICS
      ? "too_many"
      : normalized.length > TOPIC_MAX_CHARS
        ? "too_long"
        : null;
  return { error, items, normalized };
};

// A #tag in a caption: letters, digits and "_", with single inner hyphens as in
// "#uczelnia-pwr". The character before "#" must not continue a word, a link
// path (".../#top") or a mention, so "abc#d" and URL fragments stay text.
const TAG_PATTERN = /(^|[^\p{L}\p{M}\p{N}_/&@#])#+([\p{L}\p{M}\p{N}_]+(?:-[\p{L}\p{M}\p{N}_]+)*)/gu;

export type CaptionTopicSegment = { text: string; topic?: string };

export function splitCaptionTopics(text: string): CaptionTopicSegment[] {
  const segments: CaptionTopicSegment[] = [];
  let cursor = 0;
  for (const match of text.matchAll(TAG_PATTERN)) {
    const start = match.index + match[1].length;
    if (start > cursor) segments.push({ text: text.slice(cursor, start) });
    const end = match.index + match[0].length;
    segments.push({ text: text.slice(start, end), topic: match[2].toLowerCase() });
    cursor = end;
  }
  if (cursor < text.length || !segments.length) segments.push({ text: text.slice(cursor) });
  return segments;
}

/** Topics written as #tags in a caption, normalised like the topics field. */
export const captionTopics = (caption: string) =>
  Array.from(
    new Set(
      splitCaptionTopics(caption)
        .map((segment) => segment.topic)
        .filter((topic): topic is string => !!topic),
    ),
  );

const asTag = (topic: string) =>
  topic
    .replace(/[^\p{L}\p{M}\p{N}_]+/gu, (run) => (run === "-" ? "-" : "_"))
    .replace(/^[_-]+|[_-]+$/g, "");

/**
 * Moves topics that are not written in the caption to its end as #tags, so a
 * post whose topics came from a separate field keeps them when edited.
 */
export function captionWithTopics(caption: string, topics: string | null | undefined) {
  const written = new Set(captionTopics(caption));
  const missing: string[] = [];
  for (const topic of parseSpotTopics(topics)) {
    const tag = asTag(topic);
    if (!tag || written.has(tag)) continue;
    written.add(tag);
    missing.push(`#${tag}`);
  }
  if (!missing.length) return caption;
  const body = caption.trimEnd();
  return body ? `${body} ${missing.join(" ")}` : `${missing.join(" ")} `;
}
