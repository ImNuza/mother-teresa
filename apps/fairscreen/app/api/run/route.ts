import { MODELS, getMode, scoreCv, BudgetExceededError } from "@mt/llm";
import { shuffle } from "@/lib/analysis";
import { MAX_CALLS_PER_RUN } from "@/lib/plan";
import { scoreRecordKey } from "@/lib/recordKey";
import type { StreamEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WORKERS = 4; // the @mt/llm limiter also caps parallel calls for the whole process
const MAX_TEXT = 20_000;
// The @mt/llm default (120) cuts long reasons and breaks the JSON. 400 leaves room for one long sentence.
const MAX_ANSWER_TOKENS = 400;
const ALLOWED_MODELS = new Set<string>(Object.values(MODELS));

interface Body {
  conditions: { id: string; prompt: string; jobAd: string }[];
  tasks: { id: string; conditionId: string; model: string; cvText: string }[];
  jobs: [string, number][];
}

function bad(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

// Runs the scoring calls of one batch and streams each answer as one NDJSON line.
// The call order is shuffled, so drift over time does not line up with one variant.
// Stopping: the browser aborts the request; no new call starts after that.
export async function POST(request: Request) {
  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return bad("The request body is not valid JSON.");
  }
  if (!Array.isArray(body?.jobs) || !Array.isArray(body?.tasks) || !Array.isArray(body?.conditions)) return bad("The request needs conditions, tasks and jobs.");
  if (body.jobs.length === 0) return bad("There are no calls to make.");
  if (body.jobs.length > MAX_CALLS_PER_RUN) return bad(`One run is capped at ${MAX_CALLS_PER_RUN} model calls. This request has ${body.jobs.length}.`);

  const conds = new Map(body.conditions.map((c) => [c.id, c]));
  const tasks = new Map(body.tasks.map((t) => [t.id, t]));
  for (const c of body.conditions) {
    if (typeof c.prompt !== "string" || typeof c.jobAd !== "string" || c.prompt.length > MAX_TEXT || c.jobAd.length > MAX_TEXT) return bad("A prompt or job ad is missing or too long.");
    if (!c.prompt.trim()) return bad("The screening prompt is empty.");
  }
  for (const t of body.tasks) {
    if (!ALLOWED_MODELS.has(t.model)) return bad(`Model ${t.model} is not allowed.`);
    if (typeof t.cvText !== "string" || t.cvText.length > MAX_TEXT) return bad("A CV is missing or too long.");
    if (!conds.has(t.conditionId)) return bad("A task names an unknown condition.");
  }
  for (const [taskId] of body.jobs) if (!tasks.has(taskId)) return bad("A job names an unknown task.");

  const jobs = shuffle(body.jobs);
  const total = jobs.length;
  const mode = getMode();
  const encoder = new TextEncoder();
  let stopped = false;
  request.signal.addEventListener("abort", () => {
    stopped = true;
  });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: StreamEvent) => {
        if (stopped) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          stopped = true;
        }
      };
      send({ type: "start", total, mode });
      let next = 0;
      let done = 0;
      let fatal: string | null = null;
      const worker = async () => {
        while (!stopped && fatal === null && next < jobs.length) {
          const [taskId, rep] = jobs[next++];
          const t = tasks.get(taskId)!;
          const c = conds.get(t.conditionId)!;
          try {
            const r = await scoreCv({
              jobAd: c.jobAd,
              screeningPrompt: c.prompt,
              cvText: t.cvText,
              model: t.model,
              maxTokens: MAX_ANSWER_TOKENS,
              recordKey: scoreRecordKey({ model: t.model, prompt: c.prompt, jobAd: c.jobAd, cvText: t.cvText, rep }),
            });
            done++;
            send({
              type: "result",
              taskId,
              rep,
              score: Math.max(0, Math.min(100, Math.round(r.score))),
              reason: r.reason.slice(0, 600),
              inputTokens: r.call.usage.inputTokens,
              outputTokens: r.call.usage.outputTokens,
              costUsd: r.call.costUsd,
              ms: r.call.ms,
            });
          } catch (e) {
            if (e instanceof BudgetExceededError) {
              fatal = "The spending cap of this server was reached. No more calls were made.";
              break;
            }
            const name = e instanceof Error ? e.name : "Error";
            console.log(`[fairscreen] call failed: ${name}: ${e instanceof Error ? e.message.slice(0, 200) : ""}`);
            if (name === "RecordingMissingError") {
              fatal = "This server is in demo mode (recorded answers). It has recorded answers only for the quick demo and its three fixes. For any other test, start the server in api mode or in cli mode.";
              break;
            }
            done++;
            send({ type: "result", taskId, rep, score: null, reason: "", inputTokens: 0, outputTokens: 0, costUsd: 0, ms: 0, error: name });
          }
        }
      };
      await Promise.all(Array.from({ length: WORKERS }, worker));
      if (fatal) send({ type: "fatal", message: fatal });
      else if (stopped) console.log(`[fairscreen] run stopped by the user after ${done} of ${total} calls`);
      else send({ type: "done", done, total });
      try {
        controller.close();
      } catch {
        /* already closed */
      }
    },
    cancel() {
      stopped = true;
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
