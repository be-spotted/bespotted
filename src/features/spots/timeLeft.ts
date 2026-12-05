const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

const SOON_MS = 3 * DAY_MS;

type Left = { hours: number; days: number } | null;

// Only a post that ends soon gets a label: weeks left says nothing.
function leftOf(expiresAt: string, now: number): Left {
  const left = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(left) || left <= 0 || left >= SOON_MS) return null;
  return { hours: Math.floor(left / HOUR_MS), days: Math.floor(left / DAY_MS) };
}

// The phone card: a short form, since the card never shows an event's date
// beside it and its row has little room next to the reply count.
export function timeLeftLabel(expiresAt: string, language: "pl" | "en", now = Date.now()) {
  const left = leftOf(expiresAt, now);
  if (!left) return null;
  if (left.hours < 1) return language === "pl" ? "Mniej niż godzina" : "Under an hour left";
  if (left.days < 1) return language === "pl" ? `Jeszcze ${left.hours} godz.` : `${left.hours} h left`;
  if (language === "pl") return left.days === 1 ? "Jeszcze 1 dzień" : `Jeszcze ${left.days} dni`;
  return left.days === 1 ? "1 day left" : `${left.days} days left`;
}

// A feed row: it can sit beside an event's date, so it names the post.
export function postGoneLabel(expiresAt: string, language: "pl" | "en", now = Date.now()) {
  const left = leftOf(expiresAt, now);
  if (!left) return null;
  if (left.hours < 1) return language === "pl" ? "Wpis zniknie w ciągu godziny" : "Post expires within an hour";
  if (left.days < 1) return language === "pl" ? `Wpis zniknie za ${left.hours} godz.` : `Post expires in ${left.hours} h`;
  if (language === "pl") return `Wpis zniknie za ${left.days} ${left.days === 1 ? "dzień" : "dni"}`;
  return `Post expires in ${left.days} ${left.days === 1 ? "day" : "days"}`;
}
