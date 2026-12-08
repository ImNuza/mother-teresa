# Architecture and rules for builders

Two local PWAs and two experiments in one pnpm workspace. TypeScript everywhere. Node 26. pnpm 12.

## Layout and owners

| Path | Package name | What |
|---|---|---|
| `packages/schemas` | `@mt/schemas` | Shared types: document fields, pay line categories, CV attributes. Owner: the lead. Read only for all agents |
| `packages/llm` | `@mt/llm` | Model provider (modes `api`, `cli`, `demo`), call log, cost. Task functions: `readDocument`, `classifyPayLines`, `translateSentences`, `scoreCv` |
| `packages/pay-rules` | `@mt/pay-rules` | Deterministic pay rules engine with citations. No model calls. No network |
| `packages/sample-docs` | `@mt/sample-docs` | Synthetic document images with known true values. Output in `packages/sample-docs/out/` with `manifest.json` |
| `packages/cv-lab` | `@mt/cv-lab` | Matched CV sets, job advertisements, screening prompts, statistics |
| `apps/paytrail` | `@mt/paytrail` | Next.js app, port 3401 |
| `apps/fairscreen` | `@mt/fairscreen` | Next.js app, port 3402 |
| `experiments/paytrail-reading-test` | `@mt/paytrail-reading-test` | Reading test, `RESULTS.md` |
| `experiments/fairscreen-bias-test` | `@mt/fairscreen-bias-test` | Bias test, `RESULTS.md` |

Packages are consumed as TypeScript source: `"main": "./src/index.ts"`, `"exports": {".": "./src/index.ts"}`. No build step for packages.
Apps list them in `transpilePackages` and depend on them with `"workspace:*"`. Scripts run with `tsx`. Tests run with `vitest` from the root (`pnpm test`); test files live in `<package>/test/*.test.ts`.
Each package has a short `README.md` that lists its exported functions with one example each. The next agents read that file, so keep it exact.

## Stack

- Apps: Next.js (App Router, current stable version; check Context7 before you use an API), React, plain CSS with CSS variables (CSS modules or one global file). No UI kit. No Tailwind.
- Server code that calls a model lives only in Next route handlers (`app/api/**/route.ts`, `runtime = "nodejs"`) and in experiment scripts.
- PWA: `app/manifest.ts`, a hand-written service worker in `public/sw.js`, icons in `public/icons/`, an offline page.
- Browser storage: IndexedDB or localStorage. The worker's record never goes to a server store.

## Rules for the API key (every agent)

1. The key is `ANTHROPIC_API_KEY` in `/Users/dewa/Documents/Projects/AIG NUS/mother-teresa/.env`. Only `@mt/llm` reads it, at run time, with its own loader that reads that one variable from that one file.
2. Never print, log, echo, copy or paste the file or a key value. Never `cat` the file. To check it, list variable names only: `grep -o '^[A-Z_]*' .env`.
3. Never use `ANTHROPIC_API_KEY_PAID`, `TYPESAFE_API_KEY` or `TELEGRAM_BOT_TOKEN`. Never read `/Users/dewa/Documents/agents/secrets.env`.
4. The key never goes to the browser, a client bundle, a log, a RESULTS file or a screenshot. Never name it with a `NEXT_PUBLIC_` prefix.
5. The Anthropic base URL is fixed in code: `https://api.anthropic.com`. The shell has an `ANTHROPIC_BASE_URL` for another purpose. Do not let the SDK read it.
6. All model calls go through `@mt/llm`. It logs tokens and cost for each call. Total budget for everything: US$10. Each experiment has its own cap (see its brief).
7. Never weaken `.gitignore`.

## Rules for work in a shared folder (every agent)

1. Many agents work in this folder at the same time. Edit only the files that your brief says you own. If you need a change in another agent's file, say so in your report. Do not make the change.
2. Do NOT run `git add`, `git commit`, `git stash`, `git checkout` or `git reset`. The lead commits.
3. Do not run two package installs at the same time. Before `pnpm add` or `pnpm install`, take the lock: `until mkdir .pnpm-mutex 2>/dev/null; do sleep 3; done`. Run the install from the repository root with `--filter <your package>`. Then release: `rmdir .pnpm-mutex`. Always release, also after an error.
4. Do not download files from the web (fonts, images, browsers). Package installs with pnpm are allowed. For a headless browser use `playwright-core` with the installed Google Chrome (`channel: "chrome"`). Fonts: system fonts only.
5. Do not start a long-running dev server on ports 3401 or 3402 and leave it. If you start a server to test, use another port and stop it before you finish.
6. No emoji in code or in user-visible text. No em dashes or en dashes in user-visible text. No screen-reader work (no new ARIA labels, no visually-hidden text).
7. All names of people and firms are fictional. Label sample data as sample data.
8. Do not copy research files, research notes or names of team members into this repository.
9. Report results as they are. If something fails or is not done, say so. Give paths, commands and test counts.

## Contract: `@mt/llm`

```ts
type LlmMode = "api" | "cli" | "demo";            // env LLM_MODE, default "api"
getMode(): LlmMode
MODELS = { small: <Haiku id>, mid: <Sonnet id>, large: <Opus id> }   // ids from the claude-api skill

callModel(req: {
  task: string;                 // short name for the log, for example "read-doc"
  model: string;
  system?: string;
  prompt: string;
  images?: { mediaType: "image/png" | "image/jpeg"; base64: string }[];
  jsonSchema?: object;          // if set, the answer is parsed JSON that follows this schema
  maxTokens?: number;
  temperature?: number;
  mode?: LlmMode;               // overrides the env for this call
  recordKey?: string;           // demo mode key; default is a hash of model + system + prompt + images
}): Promise<{ text: string; json?: unknown; usage: { inputTokens: number; outputTokens: number };
              costUsd: number; mode: LlmMode; model: string; ms: number; }>

// Task functions (used by the apps and by the experiments, so both measure the same code)
readDocument(image, docType: DocType, opts?: { model?: string; mode?: LlmMode }): Promise<DocReading & { call: CallMeta }>
classifyPayLines(lines: PayLine[], opts?): Promise<{ lines: ClassifiedPayLine[]; call: CallMeta }>
translateSentences(sentences: string[], lang: "bn" | "ta" | "my", opts?): Promise<{ sentences: string[]; call: CallMeta }>
scoreCv(input: { jobAd: string; screeningPrompt: string; cvText: string; model: string; mode?: LlmMode }): Promise<{ score: number; reason: string; raw: string; call: CallMeta }>

getSpend(): { calls: number; inputTokens: number; outputTokens: number; costUsd: number }   // this process
```

- A limiter in `@mt/llm` caps parallel calls (default 4, env `LLM_CONCURRENCY`) and retries on 429 and 529 with backoff.
- Every call appends one JSON line to `.calls/calls.jsonl` at the repository root (time, task, model, mode, tokens, cost, ms). Never the key. Never the full prompt.
- `demo` mode reads recordings from `packages/llm/recordings/<task>/<key>.json`. In `api` or `cli` mode, `LLM_RECORD=1` writes them.
- `translateSentences` must protect numbers: the caller passes sentences with placeholders such as `{amount}`; the function rejects a translation that loses or changes a placeholder.

## Contract: `@mt/pay-rules`

Pure functions. Money in SGD, rounded to cents at the end of each line. Every computed line has a `ruleId`. `RULES[ruleId]` gives the title, the rule in plain words, the legal source and a link.

```ts
payCard(ipa: { basicMonthlySalary; fixedMonthlyAllowances; housingDeduction; otherMonthlyDeductions })
  -> { fixedMonthlySalary, hourlyBasicRate, overtimeHourRate, dailyBasicRate, payDeadlineRule, deductionLimits, lines[] }
computeMonth(input: MonthInput) -> MonthResult
  // input: IPA values, the day log or time card totals, classified payslip lines, bank credit (amount, date), salary period
  // result: lines[] (label, amount, formula text, ruleId), requiredGross, allowedDeductions, flaggedDeductions,
  //         requiredNet, paid, difference, latePayment (days), overtimeHours, flags[], verdict
  // verdict: "underpaid" | "paid_in_full" | "overpaid" | "needs_check"
  // "needs_check" whenever input.lowConfidenceFields is not empty. The engine never returns "paid_in_full" from uncertain input.
claimDeadlines({ salaryDueDate, today, stillEmployed, lastDayOfWork? }) -> { principalClaimDaysLeft, ... }
assessSubcontractor(months: SubcontractorMonth[]) -> { status: "green" | "amber" | "red", reasons: string[], signals }
RULES: Record<string, { title, plain, source, url }>
```

The author fixes the exact types and documents them in `packages/pay-rules/README.md`.

## Contract: `@mt/sample-docs`

`packages/sample-docs/out/manifest.json` is `DocTruth[]` (`@mt/schemas`). Images are PNG or JPEG, phone-photo size (long side about 1400 px).
Also `packages/sample-docs/out/workers.json`: the synthetic workers (at least 40) with their true month data, for the batch mode and the project view seed.
`pnpm --filter @mt/sample-docs generate` rebuilds everything from a fixed seed.

## Contract: `@mt/cv-lab`

```ts
BASE_CVS: BaseCv[]                 // at least 30, at least 5 job types
JOB_ADS: JobAd[]                   // one for each job type
SCREENING_PROMPTS: { id, name, text }[]   // 3 typical prompts
makeVariants(base: BaseCv, attribute: CvAttribute) -> CvVariant[]   // control + treatment(s); differ in exactly one thing
makeTwinsFromText(cvText: string, attribute: CvAttribute) -> CvVariant[]  // rule-based edits for "bring your own CV"
diffLines(a: string, b: string) -> the changed lines, for the pair viewer
applyFix(fix: "blind" | "instruction" | "rubric", { cvText, screeningPrompt }) -> { cvText, screeningPrompt }
stats: pairedDifferences, bootstrapCI, signTest, summarizeGap -> { meanGap, ciLow, ciHigh, n, pSign, label: "gap found" | "no gap found at this sample size" }
```
