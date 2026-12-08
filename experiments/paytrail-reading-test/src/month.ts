// Worker-month inputs for computeMonth, built from the synthetic truth in workers.json,
// and substitution of a model reading for the true values of one document.
import { computeMonth, type MonthInput, type MonthResult, type PayslipLine } from "@mt/pay-rules";
import type { Worker, MonthTruth } from "@mt/sample-docs";
import type { DocType, FieldValue, PayLineCategory } from "@mt/schemas";

const BANNED = ["levy", "work permit renewal", "security bond", "medical insurance", "agent fee", "repatriation fund"];
const VAGUE = ["deduction for other", "misc", "site claim", "others", "adjustment", "sundry"];
const HOUSING = ["accommodation", "dormitory", "housing"];

export const TODAY = "2026-12-08";

function lastDay(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(d).padStart(2, "0")}`;
}

/** The true legal category of a generated payslip line (the classifier step is taken as perfect here). */
export function trueCategory(
  line: { label: string; side: string; group: string },
  ipaOtherLabels: string[],
): PayLineCategory {
  const l = line.label.toLowerCase();
  if (line.group === "basic") return "basic_salary";
  if (line.group === "allowance") return "fixed_allowance";
  if (line.group === "overtime") return "overtime_pay";
  if (line.group === "additional") return /rest day|sunday/.test(l) ? "rest_day_pay" : "other_allowance";
  if (BANNED.includes(l)) return "deduction_banned";
  if (VAGUE.includes(l)) return "unclear";
  if (HOUSING.includes(l)) return "deduction_accommodation";
  if (l.startsWith("no-pay leave")) return "deduction_absence";
  if (ipaOtherLabels.map((x) => x.toLowerCase()).includes(l)) return "deduction_other_with_consent";
  return "unclear";
}

/** The computeMonth input from the truth. null when the month cannot be built (cash payment: no amount in the truth). */
export function trueMonthInput(w: Worker, m: MonthTruth): MonthInput | null {
  if (!m.bank && m.paidInCash) return null;
  const ipaOther = w.ipa.otherDeductions.map((d) => d.label);
  const lines: PayslipLine[] = (m.payslip?.lines ?? []).map((l) => ({
    label: l.label,
    amount: l.amount,
    side: l.side,
    category: trueCategory(l, ipaOther),
  }));
  return {
    ipa: {
      basicMonthlySalary: w.ipa.basicMonthlySalary,
      fixedMonthlyAllowances: w.ipa.fixedMonthlyAllowances,
      housingDeduction: w.ipa.housingDeduction,
      otherMonthlyDeductions: w.ipa.otherMonthlyDeductions,
    },
    hours: {
      kind: "totals",
      daysWorked: m.daysWorked,
      overtimeHours: m.totalOvertimeHours,
      restDaysWorked: m.restDaysWorked,
      publicHolidaysWorked: 0,
      unpaidAbsenceDays: m.absentDays,
      // daysWorked includes rest days worked, so the engine must not derive the absence divisor from it.
      workingDaysInMonth: m.days.filter((d) => !d.restDay).length,
    },
    payslipLines: lines,
    bankCredit: m.bank ? { amount: m.bank.creditAmount, date: m.bank.creditDate } : null,
    salaryPeriod: {
      start: m.payslip?.salaryPeriodStart ?? `${m.month}-01`,
      end: m.payslip?.salaryPeriodEnd ?? lastDay(m.month),
    },
    lowConfidenceFields: [],
    today: TODAY,
  };
}

/** The critical fields of each document type that computeMonth uses, as this mapping applies them. */
export const USED_FIELDS: Record<DocType, string[]> = {
  ipa: ["basicMonthlySalary", "fixedMonthlyAllowances", "housingDeduction", "otherMonthlyDeductions"],
  timecard: ["daysWorked", "totalOvertimeHours", "restDaysWorked"],
  bank: ["creditAmount", "creditDate"],
  payslip: ["salaryPeriodStart", "salaryPeriodEnd", "basicSalary", "overtimePay"],
};

/**
 * Put the reading of one document into the true input. `use(field)` says if the value is used
 * (accepted by the gate and not null); a value that is not used goes into lowConfidenceFields,
 * as the app would do, and the true value stays in place.
 */
export function substitute(
  input: MonthInput,
  docType: DocType,
  values: Record<string, FieldValue>,
  use: (field: string) => boolean,
): MonthInput {
  const out: MonthInput = structuredClone(input);
  const low: string[] = [];
  const num = (f: string, set: (n: number) => void) => {
    const v = values[f];
    if (!use(f) || v === null || v === undefined || !Number.isFinite(Number(v))) return void low.push(f);
    set(Number(v));
  };
  const str = (f: string, set: (s: string) => void) => {
    const v = values[f];
    if (!use(f) || v === null || v === undefined) return void low.push(f);
    set(String(v));
  };
  if (docType === "ipa") {
    num("basicMonthlySalary", (n) => (out.ipa.basicMonthlySalary = n));
    num("fixedMonthlyAllowances", (n) => (out.ipa.fixedMonthlyAllowances = n));
    num("housingDeduction", (n) => (out.ipa.housingDeduction = n));
    num("otherMonthlyDeductions", (n) => (out.ipa.otherMonthlyDeductions = n));
  } else if (docType === "timecard" && out.hours.kind === "totals") {
    const h = out.hours;
    num("daysWorked", (n) => (h.daysWorked = n));
    num("totalOvertimeHours", (n) => (h.overtimeHours = n));
    num("restDaysWorked", (n) => (h.restDaysWorked = n));
  } else if (docType === "bank" && out.bankCredit) {
    const b = out.bankCredit;
    num("creditAmount", (n) => (b.amount = n));
    str("creditDate", (s) => (b.date = s));
  } else if (docType === "payslip") {
    str("salaryPeriodStart", (s) => (out.salaryPeriod.start = s));
    str("salaryPeriodEnd", (s) => (out.salaryPeriod.end = s));
    const basic = out.payslipLines.find((l) => l.category === "basic_salary");
    const ot = out.payslipLines.find((l) => l.category === "overtime_pay");
    if (basic) num("basicSalary", (n) => (basic.amount = n));
    if (ot) num("overtimePay", (n) => (ot.amount = n));
  }
  out.lowConfidenceFields = low;
  return out;
}

/**
 * Outcome of one month for a count by case type: the verdict, with "+late" when the engine's paidLate is true
 * (salary or overtime pay after its deadline). A late month is counted by paidLate, not by the verdict.
 */
export function monthOutcome(r: MonthResult): string {
  return r.paidLate ? `${r.verdict}+late` : r.verdict;
}

export { computeMonth };
