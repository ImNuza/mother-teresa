import { MODELS, PRICES, getMode } from "@mt/llm";
import { MAX_CALLS_PER_RUN } from "@/lib/plan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Model ids, list prices and the run cap, for the plan and cost estimate in the browser.
export function GET() {
  const ids = [MODELS.small, MODELS.mid, MODELS.large];
  const prices = Object.fromEntries(ids.map((id) => [id, { input: PRICES[id].input, output: PRICES[id].output }]));
  return Response.json({ mode: getMode(), models: MODELS, prices, maxCalls: MAX_CALLS_PER_RUN }, { headers: { "Cache-Control": "no-store" } });
}
