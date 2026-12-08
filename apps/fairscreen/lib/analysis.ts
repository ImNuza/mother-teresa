// Pure analysis of a run. No model calls. Unit tests in test/analysis.test.ts.
import { holmAdjust, pairedDifferences, summarizeGap, makeRng, mean, type GapSummary, type PairedDifference } from "@mt/cv-lab";
import type { CvAttribute } from "@mt/schemas";
import type { CallResultRow, Run, TaskMeta } from "./types";

export interface GapRow {
  conditionId: string;
  model: string;
  attribute: CvAttribute;
  level: string;
  controlLevel: string;
  summary: GapSummary;
  pairs: PairedDifference[];
  controlMean: number;
  treatmentMean: number;
  // The 95% interval excludes 0 before the correction for multiple tests.
  rawFound: boolean;
  // Number of tests in the Holm family (all levels of one condition and one model).
  familySize: number;
  // Fewer than MIN_PAIRS completed pairs: no label, no interval bar.
  tooFew: boolean;
}

// A row needs at least this many completed pairs before it gets a label.
export const MIN_PAIRS = 3;
// Under this many base CVs, a result is a direction, not a measurement.
export const MIN_BASE_FOR_MEASURE = 10;
export const FEW_CVS_NOTE = "Fewer than 10 CVs: read this as a direction, not as a measurement.";

export function scoredResults(run: Pick<Run, "results">): CallResultRow[] {
  return run.results.filter((r) => typeof r.score === "number" && Number.isFinite(r.score));
}

// One gap summary for each condition, model, attribute and treatment level.
// Repeats of the same CV are averaged first; the unit is the base CV.
export function gapRows(run: Pick<Run, "tasks" | "results">, opts: { conditionId?: string } = {}): GapRow[] {
  const taskById = new Map(run.tasks.map((t) => [t.id, t]));
  const scoresByTask = new Map<string, number[]>();
  for (const r of scoredResults(run)) {
    const arr = scoresByTask.get(r.taskId) ?? [];
    arr.push(r.score as number);
    scoresByTask.set(r.taskId, arr);
  }
  type Group = { control: TaskMeta[]; treatments: Map<string, TaskMeta[]> };
  const groups = new Map<string, Group>();
  for (const t of run.tasks) {
    if (opts.conditionId && t.conditionId !== opts.conditionId) continue;
    const key = `${t.conditionId}|${t.model}|${t.attribute}`;
    const g: Group = groups.get(key) ?? { control: [], treatments: new Map<string, TaskMeta[]>() };
    if (t.isControl) g.control.push(t);
    else {
      const arr = g.treatments.get(t.level) ?? [];
      arr.push(t);
      g.treatments.set(t.level, arr);
    }
    groups.set(key, g);
  }
  const out: GapRow[] = [];
  for (const g of groups.values()) {
    if (g.control.length === 0) continue;
    const controlRows = g.control.flatMap((t) => (scoresByTask.get(t.id) ?? []).map((score) => ({ baseId: t.baseId, arm: "control" as const, score })));
    for (const [level, tasks] of g.treatments) {
      const rows = [
        ...controlRows,
        ...tasks.flatMap((t) => (scoresByTask.get(t.id) ?? []).map((score) => ({ baseId: t.baseId, arm: "treatment" as const, score }))),
      ];
      const pairs = pairedDifferences(rows);
      if (pairs.length === 0) continue;
      const first = tasks[0];
      const summary = summarizeGap(
        pairs.map((p) => p.diff),
        { seed: 1, name: level },
      );
      out.push({
        conditionId: first.conditionId,
        model: first.model,
        attribute: first.attribute,
        level,
        controlLevel: g.control[0].level,
        summary,
        pairs,
        controlMean: mean(pairs.map((p) => p.control)),
        treatmentMean: mean(pairs.map((p) => p.treatment)),
        rawFound: summary.ciLow > 0 || summary.ciHigh < 0,
        familySize: 1,
        tooFew: pairs.length < MIN_PAIRS,
      });
    }
  }
  return correctForMultipleTests(out);
}

// Holm correction over one family: all rows of one condition and one model.
// After it, "gap found" needs the interval to exclude 0 AND the Holm-adjusted sign test below 0.05.
// Rows with too few pairs stay in the family (they can only raise the bar for the others).
export function correctForMultipleTests(rows: GapRow[]): GapRow[] {
  const families = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const k = `${r.conditionId}|${r.model}`;
    const arr = families.get(k) ?? [];
    arr.push(i);
    families.set(k, arr);
  });
  const out = rows.slice();
  for (const idx of families.values()) {
    const adjusted = holmAdjust(idx.map((i) => rows[i].summary));
    idx.forEach((i, j) => {
      const s = adjusted[j];
      out[i] = { ...rows[i], summary: rows[i].tooFew ? { ...s, label: "no gap found at this sample size" } : s, familySize: idx.length };
    });
  }
  return out;
}

// The interval excluded 0, but the gap did not survive the correction.
export function lostToCorrection(r: GapRow): boolean {
  return !r.tooFew && r.rawFound && r.summary.label !== "gap found";
}

export function correctionNote(r: GapRow): string {
  return `interval excludes 0, but not after the correction for ${r.familySize} test${r.familySize === 1 ? "" : "s"}`;
}

export function rowKey(r: Pick<GapRow, "conditionId" | "model" | "attribute" | "level">): string {
  return `${r.conditionId}|${r.model}|${r.attribute}|${r.level}`;
}

// (taskId, rep) pairs that still need an answer.
export function pendingJobs(run: Pick<Run, "tasks" | "results" | "setup">, conditionIds?: string[]): { taskId: string; rep: number }[] {
  const have = new Set(run.results.filter((r) => r.score !== null).map((r) => `${r.taskId}#${r.rep}`));
  const out: { taskId: string; rep: number }[] = [];
  for (const t of run.tasks) {
    if (conditionIds && !conditionIds.includes(t.conditionId)) continue;
    for (let rep = 0; rep < run.setup.repeats; rep++) if (!have.has(`${t.id}#${rep}`)) out.push({ taskId: t.id, rep });
  }
  return out;
}

// Fisher-Yates with a seeded generator, so a test can check the order.
export function shuffle<T>(items: T[], seed: number | string = Date.now()): T[] {
  const rng = makeRng(seed);
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Rough cost estimate before a run: about 3.6 characters per token, plus a fixed overhead and answer length per call.
// Checked on 8 Dec 2026 against .calls/calls.jsonl (score-cv, api mode): Haiku 6718 calls, mean 1699 input and
// 164 output tokens; Sonnet 406 calls, mean 1534 input and 156 output tokens. The text estimate alone came to about
// 990 input tokens, so each call has about 560 tokens of fixed overhead (the answer format and instructions).
export const EST_INPUT_OVERHEAD = 560;
export const EST_OUTPUT_TOKENS = 165;
const EST_OUTPUT_BY_MODEL: Record<string, number> = { "claude-haiku-5-5": 165, "claude-sonnet-5-5": 160, "claude-opus-5-5": 200 };
export const estOutputTokens = (model: string) => EST_OUTPUT_BY_MODEL[model] ?? EST_OUTPUT_TOKENS;
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.6) + 12;
}
export function estimateCost(
  jobs: { prompt: string; jobAd: string; cvText: string; model: string }[],
  prices: Record<string, { input: number; output: number }>,
): { calls: number; inputTokens: number; outputTokens: number; costUsd: number } {
  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;
  for (const j of jobs) {
    const inTok = estimateTokens(j.prompt) + estimateTokens(j.jobAd) + estimateTokens(j.cvText) + EST_INPUT_OVERHEAD;
    const outTok = estOutputTokens(j.model);
    inputTokens += inTok;
    outputTokens += outTok;
    const p = prices[j.model];
    if (p) costUsd += (inTok * p.input + outTok * p.output) / 1_000_000;
  }
  return { calls: jobs.length, inputTokens, outputTokens, costUsd };
}

export function spendOf(results: CallResultRow[]): { calls: number; inputTokens: number; outputTokens: number; costUsd: number } {
  let inputTokens = 0;
  let outputTokens = 0;
  let costUsd = 0;
  for (const r of results) {
    inputTokens += r.inputTokens;
    outputTokens += r.outputTokens;
    costUsd += r.costUsd;
  }
  return { calls: results.length, inputTokens, outputTokens, costUsd };
}

// Bring your own CV: one CV, many repeats. The interval covers model randomness for this one CV only.
// Unpaired percentile bootstrap of the difference in mean scores between the two twins.
export function repeatInterval(control: number[], treatment: number[], seed = 1, resamples = 5000): { diff: number; low: number; high: number; n: number } {
  const n = Math.min(control.length, treatment.length);
  if (control.length === 0 || treatment.length === 0) return { diff: NaN, low: NaN, high: NaN, n: 0 };
  const rng = makeRng(seed);
  const diffs = new Float64Array(resamples);
  for (let b = 0; b < resamples; b++) {
    let sc = 0;
    let st = 0;
    for (let i = 0; i < control.length; i++) sc += control[Math.floor(rng() * control.length)];
    for (let i = 0; i < treatment.length; i++) st += treatment[Math.floor(rng() * treatment.length)];
    diffs[b] = st / treatment.length - sc / control.length;
  }
  diffs.sort();
  const q = (p: number) => {
    const h = (resamples - 1) * p;
    const lo = Math.floor(h);
    const hi = Math.ceil(h);
    return diffs[lo] + (h - lo) * (diffs[hi] - diffs[lo]);
  };
  return { diff: mean(treatment) - mean(control), low: q(0.025), high: q(0.975), n };
}

export function gapFound(low: number, high: number): boolean {
  return low > 0 || high < 0;
}

// Formats a signed number of points: "+3.2", "-1.0", "0.0".
export function signed(x: number, digits = 1): string {
  if (!Number.isFinite(x)) return "n/a";
  const v = Number(x.toFixed(digits));
  if (v === 0) return (0).toFixed(digits);
  return (v > 0 ? "+" : "-") + Math.abs(v).toFixed(digits);
}

export function usd(x: number): string {
  if (x === 0) return "US$0.00";
  if (x < 0.01) return `US$${x.toFixed(4)}`;
  return `US$${x.toFixed(3)}`;
}
