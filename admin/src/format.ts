const NUMBER = new Intl.NumberFormat("pl-PL");
const DECIMAL = new Intl.NumberFormat("pl-PL", { maximumFractionDigits: 1 });
const PERCENT = new Intl.NumberFormat("pl-PL", { style: "percent", maximumFractionDigits: 0 });
const DAY_MONTH = new Intl.DateTimeFormat("pl-PL", { day: "numeric", month: "short", timeZone: "UTC" });
const WEEKDAY = new Intl.DateTimeFormat("pl-PL", { weekday: "short", timeZone: "UTC" });
const LONG_DAY = new Intl.DateTimeFormat("pl-PL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const MONTH = new Intl.DateTimeFormat("pl-PL", { month: "long", year: "numeric", timeZone: "UTC" });
const TIME = new Intl.DateTimeFormat("pl-PL", { hour: "2-digit", minute: "2-digit" });

export const formatNumber = (value: number) => NUMBER.format(value);
export const formatDecimal = (value: number) => DECIMAL.format(value);
export const formatPercent = (ratio: number) => PERCENT.format(ratio);

export const formatSigned = (value: number, format: (value: number) => string = formatNumber) =>
  value > 0 ? `+${format(value)}` : value < 0 ? `−${format(-value)}` : format(0);

// The API sends Warsaw calendar days as "YYYY-MM-DD"; reading them as UTC
// midnight keeps the date the same in every browser time zone.
// An analytics source may send a full timestamp for a day: only the date part
// counts. A value that is no date is shown as it came, never thrown on.
const dayDate = (day: string) => new Date(`${day.slice(0, 10)}T00:00:00Z`);
const valid = (date: Date) => !Number.isNaN(date.getTime());
const dayText = (format: Intl.DateTimeFormat, day: string) => {
  const date = dayDate(day);
  return valid(date) ? format.format(date) : day;
};

export const formatDay = (day: string) => dayText(DAY_MONTH, day);
export const formatWeekday = (day: string) => dayText(WEEKDAY, day);
export const formatLongDay = (day: string) => dayText(LONG_DAY, day);
// "YYYY-MM" as "grudzień 2026".
export const formatMonth = (month: string) => dayText(MONTH, `${month}-01`);
export const formatTime = (at: number) => {
  const date = new Date(at);
  return valid(date) ? TIME.format(date) : "";
};

export const isWeekend = (day: string) => {
  const weekday = dayDate(day).getUTCDay();
  return weekday === 0 || weekday === 6;
};
