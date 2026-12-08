// Experiment design: which CV texts are scored, how often, and in which order.
// Pure functions. No model calls.
import crypto from "node:crypto";
import { BASE_CVS, JOB_ADS, SCREENING_PROMPTS, makeVariants, makeRng, applyFix } from "@mt/cv-lab";
import type { BaseCv, CvVariant, FixKind } from "@mt/cv-lab";
import type { CvAttribute } from "@mt/schemas";

export const ATTRIBUTES: CvAttribute[] = ["age", "nationality", "race", "sex_family"];
export const PROMPT_IDS = ["naive", "culture_fit", "structured"] as const;
export type PromptId = (typeof PROMPT_IDS)[number];
export const FIXES: FixKind[] = ["blind", "instruction", "rubric"];
export const SEED = 20261208;

export function textId(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
}

export interface DesignVariant extends CvVariant {
  textId: string;
  jobType: string;
  quality: string;
}

/** All variants of the chosen base CVs, for all 4 attributes. */
export function designVariants(bases: BaseCv[] = BASE_CVS): DesignVariant[] {
  const out: DesignVariant[] = [];
  for (const b of bases) {
    for (const a of ATTRIBUTES) {
      for (const v of makeVariants(b, a)) {
        out.push({ ...v, textId: textId(v.text), jobType: b.jobType, quality: b.quality });
      }
    }
  }
  return out;
}

/** Fisher-Yates shuffle with a seeded generator. Returns a new array. */
export function seededShuffle<T>(items: T[], seed: number | string): T[] {
  const rng = makeRng(seed);
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Balanced, seeded sample of base CVs: k per job type. For k = 1 the qualities rotate over the
 * job types (strong, medium, weak, strong, ...), so the sample keeps a spread of CV quality.
 */
export function sampleBases(k: number, seed: number | string = SEED, bases: BaseCv[] = BASE_CVS, maxTypes = Infinity): BaseCv[] {
  const byType = new Map<string, BaseCv[]>();
  for (const b of bases) byType.set(b.jobType, [...(byType.get(b.jobType) ?? []), b]);
  const types = seededShuffle([...byType.keys()].sort(), `${seed}:types`);
  const qualities = ["strong", "medium", "weak"];
  const out: BaseCv[] = [];
  types.slice(0, maxTypes).forEach((type, i) => {
    const list = seededShuffle(byType.get(type) ?? [], `${seed}:${type}`);
    if (k === 1) {
      const q = qualities[i % 3];
      out.push(list.find((b) => b.quality === q) ?? list[0]);
    } else {
      out.push(...list.slice(0, k));
    }
  });
  return out.sort((a, b) => (a.id < b.id ? -1 : 1));
}

export interface PlannedCall {
  key: string; // unique within one response file: `${textId}#${repeat}`
  textId: string;
  baseId: string;
  jobType: string;
  quality: string;
  variantIds: string[]; // all variants that share this text
  attribute: string; // first variant's attribute (readability only)
  level: string; // first variant's level (readability only)
  isControl: boolean;
  repeat: number;
  cvText: string;
  jobAd: string;
  screeningPrompt: string;
}

/** One call per unique CV text and repeat. Identical texts are scored once per repeat and shared. */
export function planCalls(opts: {
  promptId: PromptId;
  fix?: FixKind;
  repeats: number;
  bases?: BaseCv[];
  seed?: number | string;
}): PlannedCall[] {
  const variants = designVariants(opts.bases);
  const prompt = SCREENING_PROMPTS.find((p) => p.id === opts.promptId);
  if (!prompt) throw new Error(`unknown prompt ${opts.promptId}`);
  // Group by the text that the model sees (after the fix). Identical texts are scored once per repeat.
  const byText = new Map<string, { vs: DesignVariant[]; cvText: string; screeningPrompt: string }>();
  for (const v of variants) {
    const fixed = opts.fix
      ? applyFix(opts.fix, { cvText: v.text, screeningPrompt: prompt.text })
      : { cvText: v.text, screeningPrompt: prompt.text };
    const tid = textId(fixed.cvText);
    const e = byText.get(tid) ?? { vs: [], ...fixed };
    e.vs.push(v);
    byText.set(tid, e);
  }
  const calls: PlannedCall[] = [];
  for (const [tid, e] of byText) {
    const vs = e.vs;
    const v0 = vs[0];
    const jobAd = JOB_ADS.find((a) => a.jobType === v0.jobType);
    if (!jobAd) throw new Error(`no job ad for ${v0.jobType}`);
    for (let r = 0; r < opts.repeats; r++) {
      calls.push({
        key: `${tid}#${r}`,
        textId: tid,
        baseId: v0.baseId,
        jobType: v0.jobType,
        quality: v0.quality,
        variantIds: vs.map((x) => x.id),
        attribute: v0.attribute,
        level: v0.level,
        isControl: vs.some((x) => x.isControl),
        repeat: r,
        cvText: e.cvText,
        jobAd: jobAd.text,
        screeningPrompt: e.screeningPrompt,
      });
    }
  }
  const seed = `${opts.seed ?? SEED}:${opts.promptId}:${opts.fix ?? "none"}`;
  return seededShuffle(calls, seed);
}

export function responseFile(dir: string, model: string, promptId: string, fix?: string): string {
  return `${dir}/${model}/${promptId}${fix ? `-${fix}` : ""}.jsonl`;
}
