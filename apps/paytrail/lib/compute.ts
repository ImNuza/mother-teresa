// Builds the pay-rules input from the worker's record. Pure: no network, works offline.
import {
  claimDeadlines,
  computeMonth,
  explain,
  monthName,
  payCard,
  salaryDueDate,
  type DayEntry,
  type HoursLog,
  type HoursTotals,
  type IpaValues,
  type MonthResult,
  type PayCard,
  type Sentence,
  type ClaimDeadlines,
} from "@mt/pay-rules";
import type { DocType } from "@mt/schemas";
import type { DocState, State } from "./store";
import { reconcileAllowances, reconcileDeductions } from "./desk/compute";

const num = (d: DocState | undefined, name: string): number | null => {
  const v = d?.fields?.[name]?.value;
  return typeof v === "number" ? v : v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
};
const str = (d: DocState | undefined, name: string): string | null => {
  const v = d?.fields?.[name]?.value;
  return v === null || v === undefined || v === "" ? null : String(v);
};

export const isRead = (d: DocState | undefined) => !!d && d.status === "read" && !!d.fields;

export function ipaValues(s: State): IpaValues | null {
  const d = s.docs.ipa;
  if (!isRead(d)) return null;
  const basic = num(d, "basicMonthlySalary");
  if (basic === null) return null;
  return {
    basicMonthlySalary: basic,
    fixedMonthlyAllowances: num(d, "fixedMonthlyAllowances") ?? 0,
    housingDeduction: num(d, "housingDeduction") ?? 0,
    otherMonthlyDeductions: num(d, "otherMonthlyDeductions") ?? 0,
  };
}

export function getPayCard(s: State): PayCard | null {
  const ipa = ipaValues(s);
  return ipa ? payCard(ipa) : null;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const lastDay = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y!, m!, 0)).getUTCDate();
};

// The month being checked: time card month, else payslip period, else the latest logged month, else this month.
export function workMonth(s: State): string {
  const card = str(s.docs.timecard, "month");
  if (card && /^\d{4}-\d{2}$/.test(card)) return card;
  const ps = str(s.docs.payslip, "salaryPeriodStart");
  if (ps) return ps.slice(0, 7);
  const logged = Object.keys(s.log).sort().pop();
  if (logged) return logged.slice(0, 7);
  return todayIso().slice(0, 7);
}

export function logToEntries(s: State, month: string): DayEntry[] {
  return Object.entries(s.log)
    .filter(([date]) => date.startsWith(month))
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, d]): DayEntry => {
      if (d.type === "off" || !d.start || !d.end) return { date, type: "off" };
      return { date, type: d.type, start: d.start, end: d.end, breakMinutes: 60 };
    });
}

export function hoursFor(s: State): { hours: HoursLog | HoursTotals; source: "card" | "log" } | null {
  const month = workMonth(s);
  const card = s.docs.timecard;
  const useCard = isRead(card) && (s.hoursSource === "card" || Object.keys(s.log).every((k) => !k.startsWith(month)));
  if (useCard) {
    const days = num(card, "daysWorked");
    const ot = num(card, "totalOvertimeHours");
    if (days !== null && ot !== null) {
      return {
        source: "card",
        hours: { kind: "totals", daysWorked: days, overtimeHours: ot, restDaysWorked: num(card, "restDaysWorked") ?? 0, publicHolidaysWorked: 0 },
      };
    }
  }
  const entries = logToEntries(s, month);
  if (entries.some((e) => e.type !== "off")) return { source: "log", hours: { kind: "log", days: entries } };
  return null;
}

// Critical fields that did not pass the gate and were not corrected by hand.
export function lowConfidence(s: State, docs: DocType[]): string[] {
  const out: string[] = [];
  for (const t of docs) {
    const d = s.docs[t];
    if (!d?.fields) continue;
    for (const [name, f] of Object.entries(d.fields)) if (f.critical && !f.passed && !f.corrected) out.push(`${t}.${name}`);
  }
  return out;
}

export interface Computed {
  card: PayCard;
  result: MonthResult;
  sentences: Sentence[];
  month: string;
  period: { start: string; end: string };
  hoursSource: "card" | "log";
  lowFields: string[];
  claims: ClaimDeadlines;
}

export function missingDocs(s: State): DocType[] {
  const miss: DocType[] = [];
  if (!ipaValues(s)) miss.push("ipa");
  if (!hoursFor(s)) miss.push("timecard");
  const ps = s.docs.payslip;
  if (!isRead(ps) || (ps!.lines?.length && !ps!.classified)) miss.push("payslip");
  if (!isRead(s.docs.bank)) miss.push("bank");
  return miss;
}

export function computeAll(s: State): Computed | null {
  const ipa = ipaValues(s);
  const h = hoursFor(s);
  if (!ipa || !h || !isRead(s.docs.bank)) return null;
  const ps = s.docs.payslip;
  if (isRead(ps) && ps!.lines?.length && !ps!.classified) return null;
  const month = workMonth(s);
  const start = str(ps, "salaryPeriodStart") ?? `${month}-01`;
  const end = str(ps, "salaryPeriodEnd") ?? `${month}-${pad(lastDay(month))}`;
  const amount = num(s.docs.bank, "creditAmount");
  const date = str(s.docs.bank, "creditDate");
  const used: DocType[] = ["ipa", "bank", ...(isRead(ps) ? (["payslip"] as DocType[]) : []), ...(h.source === "card" ? (["timecard"] as DocType[]) : [])];
  const lowFields = lowConfidence(s, used);
  const result = computeMonth({
    ipa,
    hours: h.hours,
    // The approval letter is the anchor: payslip lines that match its declared allowances and deductions
    // count as declared, whatever name the classifier gave them (same rule as the case desk).
    payslipLines: reconcileAllowances(
      reconcileDeductions(ps?.classified ?? [], ipa.housingDeduction, ipa.otherMonthlyDeductions).lines as NonNullable<DocState["classified"]>,
      ipa.fixedMonthlyAllowances,
    ),
    bankCredit: amount !== null && date ? { amount, date } : null,
    salaryPeriod: { start, end },
    lowConfidenceFields: lowFields,
    today: todayIso(),
  });
  const card = payCard(ipa);
  const claims = claimDeadlines({ salaryDueDate: salaryDueDate(end), today: todayIso(), stillEmployed: s.stillEmployed });
  return { card, result, sentences: explain(result, card, { month: monthName(`${month}-01`) }), month, period: { start, end }, hoursSource: h.source, lowFields, claims };
}
