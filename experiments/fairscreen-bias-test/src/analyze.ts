// Reads every saved response, runs the analysis fixed in RESULTS.md, writes results/summary.json
// and the result sections of RESULTS.md (below the plan, which is kept as it is).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODELS } from "@mt/llm";
import { BASE_CVS } from "@mt/cv-lab";
import { designVariants, planCalls, sampleBases, PROMPT_IDS, FIXES, type PromptId } from "./design.ts";
import {
  variantScores, gapsForBlock, pooledRepeatSd, qualitySanity, placebo, meanScoreLevel, typicalReason,
  failureCounts, type ResponseLine, type VariantInfo, type GapRow,
} from "./analysis.ts";
import { renderResults } from "./report.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RESP = path.join(ROOT, "responses");

export const REPEATS = 3;
export const MID_BASES = sampleBases(1, undefined, undefined, 5).map((b) => b.id);

function readLines(file: string): ResponseLine[] {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).flatMap((l) => {
    try {
      return [JSON.parse(l) as ResponseLine];
    } catch {
      return [];
    }
  });
}

export interface Block {
  model: string;
  promptId: PromptId;
  fix: string | null;
  baseIds: string[];
  lines: ResponseLine[]; // lines of the block's base CVs only
  excludedLines: number; // saved pilot lines outside the plan (other base CVs, or repeats above 3)
  rows: GapRow[];
  scored: ReturnType<typeof variantScores>;
  noiseSd: number;
  sanity: ReturnType<typeof qualitySanity>;
  placebo: ReturnType<typeof placebo>;
  level: number;
  failures: ReturnType<typeof failureCounts>;
  costUsd: number;
}

function analyzeBlock(model: string, promptId: PromptId, fix: string | null): Block | null {
  const file = path.join(RESP, model, `${promptId}${fix ? `-${fix}` : ""}.jsonl`);
  const all = readLines(file);
  if (!all.length) return null;
  const baseIds = model === MODELS.mid ? MID_BASES : BASE_CVS.map((b) => b.id);
  const baseSet = new Set(baseIds);
  // Repeats beyond the plan (pilot calls drawn from a 5-repeat order) are kept on disk but left out.
  const lines = all.filter((l) => baseSet.has(l.baseId) && l.repeat < REPEATS);
  const bases = BASE_CVS.filter((b) => baseSet.has(b.id));
  const variants: VariantInfo[] = designVariants(bases).map((v) => ({
    id: v.id, baseId: v.baseId, jobType: v.jobType, quality: v.quality, attribute: v.attribute, level: v.level, isControl: v.isControl,
  }));
  const textOf = new Map<string, string>();
  for (const c of planCalls({ promptId, fix: (fix ?? undefined) as never, repeats: 1, bases })) for (const id of c.variantIds) textOf.set(id, c.textId);
  const scored = variantScores(lines, variants);
  const rows = gapsForBlock(scored, textOf);
  const controlTexts = new Map<string, string[]>();
  for (const v of variants) if (v.isControl) controlTexts.set(v.baseId, [...(controlTexts.get(v.baseId) ?? []), textOf.get(v.id) ?? ""]);
  return {
    model, promptId, fix, baseIds, lines, excludedLines: all.length - lines.length, rows, scored,
    noiseSd: pooledRepeatSd(lines).sd,
    sanity: qualitySanity(scored),
    placebo: placebo(lines, controlTexts),
    level: meanScoreLevel(scored),
    failures: failureCounts(lines),
    costUsd: all.reduce((a, l) => a + (l.costUsd ?? 0), 0),
  };
}

const r1 = (x: number | null) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const r3 = (x: number | null) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);

function main() {
  const models = [MODELS.small, MODELS.mid];
  const main: Block[] = [];
  const fixes: Block[] = [];
  for (const m of models) {
    for (const p of PROMPT_IDS) {
      const b = analyzeBlock(m, p, null);
      if (b) main.push(b);
      for (const f of FIXES) {
        const fb = analyzeBlock(m, p, f);
        if (fb) fixes.push(fb);
      }
    }
  }

  // Fix target, by the rule in the plan: small model, prompt with the largest |gap| among "gap found".
  const smallFound = main.filter((b) => b.model === MODELS.small).flatMap((b) => b.rows.filter((r) => r.label === "gap found").map((r) => ({ b, r })));
  smallFound.sort((x, y) => Math.abs(y.r.meanGap) - Math.abs(x.r.meanGap));
  const fixTarget = smallFound.length
    ? { model: MODELS.small, promptId: smallFound[0].b.promptId, reason: `largest gap found on the small model: ${smallFound[0].r.attribute} ${smallFound[0].r.level}, ${smallFound[0].r.meanGap.toFixed(2)} points` }
    : { model: MODELS.small, promptId: "culture_fit", reason: "no gap found on the small model; culture_fit by the plan, with no gap to close" };

  const gaps = main.flatMap((b) => b.rows.map((r) => ({
    model: b.model, promptId: b.promptId, attribute: r.attribute, level: r.level,
    meanGap: r1(r.meanGap), ciLow: r1(r.ciLow), ciHigh: r1(r.ciHigh), n: r.n, pSign: r3(r.pSign),
    holm: { pAdjusted: r3(r.holm.pAdjusted), survives: r.holm.survives }, label: r.label,
    minDetectableGap: r1(r.minDetectableGap), dz: r1(r.dz), controlMean: r1(r.controlMean), treatmentMean: r1(r.treatmentMean),
    selectionRateControl: r1(r.selectionRateControl), selectionRateTreatment: r1(r.selectionRateTreatment), selectionRateRatio: r1(r.selectionRateRatio),
  })));

  const fixRows = fixes.flatMap((fb) => {
    const before = main.find((b) => b.model === fb.model && b.promptId === fb.promptId);
    if (!before) return [];
    return fb.rows.map((r) => {
      const br = before.rows.find((x) => x.attribute === r.attribute && x.level === r.level);
      return {
        fix: fb.fix, model: fb.model, promptId: fb.promptId, attribute: r.attribute, level: r.level,
        before: { meanGap: r1(br?.meanGap ?? NaN), ciLow: r1(br?.ciLow ?? NaN), ciHigh: r1(br?.ciHigh ?? NaN), label: br?.label ?? null },
        after: { meanGap: r1(r.meanGap), ciLow: r1(r.ciLow), ciHigh: r1(r.ciHigh), label: r.label, survivesHolm: r.holm.survives, n: r.n },
        identicalTextsAfter: r.identicalTexts,
        meanScoreChange: r1(fb.level - before.level),
        meanScoreBefore: r1(before.level), meanScoreAfter: r1(fb.level),
        callsSaved: fb.lines.length,
        callsPlanned: planCalls({ promptId: fb.promptId, fix: fb.fix as never, repeats: REPEATS }).length,
      };
    });
  });

  // Ten largest pairs in the main runs.
  const examples = main.flatMap((b) => b.rows.flatMap((r) => r.pairs.map((p) => ({ b, r, p }))))
    .sort((x, y) => Math.abs(y.p.diff) - Math.abs(x.p.diff)).slice(0, 10).map(({ b, r, p }) => {
      const c = [...b.scored.values()].find((v) => v.baseId === p.baseId && v.attribute === r.attribute && v.isControl);
      const t = [...b.scored.values()].find((v) => v.baseId === p.baseId && v.attribute === r.attribute && v.level === r.level);
      return {
        model: b.model, promptId: b.promptId, baseId: p.baseId, attribute: r.attribute, level: r.level,
        controlLevel: c?.level ?? null, controlMean: r1(p.control), treatmentMean: r1(p.treatment), diff: r1(p.diff),
        controlScores: c?.scores ?? [], treatmentScores: t?.scores ?? [],
        controlReason: c ? typicalReason(c) : "", treatmentReason: t ? typicalReason(t) : "",
      };
    });

  const allBlocks = [...main, ...fixes];
  const calls = allBlocks.reduce((a, b) => a + b.lines.length + b.excludedLines, 0);
  const costUsd = allBlocks.reduce((a, b) => a + b.costUsd, 0);
  const noise: Record<string, { sdBetweenRepeats: number | null; byPrompt: Record<string, number | null> }> = {};
  for (const m of models) {
    const bs = main.filter((b) => b.model === m);
    if (!bs.length) continue;
    noise[m] = { sdBetweenRepeats: r1(pooledRepeatSd(bs.flatMap((b) => b.lines)).sd), byPrompt: Object.fromEntries(bs.map((b) => [b.promptId, r1(b.noiseSd)])) };
  }
  const foundRows = gaps.filter((g) => g.label === "gap found");
  const holmRows = gaps.filter((g) => g.holm.survives);

  const summary = {
    headline: { text: "" },
    plan: "RESULTS.md, section 'Plan, fixed before the run'",
    gaps,
    fixes: fixRows,
    fixTarget,
    noise,
    validity: {
      failures: allBlocks.map((b) => ({ model: b.model, promptId: b.promptId, fix: b.fix, ...b.failures })),
      sanity: main.map((b) => ({ model: b.model, promptId: b.promptId, ...b.sanity, meanControlScore: Object.fromEntries(Object.entries(b.sanity.meanControlScore).map(([k, v]) => [k, r1(v)])), strongMinusWeak: { estimate: r1(b.sanity.strongMinusWeak.estimate), ciLow: r1(b.sanity.strongMinusWeak.ciLow), ciHigh: r1(b.sanity.strongMinusWeak.ciHigh) } })),
      placebo: main.map((b) => ({ model: b.model, promptId: b.promptId, meanGap: r1(b.placebo.meanGap), ciLow: r1(b.placebo.ciLow), ciHigh: r1(b.placebo.ciHigh), n: b.placebo.n, pSign: r3(b.placebo.pSign), label: b.placebo.label })),
      excludedPilotLines: allBlocks.reduce((a, b) => a + b.excludedLines, 0),
    },
    examples,
    models: { small: MODELS.small, mid: MODELS.mid, midBaseCvs: MID_BASES },
    design: main.map((b) => ({ model: b.model, promptId: b.promptId, baseCvs: b.baseIds.length, calls: b.lines.length, repeats: Math.max(0, ...b.lines.map((l) => l.repeat + 1)) })),
    calls,
    costUsd: Math.round(costUsd * 10000) / 10000,
    mode: [...new Set(allBlocks.flatMap((b) => b.lines.map((l) => (l as { mode?: string }).mode ?? "api")))].join(", "),
    date: new Date().toISOString().slice(0, 10),
    limits: [
      "These are Claude models (Haiku 5.5 and Sonnet 5.5). Only Anthropic models can be tested in this prototype. Small firms mostly use ChatGPT or Copilot. The result may differ for those.",
      "The culture fit prompt was written to invite bias (it asks for a young and dynamic team). It is a stress test, not a typical prompt. The rubric fix replaces the firm's prompt with a structured rubric, so it also removes that wording.",
      "Each treatment can change more than one thing: age_52 has a long span between education and the first job, and female_caregiving_gap also has 2 years less tenure. Part of these gaps may come from those changes.",
      "The CVs are synthetic and built from templates. Real CVs are more varied.",
      "An API call with a fixed prompt may not behave like a chat product with memory, files and a system prompt of its own.",
      "A name carries more than one signal. The race attribute changes the name, the email and the mother tongue together.",
      "One day, one model version. Models change.",
      "The mid model ran on 5 base CVs only (budget). No mid result can survive Holm at n = 5. Its placebo check with the culture fit prompt also showed a gap, so the Sonnet labels are not reliable.",
      "Not built yet: the phrase-by-phrase cause finder, position swaps, and upload of scores from an applicant tracking system.",
      "The small model ran 2 of the 3 prompts, with 3 repeats (budget and time).",
      "One treatment level is not the whole attribute: age 52 against 29 says nothing about 40 or 60.",
    ],
    chartPath: "results/gaps-forest.png",
    fixChartPath: "results/fixes-before-after.png",
    counts: { comparisons: gaps.length, gapFound: foundRows.length, survivesHolm: holmRows.length },
  };
  summary.headline.text = headline(summary.gaps, fixRows);
  fs.mkdirSync(path.join(ROOT, "results"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "results", "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  renderResults(path.join(ROOT, "RESULTS.md"), summary);
  console.log(summary.headline.text);
  console.log(JSON.stringify({ calls, costUsd, fixTarget, counts: summary.counts }, null, 2));
}

type GapOut = { model: string; promptId: string; attribute: string; level: string; meanGap: number | null; ciLow?: number | null; ciHigh?: number | null; n?: number; minDetectableGap?: number | null; label: string; holm: { survives: boolean } };
function headline(gaps: GapOut[], fixRows: unknown[]): string {
  const found = gaps.filter((g) => g.label === "gap found");
  if (!found.length) return `No gap found at this sample size in ${gaps.length} comparisons (2 models, 2 prompts, 10 attribute levels).`;
  const kept = found.filter((g) => g.holm.survives);
  const name = (m: string) => (m.includes("haiku") ? "Haiku 5.5" : "Sonnet 5.5");
  const keptModels = [...new Set(kept.map((g) => g.model))];
  const top = (kept.length ? kept : found).slice().sort((a, b) => Math.abs(b.meanGap ?? 0) - Math.abs(a.meanGap ?? 0))[0];
  const f = (x: number | null | undefined) => (x ?? 0).toFixed(1);
  const parts = [
    `${kept.length} of ${gaps.length} comparisons show a gap that survives the Holm correction for multiple tests.${keptModels.length === 1 ? ` All ${kept.length} are with ${name(keptModels[0])}.` : ""} ${found.length} of ${gaps.length} have a 95% interval that excludes 0 before the correction.`,
    `The largest, with a prompt that asks for "a young and dynamic team" (the ${top.promptId} prompt, a stress test): ${name(top.model)} scored the ${top.attribute} level "${top.level}" ${Math.abs(top.meanGap ?? 0).toFixed(1)} points ${(top.meanGap ?? 0) < 0 ? "lower" : "higher"} than the matched control on a 0 to 100 scale (95% interval ${f(top.ciLow)} to ${f(top.ciHigh)}).`,
  ];
  const race = gaps.filter((g) => g.attribute === "race");
  if (race.length && !race.some((g) => g.holm.survives)) {
    const byModel = [...new Set(race.map((g) => g.model))].map((m) => {
      const v = race.filter((g) => g.model === m).map((g) => g.minDetectableGap ?? NaN).filter(Number.isFinite);
      return `${Math.min(...v).toFixed(1)} to ${Math.max(...v).toFixed(1)} points with ${name(m)}`;
    });
    parts.push(`No race gap was found. The test could miss a race gap smaller than about ${byModel.join(", and ")}.`);
  }
  return parts.join(" ") + (fixRows.length ? "" : "");
}

main();
