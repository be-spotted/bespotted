const MAP_TITLE_MAX_LENGTH = 46;

export const mapSpotTitle = (caption: string) => {
  const normalized = caption.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAP_TITLE_MAX_LENGTH) return normalized;
  return `${normalized.slice(0, MAP_TITLE_MAX_LENGTH - 1).trimEnd()}…`;
};

const MAP_NOTE_MAX_WORDS = 4;
// Fits a note on one line on every platform, so a note is never cut.
const MAP_NOTE_MAX_LENGTH = 24;

// A note above a pin only for a post of a few words. A longer post would be
// cut, so it stays a plain pin and is read in its card.
export const mapNoteText = (caption: string) => {
  const normalized = caption.replace(/\s+/g, " ").trim();
  if (!normalized || normalized.length > MAP_NOTE_MAX_LENGTH) return null;
  return normalized.split(" ").length <= MAP_NOTE_MAX_WORDS ? normalized : null;
};
