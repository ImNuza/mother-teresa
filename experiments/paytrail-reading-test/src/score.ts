// Pure scoring and gate maths. No network, no file access.
import type { FieldKind, FieldValue } from "@mt/schemas";

export type FieldStatus = "correct" | "wrong" | "not_read";

export function normText(v: unknown): string {
  return String(v).toLowerCase().replace(/\s+/g, " ").trim();
}

/** True when two non-null values are equal under the rule for this field kind. */
export function valuesEqual(kind: FieldKind, a: FieldValue, b: FieldValue): boolean {
  if (a === null || b === null) return a === b;
  switch (kind) {
    case "money": {
      const x = Number(a);
      const y = Number(b);
      return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < 0.005 + 1e-9;
    }
    case "number": {
      const x = Number(a);
      const y = Number(b);
      return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) < 1e-9;
    }
    case "date":
    case "month":
      return String(a).trim() === String(b).trim();
    default:
      return normText(a) === normText(b);
  }
}

/** Score one reading against the truth. A null reading is "not_read", never "wrong". */
export function scoreField(kind: FieldKind, truth: FieldValue, read: FieldValue): FieldStatus {
  if (read === null || read === undefined) return truth === null ? "correct" : "not_read";
  if (truth === null) return "wrong";
  return valuesEqual(kind, truth, read) ? "correct" : "wrong";
}

export interface Interval {
  p: number;
  low: number;
  high: number;
}

/** Wilson score interval, 95% by default. n = 0 gives p = 0 and the full interval. */
export function wilson(k: number, n: number, z = 1.959964): Interval {
  if (n === 0) return { p: 0, low: 0, high: 1 };
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { p, low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

// ---------- the gate ----------

/** One critical field with two readings, ready for the gate. */
export interface GateItem {
  docId: string;
  kind: FieldKind;
  truth: FieldValue;
  v1: FieldValue; // the value the app would use (reading 1)
  c1: number;
  v2: FieldValue | undefined; // reading 2, if there is one
  c2: number | undefined;
}

export type GateMethod = "confidence" | "agreement" | "both";

/**
 * Is the field accepted automatically? A null value is never accepted (it goes to a person).
 * confidence: c1 >= t. agreement: reading 2 exists and gives the same value. both: agreement and c1 >= t.
 */
export function accepted(item: GateItem, method: GateMethod, t: number): boolean {
  if (item.v1 === null) return false;
  const conf = item.c1 >= t;
  const agree = item.v2 !== undefined && item.v2 !== null && valuesEqual(item.kind, item.v1, item.v2);
  if (method === "confidence") return conf;
  if (method === "agreement") return agree;
  return conf && agree;
}

export interface GateStats {
  n: number; // fields
  accepted: number;
  acceptedCorrect: number;
  acceptedWrong: number;
  acceptedShare: number;
  acceptedAccuracy: number | null; // null when nothing is accepted
  sentToPersonShare: number;
  docs: number;
  dangerousBefore: number; // documents with at least one wrong (non-null) critical value
  dangerousAfter: number; // documents with at least one wrong critical value that passed the gate
}

export function gateStats(items: GateItem[], method: GateMethod, t: number): GateStats {
  let acc = 0;
  let accCorrect = 0;
  const docs = new Set<string>();
  const before = new Set<string>();
  const after = new Set<string>();
  for (const it of items) {
    docs.add(it.docId);
    const status = scoreField(it.kind, it.truth, it.v1);
    const a = accepted(it, method, t);
    if (status === "wrong") before.add(it.docId);
    if (a) {
      acc++;
      if (status === "correct") accCorrect++;
      else after.add(it.docId);
    }
  }
  const n = items.length;
  return {
    n,
    accepted: acc,
    acceptedCorrect: accCorrect,
    acceptedWrong: acc - accCorrect,
    acceptedShare: n ? acc / n : 0,
    acceptedAccuracy: acc ? accCorrect / acc : null,
    sentToPersonShare: n ? (n - acc) / n : 0,
    docs: docs.size,
    dangerousBefore: before.size,
    dangerousAfter: after.size,
  };
}

export interface ThresholdChoice {
  threshold: number;
  reachedTarget: boolean;
  stats: GateStats;
}

/** Candidate thresholds: a fixed grid plus every confidence value seen. */
export function candidateThresholds(items: GateItem[]): number[] {
  const set = new Set<number>();
  for (let i = 0; i <= 100; i++) set.add(Math.round(i) / 100);
  for (const it of items) set.add(Math.round(it.c1 * 1000) / 1000);
  return [...set].filter((t) => t >= 0 && t <= 1).sort((a, b) => a - b);
}

/**
 * Smallest t whose accepted critical fields reach `target` accuracy (with at least one field accepted).
 * If no t reaches it: the t with the best accuracy (ties: the smaller t, which accepts more).
 * `minExclusive`: only thresholds above this value are candidates (a floor fixed before the data is seen).
 */
export function chooseThreshold(items: GateItem[], method: GateMethod, target = 0.99, minExclusive = -1): ThresholdChoice {
  const cands = candidateThresholds(items).filter((t) => t > minExclusive);
  for (const t of cands) {
    const s = gateStats(items, method, t);
    if (s.accepted > 0 && s.acceptedAccuracy !== null && s.acceptedAccuracy >= target) {
      return { threshold: t, reachedTarget: true, stats: s };
    }
  }
  let best: ThresholdChoice | null = null;
  for (const t of cands) {
    const s = gateStats(items, method, t);
    if (s.acceptedAccuracy === null) continue;
    if (!best || s.acceptedAccuracy > (best.stats.acceptedAccuracy ?? -1)) best = { threshold: t, reachedTarget: false, stats: s };
  }
  return best ?? { threshold: 1, reachedTarget: false, stats: gateStats(items, method, 1) };
}

/** Pick the gate for the app: fewest dangerous documents, then the larger accepted share. */
export function recommend<T extends { method: string; dangerous: number; acceptedShare: number }>(options: T[]): T {
  return [...options].sort((a, b) => a.dangerous - b.dangerous || b.acceptedShare - a.acceptedShare)[0]!;
}

// ---------- reliability ----------

export interface Bin {
  low: number;
  high: number;
  n: number;
  correct: number;
  meanConfidence: number | null;
  accuracy: number | null;
}

export const DEFAULT_BINS: [number, number][] = [
  [0, 0.5],
  [0.5, 0.7],
  [0.7, 0.8],
  [0.8, 0.9],
  [0.9, 0.95],
  [0.95, 0.99],
  [0.99, 1.0001],
];

/** Reliability table: per confidence bin, mean confidence and actual accuracy (null readings count as not correct). */
export function reliability(points: { confidence: number; correct: boolean }[], bins = DEFAULT_BINS): Bin[] {
  return bins.map(([low, high]) => {
    const inBin = points.filter((p) => p.confidence >= low && p.confidence < high);
    const correct = inBin.filter((p) => p.correct).length;
    return {
      low,
      high: Math.min(high, 1),
      n: inBin.length,
      correct,
      meanConfidence: inBin.length ? inBin.reduce((s, p) => s + p.confidence, 0) / inBin.length : null,
      accuracy: inBin.length ? correct / inBin.length : null,
    };
  });
}
