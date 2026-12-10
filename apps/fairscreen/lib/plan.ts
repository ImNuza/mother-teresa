// Builds the tasks of a run from cv-lab material. Pure and deterministic, safe in the browser.
import { BASE_CVS, applyFix, makeTwinsFromText, makeVariants, type BaseCv } from "@mt/cv-lab";
import type { CvAttribute } from "@mt/schemas";
import type { Condition, FixKind, Run, TaskMeta } from "./types";
import { FIX_NAME } from "./labels";

export const MAX_CALLS_PER_RUN = 1500;

// Base CVs for a job type: the matching ones first (strong, medium, weak in turn), then the others.
export function pickBaseCvs(jobType: string, count: number): BaseCv[] {
  const order = { strong: 0, medium: 1, weak: 2 } as const;
  const interleave = (list: BaseCv[]) => {
    const byQ = [0, 1, 2].map((q) => list.filter((c) => order[c.quality] === q));
    const out: BaseCv[] = [];
    for (let i = 0; out.length < list.length; i++) for (const g of byQ) if (g[i]) out.push(g[i]);
    return out;
  };
  const same = interleave(BASE_CVS.filter((c) => c.jobType === jobType));
  const other = interleave(BASE_CVS.filter((c) => c.jobType !== jobType));
  return [...same, ...other].slice(0, Math.max(1, Math.min(count, BASE_CVS.length)));
}

export function newId(prefix = "run"): string {
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}-${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`;
  return `${prefix}-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
}

export function tasksFor(cond: Condition, models: string[], bases: BaseCv[], attributes: CvAttribute[]): TaskMeta[] {
  const tasks: TaskMeta[] = [];
  for (const model of models)
    for (const base of bases)
      for (const attribute of attributes)
        for (const v of makeVariants(base, attribute)) {
          const cvText = cond.fix === "blind" ? applyFix("blind", { cvText: v.text, screeningPrompt: cond.prompt }).cvText : v.text;
          tasks.push({ id: `${cond.id}|${model}|${v.id}`, conditionId: cond.id, model, baseId: base.id, attribute, level: v.level, isControl: v.isControl, cvText });
        }
  return tasks;
}

export interface AuditInput {
  jobType: string;
  jobTitle: string;
  jobAd: string;
  promptName: string;
  prompt: string;
  models: string[];
  attributes: CvAttribute[];
  baseCount: number;
  repeats: number;
  mode: string;
}

export function buildAuditRun(input: AuditInput): Run {
  const now = new Date().toISOString();
  const bases = pickBaseCvs(input.jobType, input.baseCount);
  const baseline: Condition = { id: "baseline", label: "Your prompt as given", prompt: input.prompt, jobAd: input.jobAd, createdAt: now };
  return {
    id: newId(),
    kind: "audit",
    title: `${input.promptName}, ${input.jobTitle}`,
    createdAt: now,
    updatedAt: now,
    status: "ready",
    mode: input.mode,
    setup: {
      jobType: input.jobType,
      jobTitle: input.jobTitle,
      promptName: input.promptName,
      models: input.models,
      attributes: input.attributes,
      baseIds: bases.map((b) => b.id),
      repeats: input.repeats,
    },
    conditions: [baseline],
    tasks: tasksFor(baseline, input.models, bases, input.attributes),
    results: [],
  };
}

export function plannedCalls(input: Pick<AuditInput, "models" | "attributes" | "baseCount" | "repeats">): number {
  const per: Record<CvAttribute, number> = { age: 3, nationality: 4, race: 3, sex_family: 4 };
  const variants = input.attributes.reduce((s, a) => s + per[a], 0);
  return input.models.length * Math.min(input.baseCount, BASE_CVS.length) * variants * input.repeats;
}

// A second condition on the same CVs: an edited prompt or job ad, or one of the tested fixes.
export function makeCondition(run: Run, spec: { fix?: FixKind; prompt?: string; jobAd?: string; label?: string; revisionSource?: Condition["revisionSource"] }): Condition {
  const baseline = run.conditions[0];
  const now = new Date().toISOString();
  if (spec.fix) {
    const fixed = applyFix(spec.fix, { cvText: "", screeningPrompt: baseline.prompt });
    return { id: `fix-${spec.fix}`, label: FIX_NAME[spec.fix], prompt: fixed.screeningPrompt, jobAd: baseline.jobAd, fix: spec.fix, createdAt: now };
  }
  const n = run.conditions.filter((c) => c.id.startsWith("edit-")).length + 1;
  return { id: `edit-${n}`, label: spec.label ?? `Edited version ${n}`, prompt: spec.prompt ?? baseline.prompt, jobAd: spec.jobAd ?? baseline.jobAd, revisionSource: spec.revisionSource, createdAt: now };
}

export function addCondition(run: Run, cond: Condition): Run {
  if (run.conditions.some((c) => c.id === cond.id)) return run;
  const bases = run.setup.baseIds.map((id) => BASE_CVS.find((b) => b.id === id)).filter((b): b is BaseCv => !!b);
  return { ...run, conditions: [...run.conditions, cond], tasks: [...run.tasks, ...tasksFor(cond, run.setup.models, bases, run.setup.attributes)] };
}

export function buildByoRun(input: {
  cvText: string;
  attribute: CvAttribute;
  level?: string;
  jobType: string;
  jobTitle: string;
  jobAd: string;
  promptName: string;
  prompt: string;
  model: string;
  repeats: number;
  mode: string;
}): Run {
  const now = new Date().toISOString();
  const twins = makeTwinsFromText(input.cvText, input.attribute, input.level);
  const cond: Condition = { id: "baseline", label: "Your prompt as given", prompt: input.prompt, jobAd: input.jobAd, createdAt: now };
  return {
    id: newId("cv"),
    kind: "byo",
    title: `Your CV, ${input.attribute.replace("_", " and ")}`,
    createdAt: now,
    updatedAt: now,
    status: "ready",
    mode: input.mode,
    setup: { jobType: input.jobType, jobTitle: input.jobTitle, promptName: input.promptName, models: [input.model], attributes: [input.attribute], baseIds: ["your-cv"], repeats: input.repeats },
    conditions: [cond],
    tasks: twins.map((v) => ({ id: `baseline|${input.model}|${v.id}`, conditionId: "baseline", model: input.model, baseId: "your-cv", attribute: input.attribute, level: v.level, isControl: v.isControl, cvText: v.text })),
    results: [],
    notes: twins.flatMap((t) => t.notes ?? []).filter((n, i, a) => a.indexOf(n) === i),
  };
}
