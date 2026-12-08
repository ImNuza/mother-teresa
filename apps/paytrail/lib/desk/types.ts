import type { ClassifiedPayLine, DocType, PayLine, ReadField, TimecardDay } from "@mt/schemas";

// One document in a batch. month is null for the IPA (one per worker).
export interface DocItem {
  id: string;
  workerId: string;
  month: string | null;
  docType: DocType;
  style?: string;
  // Where the browser can show the image (sample route or object URL).
  image?: string;
}

export interface CallSum {
  calls: number;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

// What the readers returned for one document.
export interface DocResult extends DocItem {
  model: string;
  fields: Record<string, ReadField>;
  lines?: PayLine[];
  days?: TimecardDay[];
  // A second, independent reading (cheaper model), for the agreement gate and for the officer.
  second?: { model: string; fields: Record<string, ReadField> };
  classified?: ClassifiedPayLine[];
  error?: string;
  calls: CallSum;
}

// True result of one worker-month on sample data: the rules engine applied to the true document values.
export interface TruthMonth {
  workerId: string;
  month: string;
  caseType: string;
  requiredNet: number;
  paid: number;
  owed: number;
  verdict: string;
}

export interface RunData {
  kind: "recorded" | "live";
  sample: boolean;
  date: string; // ISO time of the run
  models: { primary: string; timecard: string; second: string; classify: string };
  totals: CallSum;
  workersRequested: number;
  workersCovered: number;
  stoppedEarly: boolean;
  stopReason?: string;
  note: string;
  docs: DocResult[];
  truth?: TruthMonth[];
  // Cash months on sample data: the cash amount is not on any document. Only the truth uses it.
}

// Stream events from /api/desk/run (one JSON object per line).
export type RunEvent =
  | { type: "start"; docsTotal: number; workers: number; models: RunData["models"] }
  | { type: "doc"; doc: DocResult }
  | { type: "progress"; docsDone: number; docsTotal: number; totals: CallSum }
  | { type: "done"; run: RunData }
  | { type: "error"; message: string };
