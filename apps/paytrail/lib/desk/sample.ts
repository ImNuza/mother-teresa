// Server only. The 40 synthetic workers of @mt/sample-docs (SAMPLE DATA) as desk documents, and their truth.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DocTruth, DocType, PayLineCategory, ReadField } from "@mt/schemas";
import { buildCase } from "./compute.ts";
import { DEFAULT_GATE } from "./gate-logic.ts";
import { sampleOutDir } from "./paths.ts";
import type { DocItem, DocResult, TruthMonth } from "./types.ts";

interface SampleWorkerMonth {
  month: string;
  caseType: string;
  payslip: { netPay: number } | null;
  bank: { creditAmount: number } | null;
  paidInCash: boolean;
  actualPaymentDate: string;
  expected: { netPay: number };
}
interface SampleWorker {
  id: string;
  months: SampleWorkerMonth[];
}

let manifestCache: DocTruth[] | null = null;
export function manifest(): DocTruth[] {
  if (!manifestCache) manifestCache = JSON.parse(readFileSync(join(sampleOutDir(), "manifest.json"), "utf8")) as DocTruth[];
  return manifestCache;
}
export function sampleWorkers(): SampleWorker[] {
  return (JSON.parse(readFileSync(join(sampleOutDir(), "workers.json"), "utf8")) as { workers: SampleWorker[] }).workers;
}

const STYLE_FOR: Record<DocType, string> = { ipa: "clean", payslip: "clean", timecard: "handwriting", bank: "clean" };

// Latest month of each worker; the handwriting time card and the clean style of the other documents.
export function sampleDocItems(limit?: number): { items: DocItem[]; truth: TruthMonth[] } {
  const all = manifest();
  const byId = new Map(all.map((d) => [d.id, d]));
  const workers = sampleWorkers().slice(0, limit ?? undefined);
  const items: DocItem[] = [];
  const truth: TruthMonth[] = [];
  for (const w of workers) {
    const m = w.months[w.months.length - 1];
    const ids = [`${w.id}-ipa-${STYLE_FOR.ipa}`, ...(["payslip", "timecard", "bank"] as DocType[]).map((t) => `${w.id}-${m.month}-${t}-${STYLE_FOR[t]}`)];
    const docs: DocResult[] = [];
    for (const id of ids) {
      const d = byId.get(id);
      if (!d) continue;
      items.push({ id: d.id, workerId: w.id, month: d.docType === "ipa" ? null : m.month, docType: d.docType, style: d.style, image: `/api/desk/doc/${encodeURIComponent(d.id)}` });
      docs.push(truthDoc(d, m.month));
    }
    const cash = m.paidInCash ? { amount: m.payslip?.netPay ?? m.expected.netPay, date: m.actualPaymentDate } : null;
    const row = buildCase(w.id, m.month, docs, DEFAULT_GATE, {}, { today: "2026-12-08", cashCredit: cash });
    truth.push({ workerId: w.id, month: m.month, caseType: m.caseType, requiredNet: row.requiredNet, paid: row.paid, owed: row.owed, verdict: row.result.verdict });
  }
  return { items, truth };
}

export function imageFor(id: string): { mediaType: "image/png" | "image/jpeg"; base64: string; bytes: Buffer } {
  const d = manifest().find((x) => x.id === id);
  if (!d) throw new Error(`Unknown sample document ${id}`);
  const bytes = readFileSync(join(sampleOutDir(), d.file));
  return { mediaType: d.file.endsWith(".png") ? "image/png" : "image/jpeg", base64: bytes.toString("base64"), bytes };
}

// ---- truth as a "reading" with confidence 1 ----

const HOUSING = /accommodation|dormitory|housing/i;
const AMENITY = /^(meals|utilities|transport)$/i;
const BANNED = /levy|work permit renewal|security bond|medical insurance|agent fee|repatriation/i;
const VAGUE = /deduction for other|misc|site claim|^others$|adjustment|sundry/i;

export function truthCategory(label: string, side: "payment" | "deduction"): PayLineCategory {
  if (side === "payment") {
    if (/basic/i.test(label)) return "basic_salary";
    if (/overtime|ot pay/i.test(label)) return "overtime_pay";
    if (/rest day|sunday/i.test(label)) return "rest_day_pay";
    if (/allowance/i.test(label)) return "fixed_allowance";
    return "other_allowance";
  }
  if (/no-pay leave|no pay leave/i.test(label)) return "deduction_absence";
  if (HOUSING.test(label)) return "deduction_accommodation";
  if (AMENITY.test(label.trim())) return "deduction_amenities";
  if (BANNED.test(label)) return "deduction_banned";
  if (VAGUE.test(label)) return "unclear";
  return "unclear";
}

function truthDoc(d: DocTruth, month: string): DocResult {
  const fields: Record<string, ReadField> = {};
  for (const [k, v] of Object.entries(d.fields)) fields[k] = { value: v, confidence: 1 };
  return {
    id: d.id,
    workerId: d.workerId,
    month: d.docType === "ipa" ? null : month,
    docType: d.docType,
    model: "truth",
    fields,
    lines: d.lines,
    days: d.days,
    classified: d.lines?.map((l) => ({ ...l, category: truthCategory(l.label, l.side), confidence: 1, reason: "truth" })),
    calls: { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 },
  };
}
