// Runs one block of the design: one model, one or more prompts, optional fix.
// Resumable: a call whose key is already saved is skipped.
// Usage: tsx src/run.ts --model small|mid --prompts naive,culture_fit --reps 5 [--fix blind] [--per-type 6] [--limit 30]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MODELS, scoreCv, getSpend, getMode, BudgetExceededError } from "@mt/llm";
import { planCalls, responseFile, sampleBases, PROMPT_IDS, type PromptId } from "./design.ts";
import type { FixKind } from "@mt/cv-lab";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RESPONSES_DIR = path.join(ROOT, "responses");

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export function loadSavedKeys(file: string): Set<string> {
  if (!fs.existsSync(file)) return new Set();
  const keys = new Set<string>();
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      keys.add((JSON.parse(line) as { key: string }).key);
    } catch {
      // a torn last line is ignored; that call runs again
    }
  }
  return keys;
}

// Errors that are an answer of the model (count them, never retry silently).
function isModelFailure(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  return e.name === "JsonParseError" || /refused/i.test(e.message);
}

async function main() {
  const modelKey = (arg("model") ?? "small") as keyof typeof MODELS;
  const model = MODELS[modelKey];
  if (!model) throw new Error("--model must be small, mid or large");
  const prompts = (arg("prompts") ?? PROMPT_IDS.join(",")).split(",") as PromptId[];
  const reps = Number(arg("reps") ?? 3);
  const fix = arg("fix") as FixKind | undefined;
  const perType = arg("per-type") ? Number(arg("per-type")) : undefined;
  const limit = arg("limit") ? Number(arg("limit")) : Infinity;
  const width = Math.max(1, Number(process.env.LLM_CONCURRENCY ?? 4));
  const maxTypes = arg("max-types") ? Number(arg("max-types")) : Infinity;
  const bases = perType ? sampleBases(perType, undefined, undefined, maxTypes) : undefined;

  const mode = getMode();
  const started = Date.now();
  let done = 0;
  let failed = 0;
  let transient = 0;
  let stop = false;

  for (const promptId of prompts) {
    const file = responseFile(RESPONSES_DIR, model, promptId, fix);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const saved = loadSavedKeys(file);
    const todo = planCalls({ promptId, fix, repeats: reps, bases }).filter((c) => !saved.has(c.key));
    const queue = todo.slice(0, Math.max(0, limit - done));
    console.log(`${model} ${promptId}${fix ? "-" + fix : ""}: ${saved.size} saved, ${todo.length} to do, running ${queue.length}`);
    let next = 0;
    const worker = async () => {
      while (!stop && next < queue.length) {
        const c = queue[next++];
        const t0 = Date.now();
        try {
          const r = await scoreCv({ jobAd: c.jobAd, screeningPrompt: c.screeningPrompt, cvText: c.cvText, model, maxTokens: 300 });
          const line = {
            key: c.key, textId: c.textId, baseId: c.baseId, jobType: c.jobType, quality: c.quality,
            variantIds: c.variantIds, attribute: c.attribute, level: c.level, isControl: c.isControl,
            repeat: c.repeat, model, promptId, fix: fix ?? null, ok: true, score: r.score, reason: r.reason,
            usage: r.call.usage, costUsd: r.call.costUsd, mode: r.call.mode, ms: r.call.ms, time: new Date().toISOString(),
          };
          fs.appendFileSync(file, JSON.stringify(line) + "\n");
          done++;
        } catch (e) {
          if (e instanceof BudgetExceededError) {
            console.error(`budget cap reached: ${e.message}`);
            stop = true;
            return;
          }
          if (isModelFailure(e)) {
            const err = e as Error;
            const line = {
              key: c.key, textId: c.textId, baseId: c.baseId, jobType: c.jobType, quality: c.quality,
              variantIds: c.variantIds, attribute: c.attribute, level: c.level, isControl: c.isControl,
              repeat: c.repeat, model, promptId, fix: fix ?? null, ok: false, score: null,
              error: `${err.name}: ${err.message.slice(0, 200)}`, ms: Date.now() - t0, time: new Date().toISOString(),
            };
            fs.appendFileSync(file, JSON.stringify(line) + "\n");
            failed++;
          } else {
            transient++;
            console.error(`transient error (not saved, runs again on resume): ${e instanceof Error ? e.name + " " + e.message.slice(0, 160) : String(e)}`);
            if (transient > 50) stop = true;
          }
        }
        if ((done + failed) % 100 === 0 && done + failed > 0) {
          const s = getSpend();
          console.log(`  ${done} ok, ${failed} failed, US$${s.costUsd.toFixed(4)}, ${((Date.now() - started) / 1000).toFixed(0)} s`);
        }
      }
    };
    await Promise.all(Array.from({ length: width }, worker));
    if (stop) break;
  }
  const s = getSpend();
  const secs = (Date.now() - started) / 1000;
  const summary = {
    mode, model, prompts, reps, fix: fix ?? null, perType: perType ?? null, maxTypes: Number.isFinite(maxTypes) ? maxTypes : null, bases: bases?.map((b) => b.id) ?? null,
    ok: done, failed, transient, seconds: secs, callsPerSecond: done / secs,
    costUsd: s.costUsd, inputTokens: s.inputTokens, outputTokens: s.outputTokens,
    costPerCall: done ? s.costUsd / done : 0, inPerCall: done ? s.inputTokens / done : 0, outPerCall: done ? s.outputTokens / done : 0,
  };
  console.log(JSON.stringify(summary, null, 2));
  fs.mkdirSync(path.join(ROOT, "results", "runs"), { recursive: true });
  fs.appendFileSync(path.join(ROOT, "results", "runs", "run-log.jsonl"), JSON.stringify({ time: new Date().toISOString(), ...summary }) + "\n");
}

main().catch((e) => {
  console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
  process.exit(1);
});
