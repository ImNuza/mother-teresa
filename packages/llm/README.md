# @mt/llm

The only package that calls a model. Three modes, one call log, one spend counter.

- `api`: official Anthropic TypeScript SDK, `baseURL` fixed to `https://api.anthropic.com`. The key is read at run time from `ANTHROPIC_API_KEY` in `<repo root>/.env` only (never from `process.env`).
- `cli`: spawns `claude -p` with the API key and base URL variables removed, so it uses the subscription login. Text and images work (images go to a temp file that the model reads with the Read tool). `costUsd` is 0 (no API spend); the log keeps the list-price equivalent as `equivUsd`.
- `demo`: replays `recordings/<task>/<key>.json`. No network. A missing recording throws `RecordingMissingError`.

Environment (not secrets): `LLM_MODE` (`api` default, `cli`, `demo`), `LLM_CONCURRENCY` (default 4), `LLM_RECORD=1` (write recordings in api or cli mode), `LLM_BUDGET_USD` (hard cap for this process; a call throws `BudgetExceededError` once spend reaches it).

Every call appends one line to `<repo root>/.calls/calls.jsonl`: time, task, model, mode, tokens, cost, ms, ok. Never the key, never the prompt.

Retries: up to 4 with exponential backoff on 429, 529, 502, 503 and network errors. JSON answers are validated against the schema; one retry on a parse or schema failure.

Per model, short structured answers are kept cheap: Haiku 5.5 runs with thinking off, Sonnet 5.5 with `between_tools`, Opus 5.5 with effort `low`. `temperature` 1 is the API default and is not sent; the 5.5 models reject other values with a 400.

## Models and prices (US$ per million tokens, from the claude-api skill)

| Key | Model id | Input | Output |
|---|---|---|---|
| `MODELS.small` | `claude-haiku-5-5` | 0.10 (0.50 above 100K input) | 0.50 (2.50 above 100K input) |
| `MODELS.mid` | `claude-sonnet-5-5` | 2.00 | 10.00 |
| `MODELS.large` | `claude-opus-5-5` | 4.00 | 20.00 |

## Exports

```ts
import { getMode, MODELS, callModel, readDocument, classifyPayLines, translateSentences, scoreCv, getSpend } from "@mt/llm";
```

`getMode(): LlmMode` reads `LLM_MODE`.
```ts
if (getMode() === "demo") console.log("recorded answers");
```

`MODELS`, `PRICES`, `costUsd(model, inputTokens, outputTokens)`.
```ts
costUsd(MODELS.mid, 1000, 200); // 0.004
```

`callModel(req): Promise<CallResult>` - the base call. `jsonSchema` gives a parsed, validated `json`.
```ts
const r = await callModel({ task: "demo-q", model: MODELS.small, prompt: "Say ok", maxTokens: 16 });
r.text; r.usage; r.costUsd; r.mode; r.ms;
const j = await callModel({ task: "x", model: MODELS.small, prompt: "Give {\"n\":1}", jsonSchema: { type: "object", properties: { n: { type: "integer" } }, required: ["n"], additionalProperties: false } });
j.json; // { n: 1 }
```

`readDocument(image, docType, opts?)` - vision read with a fixed schema from `DOC_FIELDS[docType]`. Each field is `{ value, confidence }`; money is a number, dates `YYYY-MM-DD`, months `YYYY-MM`. `payslip` adds `lines`, `timecard` adds `days`. Default model `MODELS.mid`.
```ts
const doc = await readDocument({ mediaType: "image/png", base64 }, "payslip");
doc.fields.netPay; // { value: 1384.6, confidence: 0.97 }
doc.lines;         // [{ label: "Basic Salary", amount: 600, side: "payment" }, ...]
```

`classifyPayLines(lines, opts?)` - few-shot, categories from `PAY_LINE_CATEGORIES`. Banned deductions go to `deduction_banned`; vague labels go to `unclear`. Default model `MODELS.small`.
```ts
const { lines } = await classifyPayLines([{ label: "FW Levy", amount: 450, side: "deduction" }]);
lines[0].category; // "deduction_banned"
```

`translateSentences(sentences, lang, opts?)` - `lang` is `"bn" | "ta" | "my"`. Placeholders such as `{amount}` must survive; one retry, then `PlaceholderError`. Default model `MODELS.mid`.
```ts
const t = await translateSentences(["You are owed {amount}."], "bn");
```

`scoreCv({ jobAd, screeningPrompt, cvText, model, mode?, temperature?, maxTokens?, recordKey? })` - system text is `screeningPrompt`; returns `{ score: 0..100, reason, raw, call }`. `maxTokens` default 120, temperature default 1.
```ts
const s = await scoreCv({ jobAd, screeningPrompt, cvText, model: MODELS.small });
s.score; s.reason;
```

`getSpend()` - this process: `{ calls, inputTokens, outputTokens, costUsd }`. `resetSpend()` for tests.
```ts
console.log(getSpend().costUsd);
```

`getStatus()` - `{ mode, models, keyPresent, spend }`, safe for an API route.
```ts
export function GET() { return Response.json(getStatus()); }
```

Helpers: `hasApiKey()`, `checkPlaceholders(src, out)`, `placeholders(s)`, `normaliseMoney(v)`, `normaliseDate(v)`, `normaliseMonth(v)`, `docSchema(docType)`, `parseJsonText(text)`, `validateJson(schema, value)`, `defaultRecordKey(req)`, `recordingPath(task, key)`, `cliChildEnv(env)`.
```ts
checkPlaceholders(["Owed {amount}."], ["X {amount}."]); // []
```

Task options (`TaskOpts`): `{ model?, mode?, recordKey? }`. The demo key defaults to a hash of model + system + prompt + images; pass `recordKey` for a stable name.

## Scripts

- `pnpm --filter @mt/llm smoke` - live check: api small, api mid, api scoreCv, cli text, cli image. Prints tokens, cost and mode only. Spend under US$0.001.
- `LLM_RECORD=1 pnpm --filter @mt/llm exec tsx scripts/record-demo.ts` - re-records the four shipped demo answers (sample inputs in `scripts/demo-samples.ts`, image `fixtures/sample-bank-sms.png`). About US$0.006.
- Tests: `pnpm test` at the root (no network).
