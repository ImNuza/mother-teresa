// Live smoke test. Prints tokens, cost and mode only. Expected API spend: well under US$0.01.
// Run: pnpm --filter @mt/llm smoke
import { MODELS, callModel, getSpend, readDocument, scoreCv } from "../src/index.ts";
import { DEMO_SAMPLES as s } from "./demo-samples.ts";

process.env.LLM_BUDGET_USD ??= "0.10";

function line(name: string, r: { usage: { inputTokens: number; outputTokens: number }; costUsd: number; mode: string; model: string; ms: number }) {
  console.log(`${name.padEnd(22)} mode=${r.mode} model=${r.model} in=${r.usage.inputTokens} out=${r.usage.outputTokens} cost=US$${r.costUsd.toFixed(6)} ms=${r.ms}`);
}

async function step(name: string, fn: () => Promise<Parameters<typeof line>[1]>) {
  try {
    line(name, await fn());
  } catch (e) {
    console.log(`${name.padEnd(22)} FAILED: ${e instanceof Error ? e.message.slice(0, 200) : String(e)}`);
  }
}

await step("api small text", () => callModel({ task: "smoke", model: MODELS.small, prompt: "Reply with the word ok.", maxTokens: 16, mode: "api" }));
await step("api mid text", () => callModel({ task: "smoke", model: MODELS.mid, prompt: "Reply with the word ok.", maxTokens: 16, mode: "api" }));
await step("api scoreCv", async () => (await scoreCv({ ...s.scoreCv, mode: "api" })).call);
await step("cli small text", () => callModel({ task: "smoke", model: MODELS.small, prompt: "Reply with the word ok.", mode: "cli" }));
await step("cli image readDocument", async () => {
  const r = await readDocument(s.readDocument.image(), "bank", { model: MODELS.small, mode: "cli" });
  const ok = r.fields.creditAmount?.value === 1384.6 && r.fields.accountLast4?.value === "4821";
  console.log(`cli image read correct values: ${ok ? "yes" : "no"}`);
  return r.call;
});

const sp = getSpend();
console.log(`TOTAL api spend this process: calls=${sp.calls} in=${sp.inputTokens} out=${sp.outputTokens} cost=US$${sp.costUsd.toFixed(6)}`);
