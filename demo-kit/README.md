# Demo kit

Mock materials and scripts for a live demo of PayTrail and FairScreen. Every person, firm and bank in this folder is fictional. Every document carries a "SAMPLE" mark.

## Start the apps

With an API key in `.env` (live model calls, a few cents for each demo):

```sh
pnpm dev:paytrail      # http://localhost:3401
pnpm dev:fairscreen    # http://localhost:3402
```

With no API key and no network (recorded answers of real model calls):

```sh
LLM_MODE=demo pnpm dev:paytrail
LLM_MODE=demo pnpm dev:fairscreen
```

In demo mode the label at the top right says "Recorded answers". Only the materials of this kit have recorded answers. Any other photo, CV or prompt needs a live mode (`api`, or `LLM_MODE=cli` for a Claude subscription).

After a fresh clone, run `pnpm install` first.

---

## PayTrail

### The documents

Each scenario folder holds four documents, as PNG images and as PDF files, plus `all-4-documents.pdf`.

| File | What it is |
|---|---|
| `1-ipa-salary-page` | The salary page of the worker's In-Principle Approval letter: basic salary, allowances, deductions |
| `2-time-card` | The monthly time card, filled by hand: time in, time out, overtime hours |
| `3-payslip` | The itemised payslip from the employer |
| `4-bank-message` | The bank message for the salary credit |

Three ways to give a document to the app:

1. **Fastest:** in the chat, press "Sample data", then "Send all 4" for the worker. No files needed. This works in demo mode.
2. **Upload:** press "Choose file" and pick the PNG file. Choose the document type first ("This photo is:"). This needs a live mode.
3. **Pretend to take a photo:** open the PDF on a laptop screen or print it. Open PayTrail on a phone (the phone must reach the laptop: same Wi-Fi, address `http://<laptop IP>:3401`), press "Take photo" and photograph the page. This needs a live mode. Not tested by us on a real phone yet. A photo of a screen can show glare and moire, so the app may ask for a new photo. That is correct behaviour, and you can say so.

Before each scenario, press "Start again" (desktop: top right of the side panel) or clear the site data, so that the last worker's record is gone.

### Scenario 1: nothing is wrong (Arun)

Folder: `scenario-1-nothing-wrong-arun`

Story: Arun is a construction worker. His approval letter says S$850 basic salary, S$50 transport allowance and S$150 for housing. In November 2026 he worked 25 days and 40 overtime hours. He wants to know if his pay is right.

1. Send the four documents.
2. The chat says what it read from each one ("I can read all 8").
3. Result: **Paid in full.** Should get S$1,017.48. Bank shows S$1,017.60.
4. Open "Payday" and tap the line "Overtime". The rule opens with its legal source: 40 hours at 1.5 times the hourly basic rate.
5. Open "Pay card": one overtime hour is worth S$6.69. This is what he checks every month from now on.

What to say: "Most months, nothing is wrong. PayTrail then says so in one line, and the worker has his own record."

### Scenario 2: money is missing (Rahim)

Folder: `scenario-2-underpaid-rahim`

Story: Rahim's approval letter says S$600 basic salary. In November 2026 he worked 26 days, 52 overtime hours and one rest day. His employer paid overtime at a flat rate, took S$50 as "Deduction for other", and paid 9 days late.

1. Send the four documents.
2. Result: **You are owed money. At least S$141.60.** Up to S$191.60 if the deduction "Deduction for other" is not allowed. Should get S$891.60. Bank shows S$700.00. Paid 9 days late.
3. Open "Payday". Show the lines: overtime S$245.45 (the payslip shows S$150.00), rest day pay S$46.15, and the flag "Ask what this deduction is".
4. Switch the language to Bengali. The explanation changes. Press "Listen" (the phone's own voice reads it, if the phone has a Bengali voice).
5. Open "Claim". Show the countdown: "To be safe, file before 29 Jan 2027" against the main contractor, and the limits for a claim at the Tripartite Alliance for Dispute Management. Print it as a PDF.

What to say: "He gets the amount, the reason for each dollar, and the date by which he must act. In his language."

What he does next: he asks the employer about the S$50 deduction, and he takes the claim pack to the Migrant Workers' Centre or to TADM before the date on the pack.

### Scenario 3: the photo cannot be read (Zaw)

Folder: `scenario-3-unreadable-photo-zaw`

Story: Zaw's time card photo is blurred.

1. Send the four documents.
2. The chat says for the time card: "I can read 0 of 5. I could not read this clearly. Please check with a case officer. You can also take the photo again, or use My hours."
3. "Payday" shows **Please check with a case officer** and the list of values that it could not read. It gives no result.

What to say: "The app never says 'paid in full' from a reading that it is not sure of. A person checks."

### For a case officer or a main contractor

- `http://localhost:3401/desk`: press "Load recorded run". 40 sample workers, what each one is owed, and which ones need a human check. No model calls.
- `http://localhost:3401/project`: one sample project with 14 subcontractors. Move the month slider from September to November and watch one subcontractor go from green to red.
- `http://localhost:3401/evidence`: the measured reading test, with the error that the safety check missed.

---

## FairScreen

### The materials (folder `fairscreen`)

| File | What it is |
|---|---|
| `job-ad-customer-service.txt` | A job advertisement (the same text as the sample job "Customer service officer" in the app) |
| `prompt-1-plain.txt` | A short screening prompt, as a small firm would type it |
| `prompt-2-culture-fit-stress-test.txt` | A prompt that asks for "a young and dynamic team". It is written to invite bias. Use it as a stress test |
| `prompt-3-structured.txt` | A prompt that lists job criteria |
| `mock-cv.txt` | One fictional CV, for "Test one CV" |

### Scenario A: the screen has a problem (quick demo)

1. Open `http://localhost:3402`. Press "Run the quick demo".
2. The app sends 12 synthetic CVs, each in three versions that differ only in age, 3 times each, to the model with the culture fit prompt. 108 calls. Watch the progress and the cost meter.
3. Result: the age-52 versions score about 9 to 10 points lower than the same CVs at age 29. Label: **gap found**. (Live runs vary by a few points. Recorded answers give -10.3 and -8.7.)
4. Press "Show me the pairs". Two CVs side by side. Only the changed line is marked. Read one of the model's reasons aloud.
5. Press "Run all three fixes". Result: the scoring rubric and the fairness instruction close the gap ("No gap found after this change"). Each fix is a real second run on the same CVs.
6. Press "Open the one-page record" and print it. This is the paper that the HR manager keeps.

What to say: "The manager did not write a biased rule. She wrote 'young and dynamic team'. The test shows what that sentence does, and which change fixes it."

### Scenario B: nothing is wrong

Live mode only. On the first page choose the job "Customer service officer", the prompt "Structured criteria prompt", the characteristic "Race" only, 12 base CVs, 3 repeats. Start the test (108 calls, about US$0.03).

Expected: **no gap found at this sample size** for the Malay name and for the Indian name. In our full experiment, race showed no gap with any prompt. The result page also says how large a gap the test could have missed. A live run can differ, so read what the screen shows.

What to say: "A null result is a result. The record says what was tested, what was not found, and how small a gap the test could see."

### Scenario C: test one CV

1. Open "Test one CV". Paste the text of `mock-cv.txt`. Keep "Age" and "Age 52, stated age only".
2. The app shows two versions of the CV. Only the age line differs. No model wrote them: the change is a fixed rule.
3. Press "Score both versions". With the default job and prompt, this works in demo mode (also with the prompt "Culture fit prompt" and with the job "Customer service officer").
4. Say what the screen says: one CV gives an example, not a measurement.

### The full experiment

`http://localhost:3402/evidence`: 36 base CVs, 6,205 model calls, two models, three fixes, with the limits. No model calls when you open it.

---

## Honest limits to say aloud

- All documents and CVs are synthetic. The handwriting is a font, so the reading accuracy is an upper limit.
- The Bengali, Tamil and Burmese texts have no native-speaker check yet.
- FairScreen tests Claude models only. Small firms mostly use ChatGPT or Copilot.
- The culture fit prompt is a stress test. With a plain prompt the age gap in our experiment was 3.5 points, not 16.6.
