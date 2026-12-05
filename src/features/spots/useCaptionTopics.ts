import { useEffect, type Dispatch, type SetStateAction } from "react";

import { captionTopics, captionWithTopics } from "./topics";
import type { SpotDraft } from "./useSpotDraft";

type DraftInput = Partial<SpotDraft> & { coordinate: [number, number] };

/** An edited post's topics join its text as #tags, so the composer has one field. */
export const withTopicsInCaption = <Draft extends DraftInput>(draft: Draft): Draft => ({
  ...draft,
  caption: captionWithTopics(draft.caption ?? "", draft.topics),
  topics: "",
});

// The composer has no topics field: topics are the #tags of the caption.
// Topics set some other way (a topic feed the post starts from) move into it.
export function useCaptionTopics({
  caption,
  setCaption,
  setTopics,
  topics,
}: {
  caption: string;
  setCaption: Dispatch<SetStateAction<string>>;
  setTopics: Dispatch<SetStateAction<string>>;
  topics: string;
}): string {
  useEffect(() => {
    if (!topics) return;
    setCaption((current) => captionWithTopics(current, topics));
    setTopics("");
  }, [topics]);
  return captionTopics(caption).join(",");
}
