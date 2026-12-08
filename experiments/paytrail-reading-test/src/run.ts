// Reading test runner. Reads each reading-test document with readDocument (the app's own code path)
// and saves every response as a file. Resumable: a response file that exists is skipped.
//
// Usage:
//   LLM_CONCURRENCY=4 pnpm --filter @mt/paytrail-reading-test run [--models mid,small] [--readings 2] [--small-readings 2] [--pilot] [--budget 2.5]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODELS, readDocument, getMode, getSpend, BudgetExceededError } from "@mt/llm";
import { loadManifest, OUT_DIR, type SampleDocTruth } from "@mt/sample-docs";
import type { DocType } from "@mt/schemas";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXP_DIR = path.join(HERE, "..");
export const RESPONSES_DIR = path.join(EXP_DIR, "responses");

export type ModelKey = "mid" | "small";

export interface SavedResponse {
  docId: string;
  docType: DocType;
  modelKey: ModelKey;
  model: string;
  reading: number;
  fields: Record<string, { value: string | number | null; confidence: number }>;
  lines?: unknown[];
  days?: unknown[];
  usage: { inputTokens: number; outputTokens: number };
  costUsd: number;
  mode: string;
  ms: number;
  time: string;
}

export function responseFile(modelKey: ModelKey, docId: string, reading: number): string {
  return path.join(RESPONSES_DIR, modelKey, `${docId}-r${reading}.json`);
}

export function readingTestDocs(): SampleDocTruth[] {
  return loadManifest()
    .filter((d) => d.inReadingTest)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Sum of the cost of all saved responses (the spend of earlier runs). */
export function savedSpend(): { calls: number; costUsd: number } {
  let calls = 0;
  let costUsd = 0;
  for (const key of ["mid", "small"]) {
    const dir = path.join(RESPONSES_DIR, key);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      const r = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as SavedResponse;
      calls++;
      costUsd += r.costUsd;
    }
  }
  return { calls, costUsd };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const budget = Number(arg("budget") ?? process.env.EXPERIMENT_BUDGET_USD ?? 2.5);
  const models = (arg("models") ?? "mid,small").split(",") as ModelKey[];
  const midReadings = Number(arg("readings") ?? 2);
  const smallReadings = Number(arg("small-readings") ?? 2);
  const pilot = process.argv.includes("--pilot");

  let docs = readingTestDocs();
  if (pilot) {
    // One document of each type, from the calibration split, mixed styles.
    const picks: SampleDocTruth[] = [];
    const styles = ["clean", "handwriting", "blurred", "lowlight"];
    (["ipa", "payslip", "timecard", "bank"] as DocType[]).forEach((t, i) => {
      const d = docs.find((x) => x.docType === t && x.split === "calibration" && x.style === styles[i]);
      if (d) picks.push(d);
    });
    docs = picks;
  }

  const before = savedSpend();
  const remaining = budget - before.costUsd;
  console.log(`mode ${getMode()}; saved responses ${before.calls}; spent so far US$${before.costUsd.toFixed(4)}; remaining US$${remaining.toFixed(4)}`);
  if (remaining <= 0) {
    console.log("Budget used up. Nothing to do.");
    return;
  }
  // @mt/llm reads LLM_BUDGET_USD at call time and caps this process.
  process.env.LLM_BUDGET_USD = String(remaining);

  const jobs: { doc: SampleDocTruth; modelKey: ModelKey; reading: number }[] = [];
  for (const modelKey of models) {
    const n = modelKey === "mid" ? midReadings : smallReadings;
    for (let r = 1; r <= n; r++) for (const doc of docs) jobs.push({ doc, modelKey, reading: r });
  }
  const todo = jobs.filter((j) => !fs.existsSync(responseFile(j.modelKey, j.doc.id, j.reading)));
  console.log(`jobs ${jobs.length}; to do ${todo.length}`);

  let done = 0;
  let failed = 0;
  let stop = false;
  const errorsFile = path.join(RESPONSES_DIR, "errors.jsonl");
  await Promise.all(
    todo.map(async (j) => {
      if (stop) return;
      const file = responseFile(j.modelKey, j.doc.id, j.reading);
      const imgPath = path.join(OUT_DIR, j.doc.file);
      const base64 = fs.readFileSync(imgPath).toString("base64");
      const mediaType = imgPath.endsWith(".png") ? "image/png" : "image/jpeg";
      try {
        const out = await readDocument({ mediaType, base64 }, j.doc.docType, { model: MODELS[j.modelKey] });
        const saved: SavedResponse = {
          docId: j.doc.id,
          docType: j.doc.docType,
          modelKey: j.modelKey,
          model: out.call.model,
          reading: j.reading,
          fields: out.fields,
          lines: out.lines,
          days: out.days,
          usage: out.call.usage,
          costUsd: out.call.costUsd,
          mode: out.call.mode,
          ms: out.call.ms,
          time: new Date().toISOString(),
        };
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(saved, null, 2) + "\n");
        done++;
        if (done % 10 === 0) console.log(`done ${done}/${todo.length}; spend this run US$${getSpend().costUsd.toFixed(4)}`);
      } catch (e) {
        failed++;
        const name = e instanceof Error ? e.name : "Error";
        const msg = e instanceof Error ? e.message.slice(0, 300) : String(e);
        fs.mkdirSync(RESPONSES_DIR, { recursive: true });
        fs.appendFileSync(errorsFile, JSON.stringify({ time: new Date().toISOString(), docId: j.doc.id, modelKey: j.modelKey, reading: j.reading, mode: getMode(), error: name, message: msg }) + "\n");
        if (e instanceof BudgetExceededError) stop = true;
        console.log(`FAILED ${j.modelKey} ${j.doc.id} r${j.reading}: ${name}: ${msg}`);
      }
    }),
  );
  const s = getSpend();
  const after = savedSpend();
  console.log(`this run: calls ${s.calls}, US$${s.costUsd.toFixed(4)}, saved ${done}, failed ${failed}`);
  console.log(`all saved responses: ${after.calls}, US$${after.costUsd.toFixed(4)}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
    process.exit(1);
  });
}
