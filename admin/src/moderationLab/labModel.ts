import type { Decision, EvalRun, EvalRunDetail, Tally } from "./labTypes";

const STOPS: readonly Decision[] = ["held", "crisis_held", "awaiting_judge", "blocked", "self_harm_blocked", "invalid"];

export const decisionStops = (decision: Decision) => STOPS.includes(decision);

export type Tone = "accent" | "danger" | "neutral";

export const decisionTone = (decision: Decision): Tone =>
  decisionStops(decision) ? "danger" : decision === "published" || decision === "published_judge_later" ? "accent" : "neutral";

export const scored = (tally: Tally) => tally.passed + tally.failed;

/** "937 / 960 (97,6%)", counting only cases every layer decided. */
export function scoreText(tally: Tally): string {
  const total = scored(tally);
  if (total === 0) return "0 / 0";
  const percent = new Intl.NumberFormat("pl-PL", { style: "percent", maximumFractionDigits: 1 }).format(tally.passed / total);
  return `${tally.passed} / ${total} (${percent})`;
}

const plural = (count: number, one: string, few: string, many: string) => {
  if (count === 1) return one;
  const tens = count % 100;
  const units = count % 10;
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? few : many;
};

/** "2 nowe porażki, 1 nowy sukces", or null when nothing moved. */
export function diffText(detail: Pick<EvalRunDetail, "diff">): string | null {
  if (!detail.diff) return null;
  const failing = detail.diff.newlyFailing.length;
  const passing = detail.diff.newlyPassing.length;
  if (failing === 0 && passing === 0) return "bez zmian względem poprzedniej";
  const parts: string[] = [];
  if (failing > 0) parts.push(`${failing} ${plural(failing, "nowa porażka", "nowe porażki", "nowych porażek")}`);
  if (passing > 0) parts.push(`${passing} ${plural(passing, "nowy sukces", "nowe sukcesy", "nowych sukcesów")}`);
  return parts.join(", ");
}

export const runIsLive = (run: Pick<EvalRun, "status">) => run.status === "running";

export function progressRatio(run: Pick<EvalRun, "done" | "total">): number {
  return run.total > 0 ? Math.min(1, run.done / run.total) : 0;
}

export function durationText(millis: number): string {
  const seconds = Math.round(millis / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} min ${seconds % 60} s`;
}

/** The draft run the activate button may use: the newest finished run of this draft. */
export function draftRunFor(runs: readonly EvalRun[], draftId: number | null): EvalRun | null {
  if (draftId === null) return null;
  return runs.find((run) => run.status === "done" && run.draftNotesId === draftId) ?? null;
}

/** Lines as typed, trimmed and without empty ones, in order. */
export const noteLines = (lines: readonly string[]) => lines.map((line) => line.trim()).filter((line) => line !== "");
