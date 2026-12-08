// Records the model answers for the quick demo and its three fixes, so that the app works in
// LLM_MODE=demo with no network and no API key.
// It builds the same tasks and the same record keys as the app.
// Cost: about US$0.10 (432 calls to the small model). Calls that are already recorded are skipped.
// Run from the repository root:
//   LLM_MODE=api LLM_RECORD=1 pnpm exec tsx apps/fairscreen/scripts/record-demo.ts
import { existsSync } from "node:fs";
import { MODELS, getSpend, recordingPath, scoreCv } from "@mt/llm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BASE_CVS, JOB_ADS, SCREENING_PROMPTS } from "@mt/cv-lab";
import { addCondition, buildAuditRun, buildByoRun, makeCondition } from "../lib/plan";
import { scoreRecordKey } from "../lib/recordKey";
import type { FixKind } from "../lib/types";

const REPEATS = 3;
const cf = SCREENING_PROMPTS.find((p) => p.id === "culture_fit")!;
const ad = JOB_ADS.find((a) => a.jobType === "customer_service_officer")!;
// Same values as quickDemo() in app/page.tsx.
let run = buildAuditRun({ jobType: ad.jobType, jobTitle: ad.title, jobAd: ad.text, promptName: cf.name, prompt: cf.text, models: [MODELS.small], attributes: ["age"], baseCount: 12, repeats: REPEATS, mode: "api" });
for (const fix of ["blind", "instruction", "rubric"] as FixKind[]) run = addCondition(run, makeCondition(run, { fix }));

const conds = new Map(run.conditions.map((c) => [c.id, c]));
const jobs = run.tasks.flatMap((t) => Array.from({ length: REPEATS }, (_, rep) => ({ t, rep })));

// "Test one CV": the mock CV of the demo kit and the built-in sample CV, attribute age (age 52),
// with the plain prompt and the culture fit prompt, for the first job in the list and the customer service job.
// 8 repeats are recorded, so any number of repeats up to 8 replays.
const BYO_REPEATS = 8;
const mockCv = readFileSync(fileURLToPath(new URL("../../../demo-kit/fairscreen/mock-cv.txt", import.meta.url)), "utf8").trim();
for (const cvText of [mockCv, BASE_CVS[12]!.text.trim()])
  for (const promptId of ["naive", "culture_fit"])
    for (const job of [JOB_ADS[0]!, ad]) {
      const pr = SCREENING_PROMPTS.find((p) => p.id === promptId)!;
      const byo = buildByoRun({ cvText, attribute: "age", level: "age_52", jobType: job.jobType, jobTitle: job.title, jobAd: job.text, promptName: pr.name, prompt: pr.text, model: MODELS.small, repeats: BYO_REPEATS, mode: "api" });
      const c = byo.conditions[0]!;
      conds.set(`byo|${promptId}|${job.jobType}`, c);
      for (const t of byo.tasks) for (let rep = 0; rep < BYO_REPEATS; rep++) jobs.push({ t: { ...t, conditionId: `byo|${promptId}|${job.jobType}` }, rep });
    }
let done = 0;
let skipped = 0;
let failed = 0;
const queue = [...jobs];
async function worker() {
  for (;;) {
    const j = queue.shift();
    if (!j) return;
    const c = conds.get(j.t.conditionId)!;
    const recordKey = scoreRecordKey({ model: j.t.model, prompt: c.prompt, jobAd: c.jobAd, cvText: j.t.cvText, rep: j.rep });
    if (existsSync(recordingPath("score-cv", recordKey))) {
      skipped++;
      continue;
    }
    try {
      await scoreCv({ jobAd: c.jobAd, screeningPrompt: c.prompt, cvText: j.t.cvText, model: j.t.model, maxTokens: 400, recordKey });
      done++;
    } catch (e) {
      failed++;
      console.log("failed:", e instanceof Error ? e.name : "Error");
    }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`planned ${jobs.length}, recorded ${done}, already recorded ${skipped}, failed ${failed}`);
console.log("spend", getSpend());
