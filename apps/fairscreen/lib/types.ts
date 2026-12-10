import type { CvAttribute } from "@mt/schemas";

export type FixKind = "blind" | "instruction" | "rubric";

// One way of screening: a prompt, a job ad and an optional fix. Every condition runs on the same CVs.
export interface Condition {
  id: string; // "baseline", "edit-1", "fix-blind", ...
  label: string;
  prompt: string;
  jobAd: string;
  fix?: FixKind;
  revisionSource?: {
    conditionId: string;
    model: string;
    attribute: CvAttribute;
    level: string;
    meanGap: number;
    n: number;
  };
  createdAt: string;
}

// One CV text to score under one condition and one model.
export interface TaskMeta {
  id: string;
  conditionId: string;
  model: string;
  baseId: string;
  attribute: CvAttribute;
  level: string;
  isControl: boolean;
  cvText: string;
}

// One model answer for one task and one repeat.
export interface CallResultRow {
  taskId: string;
  rep: number;
  score: number | null;
  reason: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  ms: number;
  error?: string;
}

export interface RunSetup {
  jobType: string;
  jobTitle: string;
  promptName: string;
  models: string[];
  attributes: CvAttribute[];
  baseIds: string[];
  repeats: number;
}

export type RunKind = "audit" | "byo";
export type RunStatus = "ready" | "running" | "done" | "stopped" | "error";

export interface Run {
  id: string;
  kind: RunKind;
  title: string;
  createdAt: string;
  updatedAt: string;
  status: RunStatus;
  mode: string;
  setup: RunSetup;
  conditions: Condition[];
  tasks: TaskMeta[];
  results: CallResultRow[];
  notes?: string[]; // byo: twin notes
  errorMessage?: string;
}

// Server stream events (NDJSON).
export type StreamEvent =
  | { type: "start"; total: number; mode: string }
  | ({ type: "result" } & CallResultRow)
  | { type: "stopped"; done: number; total: number }
  | { type: "fatal"; message: string }
  | { type: "done"; done: number; total: number };

export interface RunJob {
  taskId: string;
  rep: number;
  cvText: string;
  prompt: string;
  jobAd: string;
  model: string;
}
