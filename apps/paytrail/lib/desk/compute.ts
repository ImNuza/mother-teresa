// Pure table logic for the case officer desk. Runs in the browser (edits recompute) and in the script.
import { DOC_FIELDS, type DocType, type FieldValue, type PayLineCategory } from "@mt/schemas";
import { computeMonth, round2, type MonthResult, type PayslipLine } from "./deps.ts";
import { judgeField, type Gate } from "./gate-logic.ts";
import type { DocResult, TruthMonth } from "./types.ts";

export type Status = "underpaid" | "paid_in_full" | "needs_check";
export const STATUS_TEXT: Record<Status, string> = {
  underpaid: "Underpaid",
  paid_in_full: "Paid in full",
  needs_check: "Needs a human check",
};

export const DOC_NAME: Record<DocType, string> = { ipa: "IPA", payslip: "payslip", timecard: "time card", bank: "bank message" };

// Officer edits. Key: `${docId}|${field}` -> value, or `${docId}|line|${index}` -> category.
export type Edits = Record<string, FieldValue>;
export const fieldKey = (docId: string, field: string) => `${docId}|${field}`;
export const lineKey = (docId: string, i: number) => `${docId}|line|${i}`;

export interface FieldView {
  docId: string;
  docType: DocType;
  name: string;
  label: string;
  critical: boolean;
  value: FieldValue;
  confidence: number;
  secondValue?: FieldValue;
  agree: boolean | null;
  accepted: boolean;
  edited: boolean;
  reason: string | null;
}

export interface LineView {
  docId: string;
  index: number;
  label: string;
  amount: number;
  side: "payment" | "deduction";
  category: PayLineCategory;
  confidence: number;
  reason: string;
  edited: boolean;
  note?: string;
}

export interface CaseRow {
  key: string;
  workerId: string;
  month: string;
  status: Status;
  requiredNet: number;
  paid: number;
  owed: number;
  lateDays: number;
  minConfidence: number | null;
  checks: string[];
  result: MonthResult;
  fields: FieldView[];
  lines: LineView[];
  docs: DocResult[];
  truth?: TruthMonth;
}

const monthEnd = (month: string): string => {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, "0")}`;
};

// Monday to Saturday days in the month (the 6-day week of the sample employers).
export function workingDaysMonSat(month: string): number {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let c = 0;
  for (let d = 1; d <= n; d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() !== 0) c++;
  return c;
}

const num = (v: FieldValue | undefined): number => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : 0);

// IPA "other" deductions (meals, utilities, transport) read as amenities would use up the housing amount.
// When the housing amount is already used, an amenities line that fits the IPA "other" amount is taken as declared "other".
/**
 * The approval letter is the anchor for allowances too. When the allowance lines on the payslip together equal
 * the fixed monthly allowances declared on the IPA, each of them is a fixed allowance, whatever the classifier
 * called it. Without this, a declared allowance that the classifier calls "other allowance" is counted twice.
 */
export function reconcileAllowances<T extends { side: string; amount: number; category: PayLineCategory }>(lines: T[], fixedAllowances: number): T[] {
  const isAllowance = (l: T) => l.side === "payment" && (l.category === "fixed_allowance" || l.category === "other_allowance");
  const sum = lines.filter(isAllowance).reduce((a, l) => a + l.amount, 0);
  if (fixedAllowances <= 0 || Math.abs(sum - fixedAllowances) > 0.005) return lines;
  return lines.map((l) => (isAllowance(l) && l.category === "other_allowance" ? { ...l, category: "fixed_allowance" as PayLineCategory } : l));
}

const VAGUE_WORDS = ["other", "others", "misc", "miscellaneous", "sundry", "sundries", "adjustment", "adj", "claim", "deduction", "deduct", "deductions", "total", "less", "for", "site", "etc"];

/** True when a pay line label says nothing about what the money is for ("Deduction for other", "Misc", "Site claim"). */
export function isVagueLabel(label: string): boolean {
  const words = label.toLowerCase().replace(/[^a-z ]/g, " ").split(/\s+/).filter(Boolean);
  return words.length === 0 || words.every((w) => VAGUE_WORDS.includes(w));
}

export function reconcileDeductions(lines: PayslipLine[], housing: number, other: number): { lines: PayslipLine[]; notes: Map<number, string> } {
  const notes = new Map<number, string>();
  let housingLeft = housing - lines.filter((l) => l.side === "deduction" && l.category === "deduction_accommodation").reduce((a, l) => a + l.amount, 0);
  let otherLeft = other - lines.filter((l) => l.side === "deduction" && (l.category === "deduction_other_with_consent" || l.category === "deduction_cooperative")).reduce((a, l) => a + l.amount, 0);
  const out = lines.map((l, i) => {
    // A named deduction (for example "Transport") that the classifier could not place, and that fits the
    // other deductions declared on the approval letter, is a declared deduction. A vague name never passes.
    if (l.side === "deduction" && l.category === "unclear" && !isVagueLabel(l.label) && l.amount <= otherLeft + 0.005) {
      otherLeft -= l.amount;
      notes.set(i, "Named deduction that matches the other deductions declared on the IPA");
      return { ...l, category: "deduction_other_with_consent" as PayLineCategory };
    }
    if (l.side !== "deduction" || l.category !== "deduction_amenities") return l;
    if (l.amount <= housingLeft + 0.005) {
      housingLeft -= l.amount;
      return l;
    }
    if (l.amount <= otherLeft + 0.005) {
      otherLeft -= l.amount;
      notes.set(i, "Matches the other deductions declared on the IPA");
      return { ...l, category: "deduction_other_with_consent" as PayLineCategory };
    }
    return l;
  });
  return { lines: out, notes };
}

// A classified payslip line below this classifier confidence goes to a person, unless the approval letter anchors it.
export const LINE_CONFIDENCE = 0.9;
const DECLARED_DEDUCTIONS: PayLineCategory[] = ["deduction_accommodation", "deduction_amenities", "deduction_other_with_consent"];
const ALLOWANCES: PayLineCategory[] = ["fixed_allowance", "other_allowance"];

/**
 * Indexes of the classified payslip lines (payment side and deduction side) that need a person: classifier
 * confidence below 0.9, not set by hand, and not anchored by the approval letter. Lines are taken after
 * reconcileDeductions and reconcileAllowances. Anchors:
 * - the allowance lines together equal the fixed monthly allowances on the IPA;
 * - the housing, amenities and consented deductions together fit the deductions declared on the IPA.
 * An "unclear" deduction is left out here: the engine flags it itself.
 */
export function unsureLines(
  lines: { side: "payment" | "deduction"; category: PayLineCategory; amount: number; confidence: number; edited?: boolean }[],
  ipa: { fixedMonthlyAllowances: number; housingDeduction: number; otherMonthlyDeductions: number },
): number[] {
  const allowanceSum = lines.filter((l) => l.side === "payment" && ALLOWANCES.includes(l.category)).reduce((a, l) => a + l.amount, 0);
  const allowancesAnchored = ipa.fixedMonthlyAllowances > 0 && Math.abs(allowanceSum - ipa.fixedMonthlyAllowances) <= 0.005;
  const declaredSum = lines.filter((l) => l.side === "deduction" && DECLARED_DEDUCTIONS.includes(l.category)).reduce((a, l) => a + l.amount, 0);
  const deductionsAnchored = declaredSum <= ipa.housingDeduction + ipa.otherMonthlyDeductions + 0.005;
  const out: number[] = [];
  lines.forEach((l, i) => {
    if (l.edited || l.confidence >= LINE_CONFIDENCE) return;
    if (l.side === "deduction" && l.category === "unclear") return;
    if (l.side === "payment" && allowancesAnchored && ALLOWANCES.includes(l.category)) return;
    if (l.side === "deduction" && deductionsAnchored && DECLARED_DEDUCTIONS.includes(l.category)) return;
    out.push(i);
  });
  return out;
}

export interface BuildOpts {
  today: string;
  // Used only for the sample truth: cash paid, which no document shows.
  cashCredit?: { amount: number; date: string } | null;
}

// One worker-month: documents in, table row out.
export function buildCase(workerId: string, month: string, docs: DocResult[], gate: Gate, edits: Edits, opts: BuildOpts): CaseRow {
  const byType = (t: DocType) => docs.find((d) => d.docType === t && !d.error);
  const fields: FieldView[] = [];
  const checks: string[] = [];
  const low: string[] = [];

  const view = (t: DocType): Record<string, FieldView> => {
    const d = byType(t);
    const out: Record<string, FieldView> = {};
    const docId = d?.id ?? `${workerId}-${t === "ipa" ? "ipa" : `${month}-${t}`}-missing`;
    for (const spec of DOC_FIELDS[t]) {
      const p = d?.fields[spec.name];
      const s = d?.second?.fields[spec.name];
      const k = fieldKey(docId, spec.name);
      const edited = k in edits;
      const j = edited ? { accepted: true, agree: null, reason: null } : judgeField(gate, p, s, spec.kind);
      const fv: FieldView = {
        docId,
        docType: t,
        name: spec.name,
        label: spec.label,
        critical: spec.critical,
        value: edited ? edits[k] : (p?.value ?? null),
        confidence: edited ? 1 : (p?.confidence ?? 0),
        secondValue: s?.value,
        agree: j.agree,
        accepted: j.accepted,
        edited,
        reason: d || edited ? j.reason : "document missing",
      };
      out[spec.name] = fv;
      if (d || edited || t === "bank") fields.push(fv);
      if (d && spec.critical && !fv.accepted) {
        low.push(`${DOC_NAME[t]}.${spec.name}`);
        checks.push(`${spec.label.toLowerCase()} on the ${DOC_NAME[t]}: ${fv.reason}`);
      }
    }
    return out;
  };

  const ipa = view("ipa");
  const tc = view("timecard");
  const slip = view("payslip");
  const bank = view("bank");
  if (!byType("ipa")) {
    low.push("ipa");
    checks.push("no IPA salary page: the approved salary is unknown");
  }
  if (!byType("timecard")) {
    low.push("timecard");
    checks.push("no time card: hours are unknown");
  }

  const ipaValues = {
    basicMonthlySalary: num(ipa.basicMonthlySalary.value),
    fixedMonthlyAllowances: num(ipa.fixedMonthlyAllowances.value),
    housingDeduction: num(ipa.housingDeduction.value),
    otherMonthlyDeductions: num(ipa.otherMonthlyDeductions.value),
  };

  // Payslip lines, classified, with officer edits.
  const slipDoc = byType("payslip");
  const rawLines = slipDoc?.lines ?? [];
  const classified = slipDoc?.classified ?? [];
  let lines: PayslipLine[] = rawLines.map((l, i) => {
    const k = lineKey(slipDoc!.id, i);
    const c = classified[i];
    const cat = (k in edits ? edits[k] : (c?.category ?? "unclear")) as PayLineCategory;
    return { ...l, category: cat };
  });
  const rec = reconcileDeductions(lines, ipaValues.housingDeduction, ipaValues.otherMonthlyDeductions);
  lines = reconcileAllowances(rec.lines, ipaValues.fixedMonthlyAllowances);
  // No payslip: take the deductions declared on the IPA as taken, so the bank credit is compared with the declared net.
  const assumed: PayslipLine[] = [];
  if (!slipDoc) {
    if (ipaValues.housingDeduction > 0) assumed.push({ label: "Housing (declared on the IPA, assumed taken)", amount: ipaValues.housingDeduction, side: "deduction", category: "deduction_accommodation" });
    if (ipaValues.otherMonthlyDeductions > 0) assumed.push({ label: "Other deductions (declared on the IPA, assumed taken)", amount: ipaValues.otherMonthlyDeductions, side: "deduction", category: "deduction_other_with_consent" });
  }
  const lineViews: LineView[] = lines.map((l, i) => {
    const k = lineKey(slipDoc!.id, i);
    const c = classified[i];
    const edited = k in edits;
    return {
      docId: slipDoc!.id,
      index: i,
      label: l.label,
      amount: l.amount,
      side: l.side,
      category: l.category,
      confidence: edited ? 1 : (c?.confidence ?? 0),
      reason: edited ? "Set by the officer" : (c?.reason ?? ""),
      edited,
      note: rec.notes.get(i),
    };
  });
  for (const i of unsureLines(lineViews, ipaValues)) {
    const lv = lineViews[i]!;
    low.push(`payslip.line.${lv.index}`);
    checks.push(`${lv.side === "deduction" ? "deduction" : "payment"} "${lv.label}": category unsure (${Math.round(lv.confidence * 100)}%)`);
  }

  // Unpaid absence from the time card rows: a non-rest day with no time in.
  const tcDoc = byType("timecard");
  const tcDays = tcDoc?.days ?? [];
  const absentDays = tcDays.length >= 28 ? tcDays.filter((d) => !d.timeIn && !d.restDay).length : 0;

  const bankDoc = byType("bank");
  const bankAmount = bank.creditAmount.value;
  const bankDate = bank.creditDate.value;
  let bankCredit: { amount: number; date: string; method?: "bank" | "cash" } | null = null;
  if (bankAmount !== null && typeof bankDate === "string" && bankDate) {
    bankCredit = { amount: num(bankAmount), date: bankDate };
  } else if (opts.cashCredit) {
    bankCredit = { ...opts.cashCredit, method: "cash" };
  } else if (!bankDoc) {
    low.push("bank");
    checks.push("no bank message: if the salary was paid in cash, enter the amount and date");
  }

  const result = computeMonth({
    ipa: ipaValues,
    hours: {
      kind: "totals",
      daysWorked: num(tc.daysWorked.value),
      overtimeHours: num(tc.totalOvertimeHours.value),
      restDaysWorked: num(tc.restDaysWorked.value),
      publicHolidaysWorked: 0,
      unpaidAbsenceDays: absentDays,
      workingDaysInMonth: workingDaysMonSat(month),
    },
    payslipLines: slipDoc ? lines : assumed,
    bankCredit,
    salaryPeriod: { start: `${month}-01`, end: monthEnd(month) },
    lowConfidenceFields: low,
    today: opts.today,
  });

  for (const f of result.flags) {
    if (f.code === "deduction_unclear") checks.push(`deduction "${f.values?.label ?? ""}" is unclear`);
    if (f.code === "deduction_not_declared") checks.push(f.message.replace(/\.$/, "").toLowerCase());
  }
  if (!slipDoc && byType("timecard")) checks.push("no payslip: computed from the IPA and the time card, with the IPA deductions taken as made");

  const verdict = result.verdict;
  const status: Status = verdict === "needs_check" ? "needs_check" : verdict === "underpaid" ? "underpaid" : "paid_in_full";
  const crit = fields.filter((f) => f.critical && (byType(f.docType) || f.edited));
  const minConfidence = crit.length ? Math.min(...crit.map((f) => f.confidence)) : null;
  const late = result.latePayment.salaryDaysLate;

  return {
    key: `${workerId}-${month}`,
    workerId,
    month,
    status,
    requiredNet: result.requiredNet,
    paid: result.paid,
    owed: Math.max(0, round2(result.difference)),
    lateDays: late && late > 0 ? late : 0,
    minConfidence,
    checks: [...new Set(checks)],
    result,
    fields,
    lines: lineViews,
    docs,
  };
}

// Groups documents by worker-month (the IPA joins every month of its worker) and builds every row.
export function buildRows(docs: DocResult[], gate: Gate, edits: Edits, opts: { today: string; truth?: TruthMonth[] }): CaseRow[] {
  const months = new Map<string, Set<string>>();
  for (const d of docs) {
    if (!months.has(d.workerId)) months.set(d.workerId, new Set());
    if (d.month) months.get(d.workerId)!.add(d.month);
  }
  const rows: CaseRow[] = [];
  for (const [w, ms] of months) {
    for (const m of [...ms].sort()) {
      const set = docs.filter((d) => d.workerId === w && (d.docType === "ipa" || d.month === m));
      const row = buildCase(w, m, set, gate, edits, { today: opts.today });
      row.truth = opts.truth?.find((t) => t.workerId === w && t.month === m);
      rows.push(row);
    }
  }
  return rows;
}

export interface Totals {
  rows: number;
  workers: number;
  confirmedOwed: number; // underpaid rows
  pendingOwed: number; // needs-check rows: computed owed amount that waits for a person
  required: number;
  paid: number;
  byStatus: Record<Status, number>;
  late: number;
}

export function totals(rows: CaseRow[]): Totals {
  const byStatus: Record<Status, number> = { underpaid: 0, paid_in_full: 0, needs_check: 0 };
  let confirmedOwed = 0;
  let pendingOwed = 0;
  let required = 0;
  let paid = 0;
  let late = 0;
  for (const r of rows) {
    byStatus[r.status]++;
    if (r.status === "underpaid") confirmedOwed += r.owed;
    if (r.status === "needs_check") pendingOwed += r.owed;
    required += r.requiredNet;
    paid += r.paid;
    if (r.lateDays > 0) late++;
  }
  return {
    rows: rows.length,
    workers: new Set(rows.map((r) => r.workerId)).size,
    confirmedOwed: round2(confirmedOwed),
    pendingOwed: round2(pendingOwed),
    required: round2(required),
    paid: round2(paid),
    byStatus,
    late,
  };
}

export interface Honest {
  total: number; // worker-months with a truth
  within: number; // computed owed within S$1 of the true owed
  sentToCheck: number;
  wrongNotFlagged: number;
  wrongFlagged: number;
  wrongRows: string[];
}

// Measured only on sample data, where the true values are known.
export function honestPanel(rows: CaseRow[]): Honest {
  const withTruth = rows.filter((r) => r.truth);
  let within = 0;
  let sentToCheck = 0;
  let wrongNotFlagged = 0;
  let wrongFlagged = 0;
  const wrongRows: string[] = [];
  for (const r of withTruth) {
    const ok = Math.abs(r.owed - r.truth!.owed) <= 1;
    if (ok) within++;
    if (r.status === "needs_check") sentToCheck++;
    if (!ok && r.status !== "needs_check") {
      wrongNotFlagged++;
      wrongRows.push(r.key);
    }
    if (!ok && r.status === "needs_check") wrongFlagged++;
  }
  return { total: withTruth.length, within, sentToCheck, wrongNotFlagged, wrongFlagged, wrongRows };
}

export type SortKey = "workerId" | "requiredNet" | "paid" | "owed" | "lateDays" | "minConfidence" | "status";

export function sortRows(rows: CaseRow[], key: SortKey, dir: 1 | -1): CaseRow[] {
  const order: Record<Status, number> = { underpaid: 0, needs_check: 1, paid_in_full: 2 };
  const val = (r: CaseRow): number | string => (key === "status" ? order[r.status] : key === "workerId" ? r.key : (r[key] ?? -1));
  return [...rows].sort((a, b) => {
    const x = val(a);
    const y = val(b);
    return (x < y ? -1 : x > y ? 1 : 0) * dir;
  });
}

const csvCell = (v: string | number | null): string => {
  const s = v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(rows: CaseRow[], meta: { source: string; model: string; date: string }): string {
  const head = ["worker", "month", "required_net_sgd", "paid_sgd", "owed_sgd", "late_days", "lowest_critical_confidence", "status", "needs_a_human_check"];
  const out = [
    `# PayTrail case desk export. Source: ${meta.source}. Model: ${meta.model}. Run date: ${meta.date}. SAMPLE DATA where the source says so.`,
    head.join(","),
  ];
  for (const r of rows) {
    out.push(
      [r.workerId, r.month, r.requiredNet.toFixed(2), r.paid.toFixed(2), r.owed.toFixed(2), r.lateDays, r.minConfidence === null ? "" : r.minConfidence.toFixed(2), STATUS_TEXT[r.status], r.checks.join("; ")]
        .map(csvCell)
        .join(","),
    );
  }
  const t = totals(rows);
  out.push(["TOTAL", "", t.required.toFixed(2), t.paid.toFixed(2), (t.confirmedOwed + t.pendingOwed).toFixed(2), "", "", `confirmed ${t.confirmedOwed.toFixed(2)}; waits for a check ${t.pendingOwed.toFixed(2)}`, ""].map(csvCell).join(","));
  return out.join("\n") + "\n";
}
