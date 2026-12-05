import type { ContentMention } from "@shared/app/types";
import { linkLabel, splitCaptionLinks } from "@shared/features/spots/captionLinks";
import { splitCaptionTopics } from "@shared/features/spots/topics";

function TopicText({ text, onOpenTopic }: { text: string; onOpenTopic: (topic: string) => void }) {
  return (
    <>
      {splitCaptionTopics(text).map((segment, index) =>
        segment.topic ? (
          <button
            key={index}
            type="button"
            className="mention-link"
            onClick={(event) => {
              event.stopPropagation();
              onOpenTopic(segment.topic as string);
            }}
          >
            {segment.text}
          </button>
        ) : (
          segment.text
        ),
      )}
    </>
  );
}

// The click stops here so a link inside a post row opens the page, not the post.
// A web address shows as one line, its domain and the start of the path; the
// hover title and the link keep the full address.
export function LinkedText({
  text,
  mentions,
  onOpenProfile,
  onOpenTopic,
}: {
  text: string;
  mentions?: ContentMention[];
  onOpenProfile?: (userId: string) => void;
  onOpenTopic?: (topic: string) => void;
}) {
  return (
    <>
      {splitCaptionLinks(text, onOpenProfile ? mentions : undefined).map((segment, index) =>
        segment.url ? (
          <a
            key={index}
            className="post-link"
            href={segment.url}
            title={segment.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={(event) => event.stopPropagation()}
          >
            {linkLabel(segment.text)}
          </a>
        ) : segment.mentionUserId && onOpenProfile ? (
          <button
            key={index}
            type="button"
            className="mention-link"
            onClick={(event) => {
              event.stopPropagation();
              onOpenProfile(segment.mentionUserId as string);
            }}
          >
            {segment.text}
          </button>
        ) : onOpenTopic ? (
          <TopicText key={index} text={segment.text} onOpenTopic={onOpenTopic} />
        ) : (
          segment.text
        ),
      )}
    </>
  );
}
