# mother-teresa

Two working prototypes for migrant workers and fair hiring in Singapore, in one pnpm workspace (TypeScript, Node 26, pnpm 12).

- **PayTrail** (`apps/paytrail`, port 3401): a phone PWA for a worker. It reads photos of the IPA salary page, payslip, time card and bank message, then checks the pay with a deterministic rules engine.
- **FairScreen** (`apps/fairscreen`, port 3402): a PWA for an HR manager. It tests an AI screening prompt for bias with matched CV pairs that differ in one thing.

## Layout

| Path | Package | What |
|---|---|---|
| `packages/schemas` | `@mt/schemas` | Shared types |
| `packages/llm` | `@mt/llm` | Model calls (modes `api`, `cli`, `demo`), call log, cost |
| `packages/pay-rules` | `@mt/pay-rules` | Pay rules engine with legal sources. No model, no network |
| `packages/sample-docs` | `@mt/sample-docs` | Synthetic document images with true values |
| `packages/cv-lab` | `@mt/cv-lab` | Matched CV sets, job ads, screening prompts, statistics |
| `apps/paytrail` | `@mt/paytrail` | Next.js app |
| `apps/fairscreen` | `@mt/fairscreen` | Next.js app |
| `experiments/*` | | Reading test and bias test, each with `RESULTS.md` |

Each package has its own `README.md` with every export and an example. Packages are used as TypeScript source (no build step).

## Start

```sh
pnpm install
pnpm dev:paytrail      # http://localhost:3401
pnpm dev:fairscreen    # http://localhost:3402
pnpm --filter @mt/paytrail build    # production build
```

## Test

```sh
pnpm test              # vitest, all packages, no network
pnpm typecheck
pnpm --filter @mt/llm smoke   # live model check, spends under US$0.001
```

## Model modes

Set `LLM_MODE` before you start an app or a script.

- `api` (default): the Anthropic API with the key in `.env`. Spend is logged to `.calls/calls.jsonl`.
- `cli`: the local `claude` command with the subscription login. No API spend.
- `demo`: recorded answers from `packages/llm/recordings`. No network. Only inputs that have a recording work.

## Key rules

1. Only `@mt/llm` reads the key, from `ANTHROPIC_API_KEY` in `.env`. The key never goes to a browser, a log or a file.
2. All model calls go through `@mt/llm`; the base URL is fixed in code.
3. A worker's record stays on the phone (IndexedDB or localStorage), never in a server store.
4. All names of people and firms are fictional; sample data is labelled as sample data.
5. Never weaken `.gitignore`; `.env` and `.calls/` stay out of git.
