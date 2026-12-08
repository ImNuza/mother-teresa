// Project view for the main contractor: the status of each subcontractor for a chosen month.
import { assessSubcontractor, round2, salaryDueDate, THRESHOLDS, type Level, type SubcontractorAssessment } from "./deps.ts";
import type { SeedProject, SeedSub } from "./project-seed.ts";

export interface SubView {
  sub: SeedSub;
  monthIndex: number;
  assessment: SubcontractorAssessment;
  previous: SubcontractorAssessment | null;
  statusChanged: boolean;
  newReasons: string[]; // reasons not present last month
  goneReasons: string[];
  trend: { month: string; status: Level; latePaidShare: number; overtimeGap: number | null; shortfallTotal: number; cashShare: number }[];
}

export interface ProjectView {
  month: string;
  subs: SubView[];
  workers: number;
  shortPayTotal: number;
  shortPaidWorkers: number;
  byStatus: Record<Level, number>;
  confirmations: { received: number; notReceived: number; hiddenCrews: number };
}

const stripNumbers = (s: string) => s.replace(/[\d.,%$S]+/g, "#");

export function viewProject(p: SeedProject, monthIndex: number): ProjectView {
  const subs: SubView[] = p.subs.map((sub) => {
    const assessment = assessSubcontractor(sub.months.slice(0, monthIndex + 1));
    const previous = monthIndex > 0 ? assessSubcontractor(sub.months.slice(0, monthIndex)) : null;
    const prevShapes = new Set((previous?.reasons ?? []).map(stripNumbers));
    const curShapes = new Set(assessment.reasons.map(stripNumbers));
    const trend = sub.months.slice(0, monthIndex + 1).map((_, i) => {
      const a = i === monthIndex ? assessment : assessSubcontractor(sub.months.slice(0, i + 1));
      return { month: a.signals.month, status: a.status, latePaidShare: a.signals.latePaidShare, overtimeGap: a.signals.overtimeGap, shortfallTotal: a.signals.shortfallTotal, cashShare: a.signals.cashShare };
    });
    return {
      sub,
      monthIndex,
      assessment,
      previous,
      statusChanged: previous !== null && previous.status !== assessment.status,
      newReasons: previous ? assessment.reasons.filter((r) => !prevShapes.has(stripNumbers(r)) && !r.startsWith("No warning")) : [],
      goneReasons: previous ? previous.reasons.filter((r) => !curShapes.has(stripNumbers(r)) && !r.startsWith("No warning")) : [],
      trend,
    };
  });
  const byStatus: Record<Level, number> = { green: 0, amber: 0, red: 0 };
  let shortPayTotal = 0;
  let shortPaidWorkers = 0;
  let received = 0;
  let notReceived = 0;
  let hiddenCrews = 0;
  for (const s of subs) {
    byStatus[s.assessment.status]++;
    shortPayTotal += s.assessment.signals.shortfallTotal;
    shortPaidWorkers += s.assessment.signals.shortPaidCount;
    const c = s.sub.months[monthIndex].confirmations;
    if (s.assessment.signals.confirmationsHidden) hiddenCrews++;
    else if (c) {
      received += c.received;
      notReceived += c.notReceived;
    }
  }
  return {
    month: p.months[monthIndex],
    subs,
    workers: subs.reduce((a, s) => a + s.sub.crew, 0),
    shortPayTotal: round2(shortPayTotal),
    shortPaidWorkers,
    byStatus,
    confirmations: { received, notReceived, hiddenCrews },
  };
}

// Signal rows for the detail panel: value against the amber and red thresholds.
export interface SignalRow {
  name: string;
  value: string;
  amber: string;
  red: string;
  level: Level;
}

const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
const lvl = (x: number | null, t: { amber: number; red: number }): Level => (x === null ? "green" : x >= t.red ? "red" : x >= t.amber ? "amber" : "green");

export function signalRows(a: SubcontractorAssessment): SignalRow[] {
  const s = a.signals;
  const T = THRESHOLDS;
  const small = s.confirmationsHidden; // set for crews under 10
  return [
    // Crews under 10: no counts of workers, so that no line points at one worker. Shares and totals only.
    { name: "Workers paid after day 7", value: small ? pct(s.latePaidShare) : `${s.latePaidCount} (${pct(s.latePaidShare)})`, amber: pct(T.latePaidShare.amber), red: `${pct(T.latePaidShare.red)}, or ${pct(T.latePaidShare.amber)} two months running`, level: lvl(s.latePaidShare, T.latePaidShare) },
    { name: "Rise in cash pay, against earlier months", value: s.cashSwitch === null ? "n/a (first month)" : `${Math.round(s.cashSwitch * 100)} points (now ${pct(s.cashShare)})`, amber: "20 points", red: "50 points", level: lvl(s.cashSwitch, T.cashSwitch) },
    { name: "Paid overtime below attendance", value: pct(s.overtimeGap), amber: pct(T.overtimeGap.amber), red: pct(T.overtimeGap.red), level: lvl(s.overtimeGap, T.overtimeGap) },
    { name: "Payslips at exactly 72 overtime hours", value: pct(s.overtimeAtCapShare), amber: pct(T.overtimeAtCapShare.amber), red: pct(T.overtimeAtCapShare.red), level: lvl(s.overtimeAtCapShare, T.overtimeAtCapShare) },
    { name: "Payslips with an unclear or banned deduction", value: `${pct(s.unclearOrBannedShare)}${s.bannedCount ? `, ${s.bannedCount} banned` : ""}`, amber: `${pct(T.unclearOrBannedShare.amber)} or any banned`, red: pct(T.unclearOrBannedShare.red), level: s.bannedCount > 0 && s.unclearOrBannedShare < T.unclearOrBannedShare.amber ? "amber" : lvl(s.unclearOrBannedShare, T.unclearOrBannedShare) },
    { name: "Workers paid short by more than S$1", value: `${small ? "" : `${s.shortPaidCount} `}(${pct(s.shortPaidShare)}), S$${s.shortfallTotal.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, amber: pct(T.shortPaidShare.amber), red: `${pct(T.shortPaidShare.red)}, or S$${T.shortfallMeanRed} each on average`, level: s.shortPaidShare >= T.shortPaidShare.red || (s.shortPaidShare >= T.shortPaidShare.amber && s.shortfallMean >= T.shortfallMeanRed) ? "red" : s.shortPaidShare >= T.shortPaidShare.amber ? "amber" : "green" },
    { name: "\"Not received\" confirmations", value: s.confirmationsHidden ? "hidden: crew under 10" : pct(s.notReceivedShare), amber: pct(T.notReceivedShare.amber), red: pct(T.notReceivedShare.red), level: s.confirmationsHidden ? "green" : lvl(s.notReceivedShare, T.notReceivedShare) },
  ];
}

export function lateDays(periodEnd: string, date: string | undefined): number | null {
  if (!date) return null;
  const due = salaryDueDate(periodEnd);
  const d = (Date.parse(date) - Date.parse(due)) / 86400000;
  return d > 0 ? Math.round(d) : 0;
}
