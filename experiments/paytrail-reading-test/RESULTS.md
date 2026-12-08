# PayTrail reading test: results

SAMPLE DATA ONLY. All documents, people and firms are synthetic and fictional.

**Finding.** On 40 synthetic test documents, the app's reader (`claude-sonnet-5-5` through `readDocument`) read 206 of 210 critical fields correctly: 98.1% (95% CI 95.2% to 99.3%). 2 were wrong and 2 were not read. No gate that we chose on the calibration split stopped the one dangerous error on the test split: a tilted handwritten payslip where the model swapped two totals, with confidence 0.88 and 0.90 and the same answer in both readings.

**Per document.** 37 of 40 test documents had every critical field right. 2 had a critical field that was not read (one blurred, one low-light; each goes to a person). 1 had a confident wrong swap that the gate accepted (the tilted handwritten payslip above). The field-level interval above treats the 210 fields as independent, but both wrong values are on that one document, so the true uncertainty is wider than the interval shows. The two readings are two readings of the same photo by the same model, so they are not independent checks.

These are synthetic documents with a handwriting font, so read these numbers as an upper limit for real documents (see Limits).

Run date: 2026-12-08. Mode: `api`. Calls: 320. Cost: US$2.11 (of the US$2.50 cap).

## Design

- Data: the 80 documents with `inReadingTest: true` (4 types x 5 styles x 4). The split is fixed in the manifest: 40 calibration, 40 test. All accuracy tables below use the test split only, unless they say "all 80".
- Readings: 2 independent readings of each document with each model, through `readDocument` (the same code the app uses), same prompt, default temperature. Reading 1 is the value the app would use. Reading 2 is used only for the agreement gate.
- Models: `claude-sonnet-5-5` (`MODELS.mid`, the app's default reader) and `claude-haiku-5-5` (`MODELS.small`, for comparison).
- Scoring per field: money is equal within S$0.005. Numbers, dates and months must be equal. Text is equal after lower case and collapsed spaces. A `null` reading is "not read" and is counted apart from "wrong". Accuracy = correct / all fields, so "not read" lowers accuracy.
- Intervals: Wilson 95%.

## Results: mid model (`claude-sonnet-5-5`), test split, reading 1

| Group | Correct / fields | Accuracy | 95% CI | Wrong | Not read | Docs |
|---|---|---|---|---|---|---|
| **Critical fields (headline)** | 206 / 210 | 98.1% | 95.2% to 99.3% | 2 | 2 | 40 |
| All fields | 284 / 290 | 97.9% | 95.6% to 99.0% | 4 | 2 | 40 |
| Text fields only (not critical) | 78 / 80 | 97.5% | 91.3% to 99.3% | 2 | 0 | 40 |
| Critical fields, all 80 docs | 415 / 420 | 98.8% | 97.2% to 99.5% | 2 | 3 | 80 |

Critical fields by style. With 8 test documents for each style, these numbers are rough. Read the intervals, not the point values.

| Style | Accuracy | 95% CI | Fields | Docs | Wrong | Not read |
|---|---|---|---|---|---|---|
| clean | 100% | 91.6% to 100% | 42 | 8 | 0 | 0 |
| handwriting | 100% | 91.6% to 100% | 42 | 8 | 0 | 0 |
| tilted | 95.2% | 84.2% to 98.7% | 42 | 8 | 2 | 0 |
| blurred | 97.6% | 87.7% to 99.6% | 42 | 8 | 0 | 1 |
| lowlight | 97.6% | 87.7% to 99.6% | 42 | 8 | 0 | 1 |

Critical fields by document type:

| Type | Accuracy | 95% CI | Fields | Docs | Wrong | Not read |
|---|---|---|---|---|---|---|
| ipa | 96.0% | 86.5% to 98.9% | 50 | 10 | 0 | 2 |
| payslip | 98.0% | 93.0% to 99.4% | 100 | 10 | 2 | 0 |
| timecard | 100% | 91.2% to 100% | 40 | 10 | 0 | 0 |
| bank | 100% | 83.9% to 100% | 20 | 10 | 0 | 0 |

Critical fields by ink (`meta.ink`):

| Ink | Accuracy | 95% CI | Fields | Docs | Wrong | Not read |
|---|---|---|---|---|---|---|
| typed | 98.4% | 94.5% to 99.6% | 128 | 25 | 0 | 2 |
| hand | 97.6% | 91.5% to 99.3% | 82 | 15 | 2 | 0 |

Small model (`claude-haiku-5-5`), test split, critical fields: 200 / 210 = 95.2% (95% CI 91.5% to 97.4%), 7 wrong, 3 not read. Tilted documents: 83.3% (6 wrong of 42). All 80 docs: 95.7% (14 wrong, 4 not read of 420). It costs about 1/20 of the mid model (US$0.10 against US$2.01 for 160 calls each).

![Critical fields read correctly, by style](results/chart-accuracy-by-style.png)

## The gate

Three ways to decide which critical values the app accepts without a person:

- (a) confidence: accept when the model's own confidence (reading 1) is at or above `t`.
- (b) agreement: accept when 2 independent readings give the same value.
- (c) both.

A `null` value is never accepted. It always goes to a person.

How `t` was chosen: on the calibration split only, the smallest `t` that gives at least 99% accuracy on accepted critical fields. One rule was added before the data was seen: `t` must be above 0.5, because the reader's prompt tells the model to give 0.5 or less when a value is unclear. Without this floor, the rule picks `t = 0` for the mid model (the calibration split had no wrong critical value at all). The floor does not change any test-split number for the mid model.

Mid model, chosen on calibration, reported on the test split (210 critical fields, 40 documents):

| Gate | t | Accepted automatically | Accuracy of accepted | Sent to a person | Dangerous docs before | Dangerous docs after | Calibration: dangerous after / accepted share |
|---|---|---|---|---|---|---|---|
| confidence | 0.51 | 99.0% | 99.0% | 1.0% | 1 | 1 | 0 / 97.6% |
| **agreement (recommended)** | none | 99.0% | 99.0% | 1.0% | 1 | 1 | 0 / 99.0% |
| both | 0.51 | 99.0% | 99.0% | 1.0% | 1 | 1 | 0 / 97.6% |

Small model, same method (its own thresholds, chosen on its own calibration readings):

| Gate | t | Accepted automatically | Accuracy of accepted | Sent to a person | Dangerous docs before | Dangerous docs after |
|---|---|---|---|---|---|---|
| confidence | 0.81 | 75.2% | 97.5% | 24.8% | 3 | 2 |
| agreement | none | 97.6% | 97.1% | 2.4% | 3 | 3 |
| both | 0.51 | 95.7% | 97.0% | 4.3% | 3 | 3 |

What a stricter confidence threshold would do (mid model, descriptive only, not used to choose):

| t | Calibration: accepted share | Test: accepted share | Test: accuracy of accepted | Test: dangerous docs after |
|---|---|---|---|---|
| 0.70 | 94.3% | 93.8% | 99.0% | 1 |
| 0.90 | 77.6% | 73.8% | 99.4% | 1 |
| 0.95 | 42.9% | 39.0% | 100% | 0 |
| 0.97 | 12.4% | 7.6% | 100% | 0 |
| 0.99 | 0% | 0% | none accepted | 0 |

To stop the one test-split error with confidence alone, the gate needs `t = 0.95`. Then about 61% of critical fields go to a person. The model never gave a confidence of 0.99 or more.

Recommended for the app (`results/gate.json`): `{ "method": "agreement", "threshold": 0 }`. Why: confidence and agreement both had 0 dangerous documents on the calibration split. The tie goes to the larger accepted share on calibration: agreement 99.0%, confidence 97.6%. Note: agreement needs 2 readings for each document, so it doubles the reading cost in the app. The margin is 3 fields of 210. Without the 0.5 floor the tie would go to confidence. On the test split the two gates give the same result.

![Gate comparison](results/chart-gate.png)

### Is the model's confidence calibrated?

Reliability table, mid model, reading 1, critical fields, all 80 documents. A value of 0.95 should be right about 95% of the time.

| Confidence | Fields | Correct | Mean confidence | Actual accuracy |
|---|---|---|---|---|
| below 0.5 | 6 | 3 | 0.28 | 50% (3 are null readings) |
| 0.5 to 0.7 | 19 | 19 | 0.60 | 100% |
| 0.7 to 0.8 | 30 | 30 | 0.72 | 100% |
| 0.8 to 0.9 | 47 | 46 | 0.84 | 97.9% |
| 0.9 to 0.95 | 146 | 145 | 0.92 | 99.3% |
| 0.95 to 0.99 | 172 | 172 | 0.96 | 100% |
| 0.99 or more | 0 | 0 | none | none |

The mid model is under-confident on these documents: values it scored 0.6 to 0.8 were all right. Its 2 wrong values sat at 0.88 and 0.90, inside the bulk of correct values. So a confidence threshold cannot separate them without sending most fields to a person.

Small model, same table: below 0.5, 1 of 6 right. 0.5 to 0.7, 30 of 35 (85.7%, mean 0.58). 0.7 to 0.8, 17 of 18 (94.4%, mean 0.71). 0.8 to 0.9, 94 of 101 (93.1%, mean 0.83). 0.9 to 0.95, 158 of 158 (mean 0.90). 0.95 to 0.99, 102 of 102 (mean 0.95). The small model is better calibrated in the 0.7 to 0.9 range, but it puts more wrong values at 0.85.

## Safety metric: false "paid correctly"

**Step 1, document level.** The test split does not hold complete worker-months (the 80 documents come from 37 workers). So this step works at document level. Definition: a document is "dangerous" when at least one critical field has a wrong (non-null) value that would be used. Before the gate, every non-null value is used. After the gate, only accepted values are used.

| | Mid model | Small model |
|---|---|---|
| Dangerous test documents, no gate | 1 of 40 | 3 of 40 |
| After the confidence gate | 1 | 2 |
| After the agreement gate | 1 | 3 |
| After both | 1 | 3 |

**Step 2, verdict flips with `computeMonth`.** Done, but it has almost no power here. Method: take the worker-months whose case type is `overtime_underpaid`, `payslip_hours_below_timecard` or `banned_deduction` and where `computeMonth` on the true input says `underpaid` (17 months). For each test-split document of that worker (IPA) or that worker-month (payslip, time card, bank), put reading 1 in place of the true values of the fields `computeMonth` uses. Everything else stays true, and the line classification is taken as perfect. A `null` reading, or a value the gate does not accept, goes into `lowConfidenceFields`, which gives `needs_check`.

| Run | Substitutions | With a wrong used value | False `paid_in_full`, no gate | False `paid_in_full`, any gate |
|---|---|---|---|---|
| Mid model, test docs | 7 | 0 | 0 | 0 |
| Mid model, all 80 docs | 22 | 0 | 0 | 0 |
| Small model, test docs | 7 | 0 | 0 | 0 |
| Small model, all 80 docs | 22 | 1 | 0 | 0 |

Only 7 test documents belong to an underpaid month, and none of their used values was read wrong. So "0 false paid_in_full" here means "no evidence either way", not "safe". In the mid model test run, 1 substitution changed the verdict from `underpaid` to `needs_check` (a null IPA housing deduction). That is the intended safe failure.

## Worst errors

All 80 documents, reading 1. The mid model made only 5 errors in 580 fields, so the list ends with the small model's critical errors.

| # | Model | Document | Field | Truth | Reading | Confidence | Reading 2 agrees |
|---|---|---|---|---|---|---|---|
| 1 | sonnet | W018-2026-11-payslip-tilted (test, hand) | additionalPaymentsTotal (critical) | 80.76 | 60 | 0.90 | yes |
| 2 | sonnet | W018-2026-11-payslip-tilted (test, hand) | allowancesTotal (critical) | 60 | 80.76 | 0.88 | yes |
| 3 | sonnet | W033-2026-10-bank-tilted (test) | payerName | OAKMERE PROCESS ENGINEERING PTE LTD | (same) + "." | 0.93 | yes |
| 4 | sonnet | W034-2026-11-bank-tilted (calibration) | payerName | QUILLBROOK CONSTRUCTION PTE LTD | (same) + "." | 0.92 | yes |
| 5 | sonnet | W031-2026-11-timecard-blurred (test, hand) | workerName | Aung Zaw Hein | Aung Zaw Htein | 0.60 | no |
| 6 | haiku | W018-2026-11-payslip-tilted (test, hand) | paymentDate (critical) | 2026-12-01 | 2026-02-12 | 0.85 | yes |
| 7 | haiku | W018-2026-11-payslip-tilted (test, hand) | salaryPeriodStart (critical) | 2026-11-01 | 2026-02-01 | 0.85 | yes |
| 8 | haiku | W018-2026-11-payslip-tilted (test, hand) | salaryPeriodEnd (critical) | 2026-11-30 | 2026-02-28 | 0.85 | yes |
| 9 | haiku | W028-ipa-tilted (calibration) | fixedMonthlyAllowances (critical) | 240 | 130 | 0.85 | no |
| 10 | haiku | W035-2026-10-bank-blurred (test) | creditAmount (critical) | 660.64 | 660.54 | 0.85 | yes |

Notes:
- Errors 1 and 2 are a row swap, not a misread digit. On the tilted photo the handwritten values drift off their printed rows, and the model put "Total allowances" and "Other additional payments" in each other's place. Both readings agree. A gate based on a second reading of the same image cannot catch this. A sum check (the parts must add up to net pay) also cannot catch it, because the swap keeps the sum the same. A check of the payslip allowances against the fixed allowances on the IPA could catch it.
- Errors 6 to 8 read "01-12-2026" style dates as month-first or as February. Error 10 is a 10-cent misread on a blurred bank message, confident and repeated in both readings.
- Not read (null) by the mid model: housingDeduction on W024-ipa-lowlight, W034-ipa-blurred (truth 0) and W037-ipa-blurred.

## Run facts

- Mode: `api` for every call. No call failed. No switch to `cli` mode.
- Calls: 320 (mid 160, small 160). Two readings for each of 80 documents for both models. Nothing was cut.
- Cost: US$2.11 (mid US$2.01, small US$0.10), from the `costUsd` in each saved response. The 4-document pilot cost US$0.10 (16 calls). Its responses are part of the 320.
- Pilot estimate before the full run: about US$0.0125 for each mid call and US$0.0006 for each small call, so about US$2.1 in all. It fitted the cap.
- Every response is in `responses/<model>/<docId>-r<1|2>.json` (the parsed reading, the usage and the cost, never the key).

## Limits

- The documents are synthetic: rendered in a browser, then given photo effects (tilt, blur, low light). No real paper, folds, stains, glare or phone cameras.
- Handwriting is a system handwriting font (Bradley Hand, Noteworthy, Marker Felt). That is much easier than real handwriting. The numbers are an upper limit for real documents.
- Published reference for contrast (source A10 in the PayTrail attack note): the best general model read 79% to 81% of fields on real handwritten records, and 95% to 97% after fine-tuning. Our 100% on "handwriting" documents says more about the font than about real handwriting.
- Small sample: 40 test documents, 8 for each style, 10 for each type. One error moves a style's accuracy by about 2.4 points.
- One model family (Anthropic), one prompt (the app's `readDocument`), no prompt tuning.
- The two readings use the same prompt and image, so they are not fully independent. Agreement can hide a shared mistake, as error 1 shows.
- The calibration split had zero wrong critical values for the mid model, so the threshold rule had nothing to learn from. The gate result rests on very few errors.
- The verdict-flip step covers 7 test documents, substitutes one document at a time and takes the line classification as perfect.
- The engine on the true inputs (with my mapping of payslip lines to categories; the mapping now passes `workingDaysInMonth` = the days of the month that are not rest days): `computeMonth` says `paid_in_full` for 28 and `overpaid` for 11 of the 39 `paid_correctly` months, and none `underpaid`. For the 6 `late_payment` months it says `paid_in_full` for 5 and `underpaid` for 1, and the engine's `paidLate` is true for all 6 (a late month is counted by `paidLate`, not by the verdict). Details are in `results/summary.json` (`safety.verdictFlips.engineVerdictOnTruthByCaseType`, which counts verdicts only).
  - Remaining cause of the 11 `overpaid` months: the sample generator cuts unpaid absence from basic pay only and rounds the hourly rate to cents first. The engine cuts absence from basic pay plus fixed allowances. So these "paid correctly" sample months are S$1.76 to S$11.21 above what the engine requires. All 11 have unpaid absence and a fixed allowance. The engine is the authority. The generator was not changed, because that would change the test images after the model had read them.
  - The 1 `underpaid` late month (W035, October 2026) is correct: its dormitory deduction (S$230) is above the 25% cap on its pay (S$222.59).

## Files

- `results/summary.json`: all numbers above (read by the app's Evidence tab).
- `results/gate.json`: the recommended gate for the app.
- `results/details.json`: full tables for both models, including the threshold sweep and the list of substitutions.
- `results/chart-accuracy-by-style.png`, `results/chart-gate.png` (and the `.svg` sources).

## Run it again

From the repository root:

```sh
# 1. Readings (resumable: existing response files are skipped). Cap in US$ for this experiment, minus what saved responses cost.
LLM_MODE=api LLM_CONCURRENCY=4 pnpm --filter @mt/paytrail-reading-test run run --budget 2.5
#    pilot only (4 documents):  ... run run --pilot
#    cut the small model:       ... run run --models mid
# 2. Score and write results/summary.json, gate.json, details.json (no network)
pnpm --filter @mt/paytrail-reading-test run analyze
# 3. Charts (installed Google Chrome through playwright-core)
pnpm --filter @mt/paytrail-reading-test run chart
# Tests (no network)
pnpm vitest run experiments/paytrail-reading-test
```
