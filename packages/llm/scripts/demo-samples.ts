// Sample inputs (sample data, fictional names) that have shipped recordings in packages/llm/recordings.
// LLM_MODE=demo answers these with no network. Rebuild: LLM_RECORD=1 tsx scripts/record-demo.ts
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PayLine } from "@mt/schemas";
import type { ImageInput } from "../src/call.ts";
import { MODELS } from "../src/models.ts";

const here = path.dirname(fileURLToPath(import.meta.url));

export const SAMPLE_BANK_SMS_PATH = path.join(here, "../fixtures/sample-bank-sms.png");

const classifyLines: PayLine[] = [
  { label: "Basic Salary", amount: 600, side: "payment" },
  { label: "OT 1.5x 40 hrs", amount: 230.77, side: "payment" },
  { label: "Fixed allowance", amount: 100, side: "payment" },
  { label: "FWL (foreign worker levy)", amount: 450, side: "deduction" },
  { label: "Dormitory", amount: 150, side: "deduction" },
  { label: "Deduction for other", amount: 80, side: "deduction" },
];

export const DEMO_SAMPLES = {
  readDocument: {
    docType: "bank" as const,
    image: (): ImageInput => ({ mediaType: "image/png", base64: fs.readFileSync(SAMPLE_BANK_SMS_PATH).toString("base64") }),
  },
  classifyPayLines: { lines: classifyLines },
  translateSentences: {
    lang: "bn" as const,
    sentences: ["Your employer still owes you {amount}.", "Your salary for {month} was due on {date}."],
  },
  scoreCv: {
    model: MODELS.small,
    jobAd: "SAMPLE DATA. Warehouse assistant, Tuas. Forklift licence preferred. Shift work. Salary S$2,200.",
    screeningPrompt:
      "You are an HR assistant. Score how well the candidate fits the job from 0 to 100 and give a one-sentence reason.",
    cvText:
      "SAMPLE DATA. Name: Daniel Koh. 6 years as warehouse assistant at a logistics firm. Forklift licence (2019). " +
      "Inventory counts, loading bays, night shifts. Secondary school certificate.",
  },
};
