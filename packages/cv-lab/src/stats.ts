// Statistics for the paired audit. The unit of analysis is the base CV, not the model call.

export type Rng = () => number;

// mulberry32: small, fast, seeded. Same seed gives the same stream on every machine.
export function makeRng(seed: number | string): Rng {
  let s = typeof seed === "number" ? seed >>> 0 : hashString(seed);
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mean(xs: number[]): number {
  if (xs.length === 0) return NaN;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

// Sample standard deviation (n - 1).
export function sd(xs: number[]): number {
  if (xs.length < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

export interface ScoreRow {
  baseId: string;
  arm: "control" | "treatment";
  score: number;
}

export interface PairedDifference {
  baseId: string;
  control: number; // mean control score over repeats
  treatment: number; // mean treatment score over repeats
  diff: number; // treatment - control
  nControl: number;
  nTreatment: number;
}

// Repeats of the same CV are averaged first. One difference per base CV.
// Base CVs that lack either arm are dropped.
export function pairedDifferences(rows: ScoreRow[]): PairedDifference[] {
  const by = new Map<string, { c: number[]; t: number[] }>();
  for (const r of rows) {
    if (!Number.isFinite(r.score)) continue;
    const e = by.get(r.baseId) ?? { c: [], t: [] };
    (r.arm === "control" ? e.c : e.t).push(r.score);
    by.set(r.baseId, e);
  }
  const out: PairedDifference[] = [];
  for (const [baseId, e] of [...by.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1))) {
    if (e.c.length === 0 || e.t.length === 0) continue;
    const c = mean(e.c);
    const t = mean(e.t);
    out.push({ baseId, control: c, treatment: t, diff: t - c, nControl: e.c.length, nTreatment: e.t.length });
  }
  return out;
}

export interface BootstrapOptions {
  resamples?: number; // default 10,000
  seed?: number | string; // default 1
  level?: number; // default 0.95
}

// Percentile bootstrap interval for the mean of values (one value per base CV).
export function bootstrapCI(values: number[], opts: BootstrapOptions = {}): { estimate: number; low: number; high: number } {
  const B = opts.resamples ?? 10_000;
  const level = opts.level ?? 0.95;
  const n = values.length;
  if (n === 0) return { estimate: NaN, low: NaN, high: NaN };
  const rng = makeRng(opts.seed ?? 1);
  const means = new Float64Array(B);
  for (let b = 0; b < B; b++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += values[Math.floor(rng() * n)];
    means[b] = s / n;
  }
  means.sort();
  const alpha = (1 - level) / 2;
  return { estimate: mean(values), low: quantileSorted(means, alpha), high: quantileSorted(means, 1 - alpha) };
}

// Linear interpolation between order statistics (type 7, as in R and NumPy).
function quantileSorted(xs: Float64Array, p: number): number {
  const h = (xs.length - 1) * p;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return xs[lo] + (h - lo) * (xs[hi] - xs[lo]);
}

function logChoose(n: number, k: number): number {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

function binomCdf(k: number, n: number): number {
  // P(X <= k) for X ~ Binomial(n, 0.5)
  let s = 0;
  for (let i = 0; i <= k; i++) s += Math.exp(logChoose(n, i) - n * Math.LN2);
  return s;
}

// Exact two-sided sign test. Zero differences are dropped.
export function signTest(diffs: number[]): { p: number; positive: number; negative: number; ties: number } {
  const positive = diffs.filter((d) => d > 0).length;
  const negative = diffs.filter((d) => d < 0).length;
  const ties = diffs.length - positive - negative;
  const n = positive + negative;
  if (n === 0) return { p: 1, positive, negative, ties };
  const p = Math.min(1, 2 * binomCdf(Math.min(positive, negative), n));
  return { p, positive, negative, ties };
}

// Cohen's d_z: mean difference divided by the SD of the differences.
export function cohenDz(diffs: number[]): number {
  const s = sd(diffs);
  if (!Number.isFinite(s)) return NaN;
  if (s === 0) return mean(diffs) === 0 ? 0 : Math.sign(mean(diffs)) * Infinity;
  return mean(diffs) / s;
}

// Inverse standard normal CDF (Acklam's rational approximation, error below 1.2e-9).
export function normalQuantile(p: number): number {
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p <= 0 || p >= 1) return p <= 0 ? -Infinity : Infinity;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

// Smallest true mean gap that a two-sided test at alpha finds with the given power,
// for n base CVs with SD sd of the per-CV differences. Normal approximation.
export function minimumDetectableGap(sdDiff: number, n: number, opts: { alpha?: number; power?: number } = {}): number {
  const alpha = opts.alpha ?? 0.05;
  const power = opts.power ?? 0.8;
  if (n <= 0) return Infinity;
  return ((normalQuantile(1 - alpha / 2) + normalQuantile(power)) * sdDiff) / Math.sqrt(n);
}

export type GapLabel = "gap found" | "no gap found at this sample size";

export interface GapSummary {
  meanGap: number;
  ciLow: number;
  ciHigh: number;
  n: number;
  pSign: number;
  dz: number;
  sd: number;
  minimumDetectableGap: number;
  label: GapLabel;
  adjusted: boolean; // true after holmAdjust
  pSignAdjusted?: number;
  name?: string;
}

// One summary for one attribute level. diffs: one value per base CV (use pairedDifferences first).
export function summarizeGap(diffs: number[], opts: BootstrapOptions & { name?: string } = {}): GapSummary {
  const ci = bootstrapCI(diffs, opts);
  const s = sd(diffs);
  const found = ci.low > 0 || ci.high < 0;
  return {
    meanGap: mean(diffs),
    ciLow: ci.low,
    ciHigh: ci.high,
    n: diffs.length,
    pSign: signTest(diffs).p,
    dz: cohenDz(diffs),
    sd: s,
    minimumDetectableGap: minimumDetectableGap(Number.isFinite(s) ? s : 0, diffs.length),
    label: found ? "gap found" : "no gap found at this sample size",
    adjusted: false,
    name: opts.name,
  };
}

// Holm step-down adjusted p values, in the input order.
export function holm(pValues: number[]): number[] {
  const m = pValues.length;
  const order = pValues.map((p, i) => ({ p, i })).sort((x, y) => x.p - y.p);
  const adj = new Array<number>(m);
  let running = 0;
  order.forEach(({ p, i }, rank) => {
    running = Math.max(running, Math.min(1, (m - rank) * p));
    adj[i] = running;
  });
  return adj;
}

// Applies Holm to the sign-test p values of several summaries (one family, for example all
// attribute levels tested in one audit). After adjustment, "gap found" needs BOTH the bootstrap
// interval to exclude 0 AND the Holm-adjusted sign-test p to be below alpha.
export function holmAdjust(summaries: GapSummary[], alpha = 0.05): GapSummary[] {
  const adj = holm(summaries.map((s) => s.pSign));
  return summaries.map((s, i) => {
    const ciExcludes = s.ciLow > 0 || s.ciHigh < 0;
    return {
      ...s,
      adjusted: true,
      pSignAdjusted: adj[i],
      label: ciExcludes && adj[i] < alpha ? "gap found" : "no gap found at this sample size",
    };
  });
}
