// Server only. Reads a batch of documents through @mt/llm. Used by /api/desk/run and scripts/desk/run-batch.ts.
import { BudgetExceededError, MODELS, classifyPayLines, readDocument, type CallMeta, type ImageInput, type LlmMode } from "@mt/llm";
import type { CallSum, DocItem, DocResult, RunData } from "./types.ts";

// Clean typed documents go to the small model; the handwritten time card goes to the mid model.
// The time card and the payslip also get a second, independent reading by the small model (agreement gate).
export const RUN_MODELS: RunData["models"] = {
  primary: MODELS.small,
  timecard: MODELS.mid,
  second: MODELS.small,
  classify: MODELS.small,
};

const add = (s: CallSum, c: CallMeta) => {
  s.calls++;
  s.costUsd += c.costUsd;
  s.inputTokens += c.usage.inputTokens;
  s.outputTokens += c.usage.outputTokens;
};

export interface PipelineHooks {
  signal?: AbortSignal;
  mode?: LlmMode;
  onDoc?: (d: DocResult, done: number, totals: CallSum) => void;
}

export async function readBatch(
  items: (DocItem & { load: () => ImageInput })[],
  hooks: PipelineHooks = {},
): Promise<{ docs: DocResult[]; totals: CallSum; stoppedEarly: boolean; stopReason?: string }> {
  const totals: CallSum = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
  const docs: DocResult[] = [];
  let stop: string | undefined;
  let done = 0;

  const one = async (item: DocItem & { load: () => ImageInput }) => {
    if (stop || hooks.signal?.aborted) {
      stop ??= "stopped by the officer";
      return;
    }
    const calls: CallSum = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
    const { load, ...meta } = item;
    const res: DocResult = { ...meta, model: "", fields: {}, calls };
    try {
      const image = load();
      const model = item.docType === "timecard" ? RUN_MODELS.timecard : RUN_MODELS.primary;
      const wantSecond = item.docType === "timecard" || item.docType === "payslip";
      const [p, s] = await Promise.all([
        readDocument(image, item.docType, { model, mode: hooks.mode }),
        wantSecond ? readDocument(image, item.docType, { model: RUN_MODELS.second, mode: hooks.mode }).catch((e: unknown) => (e instanceof BudgetExceededError ? Promise.reject(e) : null)) : Promise.resolve(null),
      ]);
      add(calls, p.call);
      add(totals, p.call);
      res.model = p.call.model;
      res.fields = p.fields;
      if (p.lines) res.lines = p.lines;
      if (p.days) res.days = p.days;
      if (s) {
        add(calls, s.call);
        add(totals, s.call);
        res.second = { model: s.call.model, fields: s.fields };
      }
      if (item.docType === "payslip" && p.lines && p.lines.length) {
        if (hooks.signal?.aborted) throw new Error("stopped by the officer");
        const c = await classifyPayLines(p.lines, { model: RUN_MODELS.classify, mode: hooks.mode });
        add(calls, c.call);
        add(totals, c.call);
        res.classified = c.lines;
      }
    } catch (e) {
      if (e instanceof BudgetExceededError) stop = "the budget cap (LLM_BUDGET_USD) was reached";
      res.error = e instanceof Error ? e.message.slice(0, 200) : "read failed";
    }
    docs.push(res);
    done++;
    hooks.onDoc?.(res, done, { ...totals });
  };

  // Worker by worker, so a stop leaves whole workers. Inside a worker, documents run in parallel (the limiter caps calls).
  const byWorker = new Map<string, (DocItem & { load: () => ImageInput })[]>();
  for (const it of items) byWorker.set(it.workerId, [...(byWorker.get(it.workerId) ?? []), it]);
  const groups = [...byWorker.values()];
  // Two workers at a time keeps the limiter busy.
  for (let i = 0; i < groups.length; i += 2) {
    if (stop || hooks.signal?.aborted) break;
    await Promise.all(groups.slice(i, i + 2).flat().map(one));
  }
  if (!stop && hooks.signal?.aborted) stop = "stopped by the officer";
  return { docs, totals, stoppedEarly: Boolean(stop), stopReason: stop };
}

// Workers whose every requested document was read without error.
export function workersCovered(docs: DocResult[]): number {
  const by = new Map<string, boolean>();
  for (const d of docs) by.set(d.workerId, (by.get(d.workerId) ?? true) && !d.error);
  return [...by.values()].filter(Boolean).length;
}
