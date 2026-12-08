// One real full run for the desk "Recorded run": all 40 sample workers, latest month,
// handwriting time card, clean style of the other documents. SAMPLE DATA.
// Run from apps/paytrail:  LLM_BUDGET_USD=1.10 pnpm exec tsx scripts/desk/run-batch.ts
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { getMode } from "@mt/llm";
import { deskDataDir } from "../../lib/desk/paths.ts";
import { RUN_MODELS, readBatch, workersCovered } from "../../lib/desk/pipeline.ts";
import { imageFor, sampleDocItems } from "../../lib/desk/sample.ts";
import type { RunData } from "../../lib/desk/types.ts";

const limit = Number(process.env.DESK_WORKERS ?? 40);
const { items, truth } = sampleDocItems(limit);
console.log(`mode ${getMode()}, ${items.length} documents, ${new Set(items.map((i) => i.workerId)).size} workers`);

const t0 = Date.now();
const out = await readBatch(
  items.map((it) => ({ ...it, load: () => { const { mediaType, base64 } = imageFor(it.id); return { mediaType, base64 }; } })),
  {
    onDoc: (d, done, tot) => {
      if (done % 10 === 0 || d.error) console.log(`${done}/${items.length} docs, ${tot.calls} calls, US$${tot.costUsd.toFixed(4)}${d.error ? `  error on ${d.id}: ${d.error}` : ""}`);
    },
  },
);

const covered = workersCovered(out.docs);
const okWorkers = new Set(
  [...new Set(out.docs.map((d) => d.workerId))].filter((w) => out.docs.filter((d) => d.workerId === w).every((d) => !d.error) && out.docs.filter((d) => d.workerId === w).length === items.filter((i) => i.workerId === w).length),
);
const run: RunData = {
  kind: "recorded",
  sample: true,
  date: new Date().toISOString(),
  models: RUN_MODELS,
  totals: out.totals,
  workersRequested: limit,
  workersCovered: okWorkers.size,
  stoppedEarly: out.stoppedEarly,
  stopReason: out.stopReason,
  note: `Real calls through @mt/llm in ${getMode()} mode. ${okWorkers.size} of ${limit} workers fully read (${covered} with no read error). Took ${Math.round((Date.now() - t0) / 1000)} s.`,
  docs: out.docs.sort((a, b) => a.id.localeCompare(b.id)),
  truth: truth.filter((t) => okWorkers.has(t.workerId)),
};
mkdirSync(deskDataDir(), { recursive: true });
const file = join(deskDataDir(), "recorded-run.json");
writeFileSync(file, JSON.stringify(run));
console.log(`saved ${file}`);
console.log(`workers ${okWorkers.size}/${limit}, calls ${out.totals.calls}, cost US$${out.totals.costUsd.toFixed(4)}, stopped early: ${out.stoppedEarly} ${out.stopReason ?? ""}`);
