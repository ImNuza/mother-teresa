// @mt/sample-docs: synthetic pay document images with known true values. SAMPLE DATA ONLY.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { DocTruth, DocType } from "@mt/schemas";
import type { CaseType, Worker } from "./world.ts";

export type { CaseType, Worker, MonthTruth, IpaValues, PayslipTruth, BankTruth, LabelAmount } from "./world.ts";

export interface SampleDocTruth extends DocTruth {
  inReadingTest: boolean;
  split?: "calibration" | "test";
  meta: { ink: "typed" | "hand"; layout: number; caseType: CaseType | null; heavyBlur: boolean; sample: true };
}

export interface WorkersFile {
  sample: true;
  seed: number;
  note: string;
  workers: Worker[];
  demoWorkers: Worker[];
}

export const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "out");

export function loadManifest(): SampleDocTruth[] {
  return JSON.parse(readFileSync(join(OUT_DIR, "manifest.json"), "utf8"));
}

export function loadWorkers(): WorkersFile {
  return JSON.parse(readFileSync(join(OUT_DIR, "workers.json"), "utf8"));
}

let cache: Map<string, SampleDocTruth> | null = null;
// Absolute path of the image for a document id.
export function docPath(id: string): string {
  if (!cache) cache = new Map(loadManifest().map((d) => [d.id, d]));
  const d = cache.get(id);
  if (!d) throw new Error(`Unknown sample document id: ${id}`);
  return join(OUT_DIR, d.file);
}

// The curated demo set (paths relative to out/). Truth is in out/demo/demo.json.
export const DEMO_SET = {
  rahim: {
    workerId: "D001",
    month: "2026-11",
    files: { ipa: "demo/ipa.png", payslip: "demo/payslip.png", timecard: "demo/timecard.png", bank: "demo/bank.png" } as Record<DocType, string>,
  },
  correct: {
    workerId: "D002",
    month: "2026-11",
    files: { ipa: "demo/correct/ipa.png", payslip: "demo/correct/payslip.png", timecard: "demo/correct/timecard.png", bank: "demo/correct/bank.png" } as Record<DocType, string>,
  },
  lowconf: {
    workerId: "D003",
    month: "2026-11",
    files: { ipa: "demo/lowconf/ipa.png", payslip: "demo/lowconf/payslip.png", timecard: "demo/lowconf/timecard.png", bank: "demo/lowconf/bank.png" } as Record<DocType, string>,
    expectLowConfidence: ["timecard"] as DocType[],
  },
  truthFile: "demo/demo.json",
} as const;
