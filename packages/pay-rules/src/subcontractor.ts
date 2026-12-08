import type { PayLineCategory } from "@mt/schemas";
import { salaryDueDate, TOLERANCE, MAX_MONTH_OVERTIME } from "./month.ts";
import { daysBetween, money, round2 } from "./util.ts";

export interface SubWorkerMonth {
  workerId: string;
  requiredPay: number; // net pay required from attendance and the approval letter (for example computeMonth().requiredNet)
  attendanceOvertimeHours: number;
  paidOvertimeHours?: number | null; // from the payslip; null = not shown
  payment: { method: "bank"; amount: number; date: string } | { method: "cash"; amount: number; date?: string } | null;
  deductionCategories: PayLineCategory[]; // categories of the deduction lines on this worker's payslip
}

export interface SubcontractorMonth {
  month: string; // YYYY-MM
  salaryPeriodEnd: string; // YYYY-MM-DD
  workers: SubWorkerMonth[];
  confirmations?: { received: number; notReceived: number };
}

export type Level = "green" | "amber" | "red";

export interface SubcontractorSignals {
  month: string;
  crewSize: number;
  latePaidCount: number;
  latePaidShare: number;
  latePaidShareByMonth: { month: string; share: number }[];
  latePayDrift: boolean; // late share rose month on month over the last 3 months, or stayed at or above the amber level 2 months running
  cashShare: number;
  cashShareBefore: number | null; // mean of earlier months; null = no earlier month
  cashSwitch: number | null; // cashShare - cashShareBefore, in share points
  overtimeGap: number | null; // 1 - paid overtime / attendance overtime; null = no paid overtime shown
  overtimeAtCapShare: number; // share of workers with paid overtime exactly 72 hours
  unclearOrBannedShare: number; // share of payslips with an unclear or banned deduction
  bannedCount: number;
  shortPaidCount: number;
  shortPaidShare: number;
  shortfallTotal: number;
  shortfallMean: number;
  notReceivedShare: number | null; // null = hidden (crew under 10) or no confirmations
  confirmationsHidden: boolean;
}

export interface SubcontractorAssessment {
  status: Level;
  reasons: string[];
  signals: SubcontractorSignals;
  notes: string[];
}

// Starting values. Not tested on real data. See README "Thresholds".
export const THRESHOLDS = {
  latePaidShare: { amber: 0.1, red: 0.3 },
  cashSwitch: { amber: 0.2, red: 0.5 },
  overtimeGap: { amber: 0.15, red: 0.4 },
  overtimeAtCapShare: { amber: 0.3, red: 0.6 },
  unclearOrBannedShare: { amber: 0.25, red: 0.5 },
  shortPaidShare: { amber: 0.1, red: 0.25 },
  shortfallMeanRed: 200, // S$ per short-paid worker, with shortPaidShare at amber or more
  notReceivedShare: { amber: 0.1, red: 0.25 },
  minCrewForConfirmations: 10,
} as const;

const pct = (x: number): string => `${Math.round(x * 100)}%`;

const lateCount = (m: SubcontractorMonth): number => {
  const due = salaryDueDate(m.salaryPeriodEnd);
  return m.workers.filter((w) => !w.payment || !w.payment.date || daysBetween(due, w.payment.date) > 0).length;
};

const share = (n: number, d: number): number => (d > 0 ? n / d : 0);

const rank: Record<Level, number> = { green: 0, amber: 1, red: 2 };

export const assessSubcontractor = (months: SubcontractorMonth[]): SubcontractorAssessment => {
  if (months.length === 0) throw new Error("assessSubcontractor needs at least one month.");
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const cur = sorted[sorted.length - 1];
  const n = cur.workers.length;
  const T = THRESHOLDS;
  const notes: string[] = [];
  const reasons: { level: Level; text: string }[] = [];
  const raise = (level: Level, text: string) => reasons.push({ level, text });

  // 1-2. Late pay and drift. A worker with no payment, or cash with no date, counts as late.
  const byMonth = sorted.map((m) => ({ month: m.month, share: share(lateCount(m), m.workers.length) }));
  const latePaidCount = lateCount(cur);
  const latePaidShare = share(latePaidCount, n);
  const last2 = byMonth.slice(-2);
  const last3 = byMonth.slice(-3);
  const twoRunning = last2.length === 2 && last2.every((x) => x.share >= T.latePaidShare.amber);
  const rising = last3.length === 3 && last3[0].share < last3[1].share && last3[1].share < last3[2].share;
  const latePayDrift = twoRunning || rising;
  if (latePaidShare >= T.latePaidShare.red || (twoRunning && latePaidShare >= T.latePaidShare.amber)) {
    raise("red", twoRunning ? `${latePaidCount} workers paid after day 7, two months running` : `${latePaidCount} of ${n} workers (${pct(latePaidShare)}) paid after day 7`);
  } else if (latePaidShare >= T.latePaidShare.amber || rising) {
    raise("amber", rising ? `Late pay is rising: ${last3.map((x) => pct(x.share)).join(", ")} of workers paid after day 7 over the last 3 months` : `${latePaidCount} of ${n} workers (${pct(latePaidShare)}) paid after day 7`);
  }

  // 3. Switch from bank to cash.
  const cashShareOf = (m: SubcontractorMonth) => share(m.workers.filter((w) => w.payment?.method === "cash").length, m.workers.length);
  const cashShare = cashShareOf(cur);
  const earlier = sorted.slice(0, -1);
  const cashShareBefore = earlier.length ? earlier.reduce((a, m) => a + cashShareOf(m), 0) / earlier.length : null;
  const cashSwitch = cashShareBefore === null ? null : cashShare - cashShareBefore;
  if (cashSwitch !== null && cashSwitch >= T.cashSwitch.amber) {
    raise(cashSwitch >= T.cashSwitch.red ? "red" : "amber", `Switch from bank to cash: ${pct(cashShare)} of workers paid in cash, up from ${pct(cashShareBefore ?? 0)}`);
  }

  // 4. Gap between attendance overtime and paid overtime.
  const withPaid = cur.workers.filter((w) => typeof w.paidOvertimeHours === "number");
  const attOt = withPaid.reduce((a, w) => a + w.attendanceOvertimeHours, 0);
  const paidOt = withPaid.reduce((a, w) => a + (w.paidOvertimeHours ?? 0), 0);
  const overtimeGap = withPaid.length && attOt > 0 ? 1 - paidOt / attOt : null;
  if (overtimeGap !== null && overtimeGap >= T.overtimeGap.amber) {
    raise(overtimeGap >= T.overtimeGap.red ? "red" : "amber", `Paid overtime is ${pct(overtimeGap)} below attendance (${Math.round(paidOt)} of ${Math.round(attOt)} hours)`);
  }
  if (withPaid.length === 0) notes.push("No payslip overtime hours were given, so the overtime gap is not computed.");

  // 5. Overtime stuck at exactly the 72-hour cap.
  const atCap = cur.workers.filter((w) => w.paidOvertimeHours === MAX_MONTH_OVERTIME).length;
  const overtimeAtCapShare = share(atCap, n);
  if (overtimeAtCapShare >= T.overtimeAtCapShare.amber) {
    raise(overtimeAtCapShare >= T.overtimeAtCapShare.red ? "red" : "amber", `${atCap} of ${n} payslips show exactly 72 overtime hours, the legal cap`);
  }

  // 6. Unclear or banned deductions.
  const unclearOrBanned = cur.workers.filter((w) => w.deductionCategories.some((c) => c === "unclear" || c === "deduction_banned")).length;
  const bannedCount = cur.workers.filter((w) => w.deductionCategories.includes("deduction_banned")).length;
  const unclearOrBannedShare = share(unclearOrBanned, n);
  if (unclearOrBannedShare >= T.unclearOrBannedShare.amber) {
    raise(unclearOrBannedShare >= T.unclearOrBannedShare.red ? "red" : "amber", `Unclear or banned deductions on ${unclearOrBanned} of ${n} payslips (${pct(unclearOrBannedShare)})`);
  } else if (bannedCount > 0) {
    raise("amber", `Banned deduction on ${bannedCount} payslips`);
  }

  // 7. Short pay share and size.
  const shortfalls = cur.workers.map((w) => round2(w.requiredPay - (w.payment?.amount ?? 0))).filter((d) => d > TOLERANCE);
  const shortPaidCount = shortfalls.length;
  const shortPaidShare = share(shortPaidCount, n);
  const shortfallTotal = round2(shortfalls.reduce((a, b) => a + b, 0));
  const shortfallMean = shortPaidCount ? round2(shortfallTotal / shortPaidCount) : 0;
  if (shortPaidShare >= T.shortPaidShare.amber) {
    const red = shortPaidShare >= T.shortPaidShare.red || shortfallMean >= T.shortfallMeanRed;
    raise(red ? "red" : "amber", `${shortPaidCount} of ${n} workers paid short, ${money(shortfallTotal)} in total (${money(shortfallMean)} each on average)`);
  }

  // 8. "Not received" confirmations, only for crews of 10 or more.
  let notReceivedShare: number | null = null;
  const confirmationsHidden = n < T.minCrewForConfirmations;
  if (confirmationsHidden) {
    notes.push(`Worker confirmations are hidden because the crew has fewer than ${T.minCrewForConfirmations} workers. This status uses attendance and bank data only.`);
  } else if (cur.confirmations) {
    const total = cur.confirmations.received + cur.confirmations.notReceived;
    notReceivedShare = total > 0 ? cur.confirmations.notReceived / total : null;
    if (notReceivedShare !== null && notReceivedShare >= T.notReceivedShare.amber) {
      raise(notReceivedShare >= T.notReceivedShare.red ? "red" : "amber", `${cur.confirmations.notReceived} of ${total} worker confirmations say "not received" (${pct(notReceivedShare)})`);
    }
  }

  const status = reasons.reduce<Level>((s, r) => (rank[r.level] > rank[s] ? r.level : s), "green");
  const ordered = [...reasons].sort((a, b) => rank[b.level] - rank[a.level]).map((r) => r.text);
  if (ordered.length === 0) ordered.push(`No warning signs in ${cur.month} for ${n} workers`);
  notes.push("Thresholds are untested starting values.");

  return {
    status,
    reasons: ordered,
    notes,
    signals: {
      month: cur.month,
      crewSize: n,
      latePaidCount,
      latePaidShare,
      latePaidShareByMonth: byMonth,
      latePayDrift,
      cashShare,
      cashShareBefore,
      cashSwitch,
      overtimeGap,
      overtimeAtCapShare,
      unclearOrBannedShare,
      bannedCount,
      shortPaidCount,
      shortPaidShare,
      shortfallTotal,
      shortfallMean,
      notReceivedShare,
      confirmationsHidden,
    },
  };
};
