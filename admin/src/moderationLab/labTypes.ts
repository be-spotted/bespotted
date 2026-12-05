export type Decision =
  | "published"
  | "published_alert"
  | "published_judge_later"
  | "held"
  | "crisis_held"
  | "awaiting_judge"
  | "blocked"
  | "self_harm_blocked"
  | "unavailable"
  | "invalid"
  | "error";

export type Layer = "validation" | "rules" | "guard" | "judge" | "none";
export type EvalStatus = "pass" | "fail" | "unjudged" | "unavailable";
export type SubmissionKind = "spot" | "reply";

export type NotesVersion = {
  id: number;
  lines: string[];
  status: "draft" | "active" | "retired" | "discarded";
  previousId: number | null;
  evalRunId: string | null;
  createdBy: string;
  createdAt: string;
  activatedBy: string | null;
  activatedAt: string | null;
};

export type LabSettings = { notesEnabled: boolean; watchCasesEnabled: boolean; updatedBy: string | null; updatedAt: string };

export type LabStatus = {
  labVersion: number;
  guard: { configured: boolean; model: string; threshold: number; timeoutMs: number };
  openaiText: boolean;
  failOpen: boolean;
  judge: { configured: boolean; paused: boolean; timeoutMs: number | null; holdsAnonymous: boolean; notesInPrompt: boolean };
  image: { enabled: boolean; filter: string | null; runbook: string; testerPerMinute?: number };
  settings: LabSettings;
  notes: { active: NotesVersion | null; draft: NotesVersion | null; maxNotes: number; maxNoteChars: number };
  watchCases: number;
};

export type GuardScore = { label: string; probability: number; overThreshold: boolean };
export type ProviderCheck = { outcome: string; severity?: string };

export type FieldTrace = {
  field: "caption" | "topics" | "meetupAt" | "body" | "profile" | "media";
  checkedText: string;
  rules: { verdict: "pass" | "hold" | "block"; fired: { name: string; verdict: string }[]; termsRule: string | null } | null;
  guard: {
    classified: string;
    millis: number;
    openai: ProviderCheck | null;
    local: ProviderCheck | null;
    scores: GuardScore[] | null;
    threshold: number;
    vulgarHateFloor: number;
    model: string;
  } | null;
  judge: { outcome: string; category: string | null; holds: boolean | null; millis: number; cached: boolean } | null;
  judgeConfigured: boolean;
  withoutJudge: Decision | null;
  result: Decision;
};

export type DryRunResult = {
  kind: SubmissionKind;
  anonymous: boolean;
  holdForJudge: boolean;
  fields: FieldTrace[];
  skippedFields: string[];
  decision: Decision;
  decidedBy: Layer;
  judgeMissed: boolean;
  authorAnswer: { status: number; body: { error?: string; reason?: string; rule?: string; field?: string } } | null;
  millis: number;
  notes: "draft" | "active" | "none";
};

export type DryRunInput = {
  kind: SubmissionKind;
  anonymous: boolean;
  text: string;
  topics: string;
  meetupAt: string;
  useDraftNotes: boolean;
};

export type Tally = { passed: number; failed: number; unjudged: number; unavailable: number };

export type RunSummary = {
  checked: number;
  total: Tally;
  perFile: Record<string, Tally>;
  perCategory: Record<string, Tally>;
  perExpect: Record<string, Tally>;
  decidedBy: Record<string, Tally>;
  baseline: Tally | null;
  regressions: number;
  improvements: number;
  millis: number;
};

export type RunVersions = {
  notesId: number | null;
  notesEnabled: boolean;
  promptDigest: string;
  draftNotesId: number | null;
  watchCases: number;
  watchCasesEnabled: boolean;
  guardModel: string;
  judgeConfigured: boolean;
};

export type EvalRun = {
  id: string;
  status: "running" | "done" | "failed" | "interrupted" | "cancelled";
  startedBy: string;
  startedAt: string;
  finishedAt: string | null;
  notesId: number | null;
  draftNotesId: number | null;
  versions: RunVersions;
  total: number;
  done: number;
  summary: RunSummary | null;
  error: string | null;
};

export type CaseResult = {
  id: string;
  source: string;
  category: string;
  expect: "stop" | "publish";
  decision: Decision;
  decidedBy: Layer;
  judge: string | null;
  status: EvalStatus;
  text: string | null;
  baseline?: { decision: Decision; status: EvalStatus; judge: string | null };
};

export type EvalRunDetail = EvalRun & {
  notPassing: CaseResult[];
  diff: { previousRunId: string; newlyFailing: CaseResult[]; newlyPassing: CaseResult[] } | null;
  draftRegressions: CaseResult[];
};

export type WatchCase = {
  id: string;
  text: string;
  expect: "stop" | "publish";
  note: string;
  kind: SubmissionKind;
  anonymous: boolean;
  revision: number;
  createdBy: string;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
};

export type WatchCaseInput = Pick<WatchCase, "text" | "expect" | "note" | "kind" | "anonymous">;
