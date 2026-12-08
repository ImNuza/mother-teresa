import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import type { LlmMode } from "@mt/schemas";
import { findRepoRoot, loadApiKey } from "./env.ts";
import { JsonParseError, parseAndValidate } from "./json.ts";
import { Limiter, withRetry } from "./limiter.ts";
import { MODELS, costUsd } from "./models.ts";

export type { LlmMode };

export const ANTHROPIC_BASE_URL = "https://api.anthropic.com";

export interface ImageInput {
  mediaType: "image/png" | "image/jpeg";
  base64: string;
}

export interface CallRequest {
  task: string;
  model: string;
  system?: string;
  prompt: string;
  images?: ImageInput[];
  jsonSchema?: object;
  maxTokens?: number;
  temperature?: number;
  mode?: LlmMode;
  recordKey?: string;
}

export interface CallResult {
  text: string;
  json?: unknown;
  usage: { inputTokens: number; outputTokens: number };
  costUsd: number;
  mode: LlmMode;
  model: string;
  ms: number;
}

/** Call metadata attached to task function results. */
export type CallMeta = Omit<CallResult, "text" | "json">;

export class BudgetExceededError extends Error {
  constructor(spent: number, cap: number) {
    super(`LLM_BUDGET_USD cap reached: spent US$${spent.toFixed(4)} of US$${cap.toFixed(2)} in this process`);
    this.name = "BudgetExceededError";
  }
}

export class RecordingMissingError extends Error {
  constructor(file: string) {
    super(`demo mode: no recording at ${file}. Run the same call once with LLM_RECORD=1 in api or cli mode.`);
    this.name = "RecordingMissingError";
  }
}

// ---------- mode, spend, limiter ----------

export function getMode(): LlmMode {
  const m = (process.env.LLM_MODE ?? "api").trim().toLowerCase();
  if (m === "api" || m === "cli" || m === "demo") return m;
  throw new Error(`LLM_MODE must be api, cli or demo (got "${m}")`);
}

const spend = { calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };

export function getSpend(): { calls: number; inputTokens: number; outputTokens: number; costUsd: number } {
  return { ...spend };
}

/** Test helper. */
export function resetSpend(): void {
  spend.calls = 0;
  spend.inputTokens = 0;
  spend.outputTokens = 0;
  spend.costUsd = 0;
}

function budgetCap(): number | undefined {
  const raw = process.env.LLM_BUDGET_USD;
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

let limiter: Limiter | undefined;
function getLimiter(): Limiter {
  if (!limiter) {
    const n = Number(process.env.LLM_CONCURRENCY ?? 4);
    limiter = new Limiter(Number.isFinite(n) && n >= 1 ? Math.floor(n) : 4);
  }
  return limiter;
}

// ---------- recordings and call log ----------

export function recordingsDir(): string {
  return path.join(findRepoRoot(), "packages", "llm", "recordings");
}

export function defaultRecordKey(req: Pick<CallRequest, "model" | "system" | "prompt" | "images">): string {
  const h = crypto.createHash("sha256");
  h.update(req.model);
  h.update("\u0000");
  h.update(req.system ?? "");
  h.update("\u0000");
  h.update(req.prompt);
  for (const img of req.images ?? []) {
    h.update("\u0000");
    h.update(img.mediaType);
    h.update(img.base64);
  }
  return h.digest("hex").slice(0, 20);
}

function safeName(s: string): string {
  return s.replace(/[^A-Za-z0-9._-]/g, "_");
}

export function recordingPath(task: string, key: string): string {
  return path.join(recordingsDir(), safeName(task), `${safeName(key)}.json`);
}

interface Recording {
  task: string;
  model: string;
  text: string;
  json?: unknown;
  usage: { inputTokens: number; outputTokens: number };
  recordedMode: LlmMode;
  recordedAt: string;
}

function logCall(entry: Record<string, unknown>): void {
  try {
    const dir = path.join(findRepoRoot(), ".calls");
    fs.mkdirSync(/*turbopackIgnore: true*/ dir, { recursive: true });
    fs.appendFileSync(/*turbopackIgnore: true*/ path.join(dir, "calls.jsonl"), JSON.stringify(entry) + "\n");
  } catch {
    // The log must never break a call.
  }
}

// ---------- providers ----------

interface RawAnswer {
  text: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  extra?: Record<string, unknown>;
}

let client: Anthropic | undefined;
function getClient(): Anthropic {
  if (client) return client;
  const apiKey = loadApiKey();
  if (!apiKey) throw new Error("api mode: ANTHROPIC_API_KEY is missing in the .env file at the repository root");
  // baseURL is fixed; the explicit apiKey stops the SDK from reading other credentials from the environment.
  client = new Anthropic({ apiKey, baseURL: ANTHROPIC_BASE_URL, maxRetries: 0 });
  return client;
}

/** Thinking and effort settings that keep short structured answers cheap on each model. */
function reasoningParams(model: string): Record<string, unknown> {
  if (model.startsWith("claude-haiku-5")) return { thinking: { type: "disabled" }, output_config: { effort: "low" } };
  if (model === "claude-sonnet-5-5") return { thinking: { type: "between_tools" }, output_config: { effort: "low" } };
  if (model.startsWith("claude-opus-5") || model.startsWith("claude-fable")) return { output_config: { effort: "low" } };
  return {};
}

async function callApi(req: CallRequest): Promise<RawAnswer> {
  const content: Anthropic.ContentBlockParam[] = [];
  for (const img of req.images ?? []) {
    content.push({ type: "image", source: { type: "base64", media_type: img.mediaType, data: img.base64 } });
  }
  content.push({ type: "text", text: req.prompt });
  const extra = reasoningParams(req.model);
  const outputConfig: Record<string, unknown> = { ...((extra.output_config as object) ?? {}) };
  if (req.jsonSchema) outputConfig.format = { type: "json_schema", schema: req.jsonSchema };
  const params: Record<string, unknown> = {
    model: req.model,
    max_tokens: req.maxTokens ?? 2048,
    messages: [{ role: "user", content }],
    ...extra,
  };
  if (Object.keys(outputConfig).length) params.output_config = outputConfig;
  if (req.system) params.system = req.system;
  // 1 is the API default. Current models reject other values with a 400; older models accept them.
  if (req.temperature !== undefined && req.temperature !== 1) params.temperature = req.temperature;

  const msg = (await getClient().messages.create(
    params as unknown as Anthropic.MessageCreateParamsNonStreaming,
  )) as Anthropic.Message;
  if (msg.stop_reason === "refusal") throw new Error(`model refused the request (task ${req.task})`);
  const text = msg.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const u = msg.usage;
  const inputTokens = u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
  return {
    text,
    inputTokens,
    outputTokens: u.output_tokens,
    costUsd: costUsd(req.model, inputTokens, u.output_tokens),
    extra: { stopReason: msg.stop_reason },
  };
}

/** Environment for the `claude` child: no API key and no base URL, so it uses the subscription login. */
export function cliChildEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...base };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_API_KEY_PAID;
  delete env.ANTHROPIC_BASE_URL;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

async function callCli(req: CallRequest): Promise<RawAnswer> {
  const tmp = fs.mkdtempSync(/*turbopackIgnore: true*/ path.join(os.tmpdir(), "mt-llm-cli-"));
  try {
    let prompt = req.prompt;
    const args = [
      "-p",
      "--output-format",
      "json",
      "--model",
      req.model,
      "--no-session-persistence",
      "--strict-mcp-config",
      "--setting-sources",
      "",
    ];
    if (req.images?.length) {
      const files = req.images.map((img, i) => {
        const f = path.join(tmp, `image-${i + 1}.${img.mediaType === "image/png" ? "png" : "jpg"}`);
        fs.writeFileSync(/*turbopackIgnore: true*/ f, Buffer.from(img.base64, "base64"));
        return f;
      });
      prompt =
        `First use the Read tool to look at ${files.length === 1 ? "this image file" : "these image files"}: ` +
        files.join(", ") +
        ". Then answer the task below. Do not use any other tool.\n\n" +
        prompt;
      args.push("--tools", "Read", "--allowedTools", "Read");
    } else {
      args.push("--tools", "");
    }
    if (req.jsonSchema) {
      prompt +=
        "\n\nReturn ONLY one JSON value that follows this JSON Schema. No prose, no code fence.\n" +
        JSON.stringify(req.jsonSchema);
    }
    args.push("--system-prompt", req.system ?? "You are a careful assistant. Answer the task exactly.");

    const out = await new Promise<string>((resolve, reject) => {
      const child = spawn("claude", args, { cwd: tmp, env: cliChildEnv(), stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => child.kill("SIGTERM"), 180_000);
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("error", (e) => {
        clearTimeout(timer);
        reject(new Error(`cli mode: cannot start "claude" (${e.message})`));
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(stdout);
        else reject(new Error(`cli mode: claude exited with code ${code}: ${stderr.slice(0, 300) || stdout.slice(0, 300)}`));
      });
      child.stdin.end(prompt);
    });

    const parsed = JSON.parse(out) as {
      result?: string;
      is_error?: boolean;
      total_cost_usd?: number;
      usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
    };
    if (parsed.is_error) throw new Error(`cli mode: claude returned an error: ${String(parsed.result).slice(0, 300)}`);
    const u = parsed.usage ?? {};
    const text = parsed.result ?? "";
    if (req.images?.length && /cannot (see|read|view|open)|unable to (see|read|view|open)|no image/i.test(text) && !req.jsonSchema) {
      throw new Error("cli mode cannot read images");
    }
    return {
      text,
      inputTokens: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
      outputTokens: u.output_tokens ?? 0,
      // The subscription pays; no API spend. The list-price equivalent goes to the log only.
      costUsd: 0,
      extra: { equivUsd: parsed.total_cost_usd ?? null },
    };
  } finally {
    fs.rmSync(/*turbopackIgnore: true*/ tmp, { recursive: true, force: true });
  }
}

// ---------- callModel ----------

export async function callModel(req: CallRequest): Promise<CallResult> {
  const mode = req.mode ?? getMode();
  const key = req.recordKey ?? defaultRecordKey(req);
  const started = Date.now();

  if (mode === "demo") {
    const file = recordingPath(req.task, key);
    if (!fs.existsSync(/*turbopackIgnore: true*/ file)) throw new RecordingMissingError(path.relative(findRepoRoot(), file));
    const rec = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Recording;
    const result: CallResult = {
      text: rec.text,
      json: rec.json,
      usage: rec.usage,
      costUsd: 0,
      mode,
      model: rec.model,
      ms: Date.now() - started,
    };
    spend.calls++;
    logCall({ time: new Date().toISOString(), task: req.task, model: rec.model, mode, inputTokens: rec.usage.inputTokens, outputTokens: rec.usage.outputTokens, costUsd: 0, ms: result.ms, ok: true });
    return result;
  }

  const cap = budgetCap();
  if (cap !== undefined && spend.costUsd >= cap) throw new BudgetExceededError(spend.costUsd, cap);

  const once = () => getLimiter().run(() => withRetry(() => (mode === "api" ? callApi(req) : callCli(req))));

  let totalIn = 0;
  let totalOut = 0;
  let totalCost = 0;
  let answer: RawAnswer | undefined;
  let json: unknown;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      answer = await once();
      totalIn += answer.inputTokens;
      totalOut += answer.outputTokens;
      totalCost += answer.costUsd;
      spend.calls++;
      spend.inputTokens += answer.inputTokens;
      spend.outputTokens += answer.outputTokens;
      spend.costUsd += answer.costUsd;
      if (!req.jsonSchema) break;
      try {
        json = parseAndValidate(answer.text, req.jsonSchema);
        break;
      } catch (e) {
        if (!(e instanceof JsonParseError) || attempt === 1) throw e;
        if (cap !== undefined && spend.costUsd >= cap) throw new BudgetExceededError(spend.costUsd, cap);
      }
    }
  } catch (e) {
    logCall({ time: new Date().toISOString(), task: req.task, model: req.model, mode, inputTokens: totalIn, outputTokens: totalOut, costUsd: totalCost, ms: Date.now() - started, ok: false, error: e instanceof Error ? e.name : "Error" });
    throw e;
  }

  const a = answer as RawAnswer;
  const result: CallResult = {
    text: a.text,
    json,
    usage: { inputTokens: totalIn, outputTokens: totalOut },
    costUsd: totalCost,
    mode,
    model: req.model,
    ms: Date.now() - started,
  };
  logCall({ time: new Date().toISOString(), task: req.task, model: req.model, mode, inputTokens: totalIn, outputTokens: totalOut, costUsd: totalCost, ms: result.ms, ok: true, ...(a.extra ?? {}) });

  if (process.env.LLM_RECORD === "1") {
    const file = recordingPath(req.task, key);
    fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(file), { recursive: true });
    const rec: Recording = { task: req.task, model: req.model, text: a.text, json, usage: result.usage, recordedMode: mode, recordedAt: new Date().toISOString() };
    fs.writeFileSync(/*turbopackIgnore: true*/ file, JSON.stringify(rec, null, 2) + "\n");
  }
  return result;
}

export function callMeta(r: CallResult): CallMeta {
  return { usage: r.usage, costUsd: r.costUsd, mode: r.mode, model: r.model, ms: r.ms };
}

export { MODELS };
