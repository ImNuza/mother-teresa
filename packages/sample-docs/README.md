# @mt/sample-docs

Synthetic pay documents as phone-photo images, each with known true values. SAMPLE DATA ONLY: every person, firm, bank and issuing office is fictional. Every image carries a visible "SAMPLE" mark.

## Commands

```sh
pnpm --filter @mt/sample-docs generate   # rebuilds out/ from the fixed seed 20261208 (about 15 s, uses installed Google Chrome)
pnpm vitest run packages/sample-docs     # 10 tests
```

Rendering: HTML to JPEG/PNG with `playwright-core` and `channel: "chrome"` (no browser download). Long side 1400 px (1000x1400 for paper, 680x1400 for phone screenshots). Handwriting fonts (system fonts): Bradley Hand, Noteworthy, Marker Felt.

## API (`src/index.ts`)

```ts
import { loadManifest, loadWorkers, docPath, DEMO_SET } from "@mt/sample-docs";

loadManifest()   // SampleDocTruth[] = DocTruth + { inReadingTest, split?: "calibration" | "test", meta: { ink, layout, caseType, heavyBlur, sample } }
loadManifest().filter((d) => d.inReadingTest && d.split === "test")

loadWorkers()    // { sample, seed, note, workers: Worker[], demoWorkers: Worker[] }
loadWorkers().workers[0].months[0].caseType   // e.g. "vague_deduction"

docPath("W001-2026-11-payslip-clean")   // absolute path of the image
DEMO_SET.rahim.files.timecard           // "demo/timecard.png" (relative to out/)
```

`OUT_DIR` is the absolute path of `out/`. `DocTruth.file` is relative to `out/`.

## Output (`out/`, about 59 MB)

- `manifest.json`: 584 documents (`DocTruth[]`), truth fields exactly as `DOC_FIELDS` in `@mt/schemas`. Payslips also have `lines` (`PayLine[]`), time cards have `days` (`TimecardDay[]`).
- `workers.json`: 40 workers (10 each: Bangladesh, India, Myanmar, China), 78 worker-months (September to November 2026), IPA values, true days, expected pay, the issued payslip, the bank credit, the case type and the document ids. Also the 3 demo workers.
- `docs/*.jpg`: all documents except the demo set.
- `demo/`: the curated demo set (PNG) and `demo/demo.json` with the truth.

Document ids: `<workerId>-ipa-<style>` and `<workerId>-<YYYY-MM>-<docType>-<style>`.

### Counts

| | ipa | payslip | timecard | bank | total |
|---|---|---|---|---|---|
| All documents | 95 | 157 | 171 | 161 | 584 |

By style (all): clean 271, handwriting 264, tilted 16, blurred 17, lowlight 16.

App set: a `clean` and a `handwriting` version of every document of every worker-month (IPA per worker, payslip unless no payslip was issued, time card, bank message unless paid in cash).

Reading test (`inReadingTest: true`): 80 documents, 4 for each (type, style) cell, so 20 per type and 16 per style. In each cell 2 are `calibration` and 2 are `test` (40 and 40), fixed by the seed. Clean and handwriting reading-test items reuse app documents.
Ink in the photo styles: tilted 7 hand / 9 typed, blurred 4 / 12, lowlight 3 / 13 (time cards are handwritten 75% of the time, payslips 25%, IPA and bank messages are typed). `meta.ink` records it; `style` records the main style.

### Case mix (78 worker-months)

| Case | Count |
|---|---|
| paid_correctly | 39 |
| overtime_underpaid (paid at 1.0x the hourly rate or a flat S$3 an hour) | 6 |
| banned_deduction (Levy, Work permit renewal, Security bond, Medical insurance, Agent fee, Repatriation fund) | 6 |
| vague_deduction (Deduction for other, Misc, Site claim, Others, Adjustment, Sundry) | 6 |
| late_payment (paid on day 12 to 25 of the next month) | 6 |
| payslip_hours_below_timecard (8 to 20 hours fewer) | 5 |
| no_payslip | 5 |
| cash_payment (no bank message; payslip in about half) | 5 |

### Document types

- `ipa`: salary page of an In-Principle Approval letter from a fictional "Work Pass Division (SAMPLE DOCUMENT)". In the handwriting style the values are filled in by hand (not realistic for a real IPA; it exists to balance the test).
- `payslip`: 3 layouts (two-column table, sectioned list, narrow receipt). All 12 required items. Date formats vary (DD/MM/YYYY, D Mon YYYY, DD-MM-YYYY, D Month YYYY).
- `timecard`: monthly grid (date, day, time in, time out, OT hours, supervisor sign) with totals. Clean = typed/punched, handwriting = written.
- `bank`: phone screenshot, SMS thread or lock-screen notification, with one unrelated distractor message. In the handwriting style it is the worker's notebook copy of the bank message.

### Generator assumptions (pay-rules is the authority)

Hourly basic rate = 12 x basic / (52 x 44), OT rate = 1.5 x hourly (each rounded to cents). Rest day worked = 2 x (basic / 26). No-pay leave = basic / working days (Mon to Sat) x days absent. Days worked counts rest days worked. Payment on time = day 1 to 7 of the next month.

## Demo set (`out/demo/`)

| Folder | Worker | What it shows |
|---|---|---|
| `demo/` | D001 Rahim Uddin Talukmia, basic S$600, November 2026, 26 days, 52 OT hours, 1 rest day | Bank credit S$700 on 16 Dec 2026 (late). Payslip: OT 52 h paid S$150 (flat), rest day not paid, one vague deduction "Deduction for other" S$50. Handwritten time card |
| `demo/correct/` | D002 Arun Velmurugar | Paid correctly and on time |
| `demo/lowconf/` | D003 Zaw Thet Paing | Time card photo too blurred to read; a reader must report low confidence (`expectLowConfidence: ["timecard"]`) |
