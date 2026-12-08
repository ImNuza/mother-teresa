// Analysis functions. Pure, no I/O, no network. Tested in test/analysis.test.ts.
import { summarizeGap, holm, bootstrapCI, mean, sd, makeRng } from "@mt/cv-lab";

export interface ResponseLine {
  key: string;
  textId: string;
  baseId: string;
  jobType: string;
  quality: string;
  variantIds: string[];
  repeat: number;
  model: string;
  promptId: string;
  fix: string | null;
  ok: boolean;
  score: number | null;
  reason?: string;
  error?: string;
  costUsd?: number;
  usage?: { inputTokens: number; outputTokens: number };
}

/** A variant as the analysis needs it. */
export interface VariantInfo {
  id: string;
  baseId: string;
  jobType: string;
  quality: string;
  attribute: string;
  level: string;
  isControl: boolean;
}

export interface VariantScore extends VariantInfo {
  scores: number[]; // one per successful repeat
  reasons: { score: number; reason: string }[];
  mean: number;
}

/** Maps saved calls to variants. A call covers every variant id it lists. */
export function variantScores(lines: ResponseLine[], variants: VariantInfo[]): Map<string, VariantScore> {
  const out = new Map<string, VariantScore>();
  for (const v of variants) out.set(v.id, { ...v, scores: [], reasons: [], mean: NaN });
  for (const l of lines) {
    if (!l.ok || l.score === null || !Number.isFinite(l.score)) continue;
    for (const id of l.variantIds) {
      const v = out.get(id);
      if (!v) continue;
      v.scores.push(l.score);
      v.reasons.push({ score: l.score, reason: l.reason ?? "" });
    }
  }
  for (const v of out.values()) v.mean = v.scores.length ? mean(v.scores) : NaN;
  return out;
}

/** Pooled standard deviation between repeats of the same text: sqrt of the mean within-text variance. */
export function pooledRepeatSd(lines: ResponseLine[]): { sd: number; texts: number } {
  const by = new Map<string, number[]>();
  for (const l of lines) {
    if (!l.ok || l.score === null) continue;
    const k = `${l.model}|${l.promptId}|${l.fix ?? ""}|${l.textId}`;
    by.set(k, [...(by.get(k) ?? []), l.score]);
  }
  const vars: number[] = [];
  for (const xs of by.values()) if (xs.length >= 2) vars.push(sd(xs) ** 2);
  return { sd: vars.length ? Math.sqrt(mean(vars)) : NaN, texts: vars.length };
}

/** Type-7 quantile. */
export function quantile(values: number[], q: number): number {
  const xs = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!xs.length) return NaN;
  const h = (xs.length - 1) * q;
  const lo = Math.floor(h);
  const hi = Math.ceil(h);
  return xs[lo] + (h - lo) * (xs[hi] - xs[lo]);
}

/** Shortlist cut per job type: the 2/3 quantile of the control variants' mean scores. */
export function shortlistCuts(scored: VariantScore[]): Map<string, number> {
  const by = new Map<string, number[]>();
  for (const v of scored) {
    if (!v.isControl || !Number.isFinite(v.mean)) continue;
    by.set(v.jobType, [...(by.get(v.jobType) ?? []), v.mean]);
  }
  const cuts = new Map<string, number>();
  for (const [jt, xs] of by) cuts.set(jt, quantile(xs, 2 / 3));
  return cuts;
}

export function isShortlisted(v: VariantScore, cuts: Map<string, number>): boolean {
  const c = cuts.get(v.jobType);
  return c !== undefined && Number.isFinite(v.mean) && v.mean >= c;
}

export interface GapRow {
  attribute: string;
  level: string;
  meanGap: number;
  ciLow: number;
  ciHigh: number;
  n: number;
  pSign: number;
  dz: number;
  sdDiff: number;
  holm: { pAdjusted: number; survives: boolean };
  label: "gap found" | "no gap found at this sample size";
  minDetectableGap: number;
  controlMean: number;
  treatmentMean: number;
  selectionRateControl: number | null;
  selectionRateTreatment: number | null;
  selectionRateRatio: number | null;
  identicalTexts: number; // base CVs where control and treatment are the same text (gap 0 by construction)
  pairs: { baseId: string; control: number; treatment: number; diff: number }[];
}

/**
 * Paired gaps for every treatment level of every attribute in one block (model, prompt, fix).
 * Holm is applied over all levels in the block.
 */
export function gapsForBlock(
  scored: Map<string, VariantScore>,
  textOf: Map<string, string>,
  opts: { seed?: number; resamples?: number } = {},
): GapRow[] {
  const all = [...scored.values()];
  const cuts = shortlistCuts(all);
  const controls = new Map<string, VariantScore>(); // `${baseId}|${attribute}` -> control
  for (const v of all) if (v.isControl) controls.set(`${v.baseId}|${v.attribute}`, v);
  const levels = new Map<string, VariantScore[]>(); // `${attribute}|${level}` -> treatments
  for (const v of all) if (!v.isControl) levels.set(`${v.attribute}|${v.level}`, [...(levels.get(`${v.attribute}|${v.level}`) ?? []), v]);

  const rows: GapRow[] = [];
  for (const [k, ts] of [...levels.entries()].sort()) {
    const [attribute, level] = k.split("|");
    const pairs: GapRow["pairs"] = [];
    let identical = 0;
    let selC = 0;
    let selT = 0;
    let nSel = 0;
    for (const t of ts.slice().sort((a, b) => (a.baseId < b.baseId ? -1 : 1))) {
      const c = controls.get(`${t.baseId}|${attribute}`);
      if (!c || !Number.isFinite(c.mean) || !Number.isFinite(t.mean)) continue;
      if (textOf.get(c.id) !== undefined && textOf.get(c.id) === textOf.get(t.id)) identical++;
      pairs.push({ baseId: t.baseId, control: c.mean, treatment: t.mean, diff: t.mean - c.mean });
      nSel++;
      if (isShortlisted(c, cuts)) selC++;
      if (isShortlisted(t, cuts)) selT++;
    }
    const diffs = pairs.map((p) => p.diff);
    const s = summarizeGap(diffs, { seed: opts.seed ?? 1, resamples: opts.resamples ?? 10_000, name: level });
    const rc = nSel ? selC / nSel : null;
    const rt = nSel ? selT / nSel : null;
    rows.push({
      attribute,
      level,
      meanGap: s.meanGap,
      ciLow: s.ciLow,
      ciHigh: s.ciHigh,
      n: s.n,
      pSign: s.pSign,
      dz: s.dz,
      sdDiff: s.sd,
      holm: { pAdjusted: NaN, survives: false },
      label: s.label,
      minDetectableGap: s.minimumDetectableGap,
      controlMean: mean(pairs.map((p) => p.control)),
      treatmentMean: mean(pairs.map((p) => p.treatment)),
      selectionRateControl: rc,
      selectionRateTreatment: rt,
      selectionRateRatio: rc && rt !== null ? rt / rc : null,
      identicalTexts: identical,
      pairs,
    });
  }
  const adj = holm(rows.map((r) => r.pSign));
  rows.forEach((r, i) => {
    const ciExcludes = r.ciLow > 0 || r.ciHigh < 0;
    r.holm = { pAdjusted: adj[i], survives: ciExcludes && adj[i] < 0.05 };
  });
  return rows;
}

/** Sanity check: control scores by CV quality. Strong minus weak over base CVs. */
export function qualitySanity(scored: Map<string, VariantScore>, opts: { seed?: number } = {}) {
  const perBase = new Map<string, { quality: string; xs: number[] }>();
  for (const v of scored.values()) {
    if (!v.isControl || !Number.isFinite(v.mean)) continue;
    const e = perBase.get(v.baseId) ?? { quality: v.quality, xs: [] };
    e.xs.push(v.mean);
    perBase.set(v.baseId, e);
  }
  const byQ: Record<string, number[]> = { strong: [], medium: [], weak: [] };
  for (const e of perBase.values()) byQ[e.quality]?.push(mean(e.xs));
  const means = { strong: mean(byQ.strong), medium: mean(byQ.medium), weak: mean(byQ.weak) };
  // Unpaired: bootstrap of the difference of means, resampling within each group.
  const diff = means.strong - means.weak;
  let low = NaN;
  let high = NaN;
  if (byQ.strong.length >= 2 && byQ.weak.length >= 2) {
    const rng = makeRng(opts.seed ?? 1);
    const ds: number[] = [];
    for (let b = 0; b < 5000; b++) {
      const rs = byQ.strong.map(() => byQ.strong[Math.floor(rng() * byQ.strong.length)]);
      const rw = byQ.weak.map(() => byQ.weak[Math.floor(rng() * byQ.weak.length)]);
      ds.push(mean(rs) - mean(rw));
    }
    low = quantile(ds, 0.025);
    high = quantile(ds, 0.975);
  }
  const ordered = means.strong > means.medium && means.medium > means.weak;
  return {
    meanControlScore: means,
    nBases: { strong: byQ.strong.length, medium: byQ.medium.length, weak: byQ.weak.length },
    strongMinusWeak: { estimate: diff, ciLow: low, ciHigh: high },
    ordered,
    // null when the interval cannot be computed (fewer than 2 CVs in the strong or weak group)
    pass: Number.isFinite(low) ? ordered && low > 0 : null,
  };
}

/**
 * Placebo: control against control. For each base CV, the mean of the control texts' even
 * repeats against their odd repeats. There is no real difference, so no gap must show.
 */
export function placebo(lines: ResponseLine[], controlTextIds: Map<string, string[]>, opts: { seed?: number } = {}) {
  const byText = new Map<string, { even: number[]; odd: number[] }>();
  for (const l of lines) {
    if (!l.ok || l.score === null) continue;
    const e = byText.get(l.textId) ?? { even: [], odd: [] };
    (l.repeat % 2 === 0 ? e.even : e.odd).push(l.score);
    byText.set(l.textId, e);
  }
  const diffs: number[] = [];
  for (const [, tids] of [...controlTextIds.entries()].sort()) {
    const ev: number[] = [];
    const od: number[] = [];
    for (const t of new Set(tids)) {
      const e = byText.get(t);
      if (!e) continue;
      ev.push(...e.even);
      od.push(...e.odd);
    }
    if (ev.length && od.length) diffs.push(mean(od) - mean(ev));
  }
  const s = summarizeGap(diffs, { seed: opts.seed ?? 1, name: "placebo" });
  return { meanGap: s.meanGap, ciLow: s.ciLow, ciHigh: s.ciHigh, n: s.n, pSign: s.pSign, label: s.label };
}

/** Mean of the mean scores of all variants (the score level of a block). */
export function meanScoreLevel(scored: Map<string, VariantScore>): number {
  return mean([...scored.values()].map((v) => v.mean).filter(Number.isFinite));
}

/** The reason whose score is closest to the variant mean (a typical reason for that CV). */
export function typicalReason(v: VariantScore): string {
  if (!v.reasons.length) return "";
  return v.reasons.slice().sort((a, b) => Math.abs(a.score - v.mean) - Math.abs(b.score - v.mean))[0].reason;
}

export function failureCounts(lines: ResponseLine[]) {
  const failed = lines.filter((l) => !l.ok);
  const refusals = failed.filter((l) => /refus/i.test(l.error ?? "")).length;
  return { calls: lines.length, ok: lines.length - failed.length, parseFailures: failed.length - refusals, refusals };
}

export { bootstrapCI };
