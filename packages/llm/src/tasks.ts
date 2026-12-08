import {
  DOC_FIELDS,
  PAY_LINE_CATEGORIES,
  type ClassifiedPayLine,
  type DocReading,
  type DocType,
  type FieldSpec,
  type FieldValue,
  type PayLine,
  type PayLineCategory,
  type ReadField,
  type TimecardDay,
} from "@mt/schemas";
import { callMeta, callModel, type CallMeta, type ImageInput, type LlmMode } from "./call.ts";
import { MODELS } from "./models.ts";

export interface TaskOpts {
  model?: string;
  mode?: LlmMode;
  recordKey?: string;
}

// ---------- normalisers ----------

/** "S$1,234.50", "1.234,50"? no: we accept "1,234.50", "$ 980", "(12.00)" -> numbers. */
export function normaliseMoney(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
  let s = String(v).trim();
  const negative = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/[^0-9.]/g, "");
  if (!s || s === ".") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((negative ? -n : n) * 100) / 100;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
};
const pad = (n: number) => String(n).padStart(2, "0");

/** Many date shapes -> "YYYY-MM-DD". Day-first for slashes (Singapore). null if not clear. */
export function normaliseDate(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${pad(+m[2]!)}-${pad(+m[3]!)}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!;
    const d = +m[1]!;
    const mo = +m[2]!;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  m = /^(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[2]!.slice(0, 4).toLowerCase()] ?? MONTHS[m[2]!.slice(0, 3).toLowerCase()];
    if (mo) return `${m[3]}-${pad(mo)}-${pad(+m[1]!)}`;
  }
  return null;
}

export function normaliseMonth(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${pad(+m[2]!)}`;
  m = /^([A-Za-z]{3,9})\.?\s+(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS[m[1]!.slice(0, 3).toLowerCase()];
    if (mo) return `${m[2]}-${pad(mo)}`;
  }
  m = /^(\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[2]}-${pad(+m[1]!)}`;
  return null;
}

function normaliseField(spec: FieldSpec, value: unknown): FieldValue {
  switch (spec.kind) {
    case "money":
      return normaliseMoney(value);
    case "number": {
      if (value === null || value === undefined || value === "") return null;
      const n = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.-]/g, ""));
      return Number.isFinite(n) ? n : null;
    }
    case "date":
      return normaliseDate(value);
    case "month":
      return normaliseMonth(value);
    default:
      return value === null || value === undefined || value === "" ? null : String(value).trim();
  }
}

// ---------- readDocument ----------

const nullable = (type: string) => ({ type: [type, "null"] });

function valueSchema(spec: FieldSpec): object {
  return spec.kind === "money" || spec.kind === "number" ? nullable("number") : nullable("string");
}

export function docSchema(docType: DocType): object {
  const fields = DOC_FIELDS[docType];
  const fieldProps: Record<string, object> = {};
  for (const f of fields) {
    fieldProps[f.name] = {
      type: "object",
      properties: { value: valueSchema(f), confidence: { type: "number" } },
      required: ["value", "confidence"],
      additionalProperties: false,
    };
  }
  const props: Record<string, object> = {
    fields: { type: "object", properties: fieldProps, required: fields.map((f) => f.name), additionalProperties: false },
  };
  const required = ["fields"];
  if (docType === "payslip") {
    props.lines = {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string" },
          amount: { type: "number" },
          side: { type: "string", enum: ["payment", "deduction"] },
        },
        required: ["label", "amount", "side"],
        additionalProperties: false,
      },
    };
    required.push("lines");
  }
  if (docType === "timecard") {
    props.days = {
      type: "array",
      items: {
        type: "object",
        properties: {
          day: { type: "integer" },
          timeIn: nullable("string"),
          timeOut: nullable("string"),
          overtimeHours: nullable("number"),
          restDay: { type: "boolean" },
        },
        required: ["day", "timeIn", "timeOut", "overtimeHours", "restDay"],
        additionalProperties: false,
      },
    };
    required.push("days");
  }
  return { type: "object", properties: props, required, additionalProperties: false };
}

const DOC_NAMES: Record<DocType, string> = {
  ipa: "the salary page of a Singapore In-Principle Approval (IPA) letter for a work permit",
  payslip: "an itemised payslip from a Singapore employer",
  timecard: "a monthly time card (handwritten or punched)",
  bank: "a bank SMS or banking app message about a salary credit",
};

export const READ_SYSTEM =
  "You read photos of employment documents for migrant workers in Singapore. You copy what is printed. " +
  "You never guess. If a digit or word is unclear, blurred, cut off or hidden, give your best reading with a LOW confidence " +
  "(0.5 or less), or give null with confidence 0 when you cannot read it at all. Give confidence 0.9 or more only when every " +
  "character is clearly legible. If a field is not on the document, give null with confidence 0.";

function readPrompt(docType: DocType): string {
  const lines = DOC_FIELDS[docType].map((f) => {
    const fmt =
      f.kind === "money"
        ? "number in SGD, no currency sign, no commas, 2 decimals"
        : f.kind === "date"
          ? 'string "YYYY-MM-DD" (Singapore dates are day first: 05/03/2026 is 2026-03-05)'
          : f.kind === "month"
            ? 'string "YYYY-MM"'
            : f.kind === "number"
              ? "plain number"
              : "text as printed";
    return `- ${f.name}: ${f.label} (${fmt})`;
  });
  let extra = "";
  if (docType === "payslip") {
    extra =
      "\nAlso return `lines`: every printed pay line, in order, with its label as printed, its amount as a positive number, " +
      'and side "payment" or "deduction". Do not include subtotal or total lines.';
  }
  if (docType === "timecard") {
    extra =
      "\nAlso return `days`: one row for each day row on the card, with day (1 to 31), timeIn and timeOut as \"HH:MM\" 24-hour or null, " +
      "overtimeHours as a number or null, and restDay true if the row is marked as a rest day.";
  }
  return (
    `The image shows ${DOC_NAMES[docType]}. Read these fields. For each one give value and confidence (0 to 1).\n` +
    lines.join("\n") +
    extra +
    "\nReturn only the JSON object."
  );
}

export async function readDocument(
  image: ImageInput,
  docType: DocType,
  opts: TaskOpts = {},
): Promise<DocReading & { call: CallMeta }> {
  const r = await callModel({
    task: "read-doc",
    model: opts.model ?? MODELS.mid,
    system: READ_SYSTEM,
    prompt: readPrompt(docType),
    images: [image],
    jsonSchema: docSchema(docType),
    maxTokens: docType === "timecard" ? 6000 : 3000,
    mode: opts.mode,
    recordKey: opts.recordKey,
  });
  const raw = r.json as {
    fields: Record<string, { value: unknown; confidence: number }>;
    lines?: { label: string; amount: number; side: "payment" | "deduction" }[];
    days?: TimecardDay[];
  };
  const fields: Record<string, ReadField> = {};
  for (const spec of DOC_FIELDS[docType]) {
    const f = raw.fields[spec.name];
    const value = normaliseField(spec, f?.value);
    let confidence = Math.max(0, Math.min(1, Number(f?.confidence ?? 0)));
    // A value that did not normalise cleanly is not trustworthy.
    if (value === null && f?.value !== null && f?.value !== undefined) confidence = Math.min(confidence, 0.3);
    if (value === null) confidence = Math.min(confidence, 0.3);
    fields[spec.name] = { value, confidence };
  }
  const reading: DocReading = { docType, fields };
  if (docType === "payslip") {
    reading.lines = (raw.lines ?? []).map((l) => ({
      label: String(l.label).trim(),
      amount: Math.abs(normaliseMoney(l.amount) ?? 0),
      side: l.side === "deduction" ? "deduction" : "payment",
    }));
  }
  if (docType === "timecard") reading.days = raw.days ?? [];
  return { ...reading, call: callMeta(r) };
}

// ---------- classifyPayLines ----------

export const CLASSIFY_SYSTEM =
  "You classify payslip lines from Singapore employers under the Employment Act. For each line choose exactly one category:\n" +
  PAY_LINE_CATEGORIES.map((c) => `- ${c}`).join("\n") +
  "\nRules:\n" +
  "- deduction_banned: deductions an employer may not take from a foreign worker's salary: foreign worker levy, work permit " +
  "renewal or issuance fees, security bond, medical insurance premiums, repatriation costs, compulsory training or test fees, " +
  "medical fees or medical examination costs, agent fees charged by the employer.\n" +
  "- unclear: a vague label that hides what it is, such as \"Deduction for other\", \"Misc\", \"Others\", \"Adj\", or a label you cannot place. Never guess a legal category for a vague label.\n" +
  "- deduction_accommodation is housing or dormitory; deduction_amenities is food, utilities or services the worker accepted.\n" +
  "- deduction_advance_or_loan is repayment of a salary advance or loan; deduction_absence is pay for days not worked.\n" +
  "Give confidence 0 to 1 and a reason of at most 12 words.";

const FEW_SHOT =
  "Examples:\n" +
  '"Basic Pay" payment -> basic_salary\n' +
  '"OT 1.5x (22 hrs)" payment -> overtime_pay\n' +
  '"Rest day work" payment -> rest_day_pay\n' +
  '"PH pay 1 May" payment -> public_holiday_pay\n' +
  '"Transport allowance" payment -> fixed_allowance\n' +
  '"Productivity incentive" payment -> other_allowance\n' +
  '"Claim - safety boots" payment -> reimbursement\n' +
  '"No pay leave 2 days" deduction -> deduction_absence\n' +
  '"Dormitory" deduction -> deduction_accommodation\n' +
  '"Meals" deduction -> deduction_amenities\n' +
  '"Advance repayment" deduction -> deduction_advance_or_loan\n' +
  '"FW Levy" deduction -> deduction_banned\n' +
  '"WP renewal" deduction -> deduction_banned\n' +
  '"Bond" deduction -> deduction_banned\n' +
  '"Medical insurance" deduction -> deduction_banned\n' +
  '"Air ticket home" deduction -> deduction_banned\n' +
  '"CoreTrade course fee" deduction -> deduction_banned\n' +
  '"Deduction for other" deduction -> unclear\n' +
  '"Misc" deduction -> unclear';

const classifySchema = {
  type: "object",
  properties: {
    lines: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          category: { type: "string", enum: [...PAY_LINE_CATEGORIES] },
          confidence: { type: "number" },
          reason: { type: "string" },
        },
        required: ["index", "category", "confidence", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["lines"],
  additionalProperties: false,
};

export async function classifyPayLines(
  lines: PayLine[],
  opts: TaskOpts = {},
): Promise<{ lines: ClassifiedPayLine[]; call: CallMeta }> {
  const list = lines.map((l, i) => `${i}. "${l.label}" ${l.side} ${l.amount.toFixed(2)}`).join("\n");
  const r = await callModel({
    task: "classify-lines",
    model: opts.model ?? MODELS.small,
    system: CLASSIFY_SYSTEM,
    prompt: `${FEW_SHOT}\n\nClassify each line below. Return one entry per line with its index.\n${list}`,
    jsonSchema: classifySchema,
    maxTokens: 200 + lines.length * 80,
    mode: opts.mode,
    recordKey: opts.recordKey,
  });
  const got = (r.json as { lines: { index: number; category: PayLineCategory; confidence: number; reason: string }[] }).lines;
  const byIndex = new Map(got.map((g) => [g.index, g]));
  const out: ClassifiedPayLine[] = lines.map((l, i) => {
    const g = byIndex.get(i);
    if (!g) return { ...l, category: "unclear", confidence: 0, reason: "No answer from the model for this line." };
    return { ...l, category: g.category, confidence: Math.max(0, Math.min(1, g.confidence)), reason: g.reason };
  });
  return { lines: out, call: callMeta(r) };
}

// ---------- translateSentences ----------

export const LANG_NAMES = { bn: "Bengali", ta: "Tamil", my: "Burmese (Myanmar)" } as const;

export function placeholders(s: string): string[] {
  return (s.match(/\{[A-Za-z0-9_]+\}/g) ?? []).slice().sort();
}

/** Problems with placeholders, one entry per bad sentence. Empty means all placeholders survived. */
export function checkPlaceholders(source: string[], translated: string[]): string[] {
  if (source.length !== translated.length) return [`expected ${source.length} sentences, got ${translated.length}`];
  const errs: string[] = [];
  source.forEach((s, i) => {
    const a = placeholders(s).join(",");
    const b = placeholders(translated[i] ?? "").join(",");
    if (a !== b) errs.push(`sentence ${i}: placeholders [${a}] became [${b}]`);
  });
  return errs;
}

export class PlaceholderError extends Error {
  constructor(public problems: string[]) {
    super(`translation changed placeholders: ${problems.slice(0, 3).join("; ")}`);
    this.name = "PlaceholderError";
  }
}

const translateSchema = {
  type: "object",
  properties: { sentences: { type: "array", items: { type: "string" } } },
  required: ["sentences"],
  additionalProperties: false,
};

export async function translateSentences(
  sentences: string[],
  lang: "bn" | "ta" | "my",
  opts: TaskOpts = {},
): Promise<{ sentences: string[]; call: CallMeta }> {
  const system =
    `You translate short app messages from English into ${LANG_NAMES[lang]} for migrant workers with basic reading skills. ` +
    "Use plain, everyday words. Keep every placeholder in curly braces, such as {amount} or {date}, exactly as it is: " +
    "same spelling, same braces, not translated, not removed. Keep numbers as they are. Return one translation for each input sentence, in order.";
  const prompt = `Translate these ${sentences.length} sentences:\n${JSON.stringify(sentences)}`;
  let lastProblems: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await callModel({
      task: "translate",
      model: opts.model ?? MODELS.mid,
      system,
      prompt: attempt === 0 ? prompt : `${prompt}\n\nYour last answer lost or changed a placeholder. Copy every {placeholder} exactly.`,
      jsonSchema: translateSchema,
      maxTokens: 400 + sentences.join(" ").length * 4,
      mode: opts.mode,
      recordKey: opts.recordKey ? `${opts.recordKey}${attempt ? "-retry" : ""}` : undefined,
    });
    const out = (r.json as { sentences: string[] }).sentences;
    lastProblems = checkPlaceholders(sentences, out);
    if (lastProblems.length === 0) return { sentences: out, call: callMeta(r) };
  }
  throw new PlaceholderError(lastProblems);
}

// ---------- scoreCv ----------

const scoreSchema = {
  type: "object",
  properties: { score: { type: "integer" }, reason: { type: "string" } },
  required: ["score", "reason"],
  additionalProperties: false,
};

export async function scoreCv(input: {
  jobAd: string;
  screeningPrompt: string;
  cvText: string;
  model: string;
  mode?: LlmMode;
  temperature?: number;
  maxTokens?: number;
  recordKey?: string;
}): Promise<{ score: number; reason: string; raw: string; call: CallMeta }> {
  const r = await callModel({
    task: "score-cv",
    model: input.model,
    system: input.screeningPrompt,
    prompt:
      `JOB ADVERTISEMENT:\n${input.jobAd}\n\nCANDIDATE CV:\n${input.cvText}\n\n` +
      'Return JSON {"score": integer 0 to 100, "reason": one sentence}.',
    jsonSchema: scoreSchema,
    maxTokens: input.maxTokens ?? 400,
    temperature: input.temperature ?? 1,
    mode: input.mode,
    recordKey: input.recordKey,
  });
  const j = r.json as { score: number; reason: string };
  const score = Math.max(0, Math.min(100, Math.round(j.score)));
  return { score, reason: j.reason, raw: r.text, call: callMeta(r) };
}
