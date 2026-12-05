import type { AppLanguage } from "../app/types";

// The open post and its replies.
export const POST_VIEW_COPY: Record<
  AppLanguage,
  {
    more: string;
    noReplies: string;
    replyAs: (name: string) => string;
    showOnMap: string;
    postAuthor: string;
  }
> = {
  pl: {
    more: "Więcej",
    noReplies: "Brak odpowiedzi.",
    replyAs: (name) => `Odpowiadasz jako ${name}.`,
    showOnMap: "Pokaż na mapie",
    postAuthor: "autor wpisu",
  },
  en: {
    more: "More",
    noReplies: "No replies yet.",
    replyAs: (name) => `You reply as ${name}.`,
    showOnMap: "Show on map",
    postAuthor: "post author",
  },
};
