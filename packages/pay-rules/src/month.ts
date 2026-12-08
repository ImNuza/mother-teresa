import type { PayLine, PayLineCategory } from "@mt/schemas";
import {
  type IpaValues,
  type ResultLine,
  DEFAULT_DAYS_PER_WEEK,
  dailyBasicRate,
  deductionLimitsFor,
  hourlyBasicRate,
  normalHoursPerDay,
  overtimeHourRate,
} from "./payCard.ts";
import { addDays, daysBetween, money, num, parseTime, rate4, round2, weekKey } from "./util.ts";

// "1 day", "2 days", "0.5 days" (label text only).
const dayCount = (n: number): string => `${num(n)} ${n === 1 ? "day" : "days"}`;

export type DayType = "work" | "rest_day" | "public_holiday" | "off" | "unpaid_absence";

export interface DayEntry {
  date: string; // YYYY-MM-DD
  type: DayType;
  start?: string; // HH:MM
  end?: string; // HH:MM; an end at or before the start means the shift ended after midnight
  breakMinutes?: number;
  // Rest day only. Default false: the engine takes the work as done at the employer's request.
  atWorkerRequest?: boolean;
}

export interface HoursLog {
  kind: "log";
  days: DayEntry[];
  // Default: count of work, unpaid_absence and public_holiday entries.
  workingDaysInMonth?: number;
}

export interface HoursTotals {
  kind: "totals";
  daysWorked: number;
  overtimeHours: number;
  restDaysWorked: number; // counted as more than half a day: 2 days' basic pay each
  restDaysWorkedHalfOrLess?: number; // 1 day's basic pay each
  publicHolidaysWorked: number; // 1 extra day's basic pay each; overtime on that day must be inside overtimeHours
  unpaidAbsenceDays?: number;
  // daysWorked counts work days only: not rest days or public holidays worked.
  // Default when unpaidAbsenceDays > 0: estimated from the salary period and daysPerWeek (flag working_days_estimated).
  workingDaysInMonth?: number;
}

export type PayslipLine = PayLine & { category: PayLineCategory };

export interface BankCredit {
  amount: number;
  date: string; // YYYY-MM-DD
  method?: "bank" | "cash"; // default "bank"
}

export interface MonthInput {
  ipa: IpaValues;
  hours: HoursLog | HoursTotals;
  payslipLines: PayslipLine[];
  bankCredit: BankCredit | null; // null = nothing received
  salaryPeriod: { start: string; end: string };
  lowConfidenceFields: string[];
  livesInDormitory?: boolean;
  today?: string; // used for days late when nothing was received
}

export type FlagCode =
  | "low_confidence"
  | "deduction_banned"
  | "deduction_unclear"
  | "payment_unclear"
  | "deduction_not_declared"
  | "deduction_over_cap"
  | "absence_deduction_without_absence"
  | "day_over_12_hours"
  | "overtime_over_72"
  | "late_salary"
  | "late_overtime"
  | "not_received"
  | "cash_in_dormitory"
  | "payslip_overtime_low"
  | "no_payslip"
  | "reimbursement_excluded"
  | "workman_not_covered"
  | "rule_not_verified"
  | "working_days_estimated"
  | "day_hours_unclear";

export interface Flag {
  code: FlagCode;
  severity: "info" | "warning" | "problem";
  message: string;
  ruleId: string;
  values?: Record<string, string>;
}

export interface DeductionDecision {
  label: string;
  category: PayLineCategory;
  amount: number;
  allowed: number;
  flagged: number; // unclear or undeclared: not counted, needs a person
  disallowed: number; // banned or over a cap: comes back to the worker
  ruleId: string;
  note: string;
}

export type Verdict = "underpaid" | "paid_in_full" | "overpaid" | "needs_check";

export interface MonthResult {
  lines: ResultLine[];
  deductions: DeductionDecision[];
  requiredGross: number;
  allowedDeductions: number;
  flaggedDeductions: number;
  // Part of flaggedDeductions that fits under the 50% total cap. Only this part lowers requiredNetIfFlaggedAllowed.
  flaggedDeductionsWithinCap?: number;
  disallowedDeductions: number;
  requiredNet: number;
  requiredNetIfFlaggedAllowed: number;
  paid: number;
  difference: number; // requiredNet - paid. More than 0 = the worker is owed money
  differenceIfFlaggedAllowed: number;
  latePayment: {
    salaryDueDate: string;
    overtimeDueDate: string;
    salaryDaysLate: number | null; // null = unknown
    overtimeDaysLate: number | null;
  };
  // true when a payment was received and the salary or the overtime pay came after its deadline. The verdict does not change.
  paidLate: boolean;
  daysWorked: number;
  normalHours: number | null; // null for totals input
  overtimeHours: number;
  flags: Flag[];
  verdict: Verdict;
}

export const TOLERANCE = 1; // S$1 for rounding before "underpaid" or "overpaid"
export const MAX_DAY_HOURS = 12;
export const MAX_MONTH_OVERTIME = 72;
export const WEEK_NORMAL_HOURS = 44;

export const salaryDueDate = (periodEnd: string): string => addDays(periodEnd, 7);
export const overtimeDueDate = (periodEnd: string): string => addDays(periodEnd, 14);

interface HoursSummary {
  daysWorked: number;
  normalHours: number | null;
  overtimeHours: number;
  restDayFull: number;
  restDayHalf: number;
  restDayHalfDayPay: number; // at worker's request, half day or less: half a day's pay
  publicHolidaysWorked: number;
  extraOvertimeLines: { label: string; hours: number; ruleId: string }[];
  unpaidAbsenceDays: number;
  workingDaysInMonth: number;
  longDays: { date: string; hours: number }[];
  unclearDays: { date: string; hours: number }[];
  workingDaysEstimated?: { days: number; restWeekdays: string };
}

export const MAX_CLEAR_DAY_HOURS = 16;

const workedHours = (d: DayEntry): number => {
  if (!d.start || !d.end) return 0;
  let mins = parseTime(d.end) - parseTime(d.start);
  if (mins <= 0) mins += 24 * 60;
  mins -= d.breakMinutes ?? 0;
  return Math.max(0, mins) / 60;
};

const summarizeLog = (log: HoursLog, dpw: number): HoursSummary => {
  const dailyNormal = normalHoursPerDay(dpw);
  const s: HoursSummary = {
    daysWorked: 0,
    normalHours: 0,
    overtimeHours: 0,
    restDayFull: 0,
    restDayHalf: 0,
    restDayHalfDayPay: 0,
    publicHolidaysWorked: 0,
    extraOvertimeLines: [],
    unpaidAbsenceDays: 0,
    workingDaysInMonth: 0,
    longDays: [],
    unclearDays: [],
  };
  const weekNormal = new Map<string, number>();
  let workdayOt = 0;
  let restOt = 0;
  let phOt = 0;
  let normal = 0;
  for (const d of log.days) {
    let h = workedHours(d);
    // Same start and end, or more than 16 hours: most likely a misread time. Count 0 hours and ask for a check.
    if (d.start && d.end && (parseTime(d.start) === parseTime(d.end) || h > MAX_CLEAR_DAY_HOURS)) {
      s.unclearDays.push({ date: d.date, hours: h });
      h = 0;
    }
    if (h > MAX_DAY_HOURS) s.longDays.push({ date: d.date, hours: h });
    if (d.type === "work") {
      s.workingDaysInMonth++;
      if (h > 0) s.daysWorked++;
      const n = Math.min(h, dailyNormal);
      workdayOt += h - n;
      normal += n;
      const k = weekKey(d.date);
      weekNormal.set(k, (weekNormal.get(k) ?? 0) + n);
    } else if (d.type === "unpaid_absence") {
      s.workingDaysInMonth++;
      s.unpaidAbsenceDays++;
    } else if (d.type === "public_holiday") {
      s.workingDaysInMonth++;
      if (h > 0) {
        s.daysWorked++;
        s.publicHolidaysWorked++;
        phOt += Math.max(0, h - dailyNormal);
      }
    } else if (d.type === "rest_day") {
      if (h > 0) {
        s.daysWorked++;
        const half = h <= dailyNormal / 2;
        if (d.atWorkerRequest) {
          if (half) s.restDayHalfDayPay++;
          else s.restDayHalf++; // 1 day's pay
        } else if (half) s.restDayHalf++;
        else s.restDayFull++;
        restOt += Math.max(0, h - dailyNormal);
      }
    }
  }
  // Weekly limit: normal hours above 44 in one week become overtime.
  let weekOt = 0;
  for (const v of weekNormal.values()) if (v > WEEK_NORMAL_HOURS) weekOt += v - WEEK_NORMAL_HOURS;
  s.normalHours = normal - weekOt;
  s.overtimeHours = workdayOt + weekOt + restOt + phOt;
  if (workdayOt + weekOt > 0) s.extraOvertimeLines.push({ label: "Overtime on work days", hours: workdayOt + weekOt, ruleId: "overtime_rate" });
  if (restOt > 0) s.extraOvertimeLines.push({ label: "Overtime on rest days", hours: restOt, ruleId: "rest_day" });
  if (phOt > 0) s.extraOvertimeLines.push({ label: "Overtime on public holidays", hours: phOt, ruleId: "public_holiday" });
  if (log.workingDaysInMonth !== undefined) s.workingDaysInMonth = log.workingDaysInMonth;
  return s;
};

// Working days in the salary period from the calendar: Sunday is the rest day for a 6-day week,
// Saturday and Sunday for a 5-day week, half of Saturday for a 5.5-day week.
export const estimateWorkingDays = (period: { start: string; end: string }, daysPerWeek: number): { days: number; restWeekdays: string } => {
  const sunWeight = Math.min(1, Math.max(0, 7 - daysPerWeek));
  const satWeight = Math.min(1, Math.max(0, 6 - daysPerWeek));
  const n = daysBetween(period.start, period.end) + 1;
  let days = 0;
  for (let i = 0; i < n; i++) {
    const dow = new Date(`${addDays(period.start, i)}T00:00:00Z`).getUTCDay();
    days += 1 - (dow === 0 ? sunWeight : dow === 6 ? satWeight : 0);
  }
  const restWeekdays = satWeight === 0 ? (sunWeight === 0 ? "none" : "Sunday") : satWeight < 1 ? "Sunday and half of Saturday" : "Saturday and Sunday";
  return { days: Math.round(days * 100) / 100, restWeekdays };
};

const summarizeTotals = (t: HoursTotals, period: { start: string; end: string }, dpw: number): HoursSummary => {
  for (const [k, v] of Object.entries(t)) {
    if (k !== "kind" && v !== undefined && (typeof v !== "number" || !Number.isFinite(v) || v < 0)) throw new Error(`Hours total ${k} must be a number of 0 or more.`);
  }
  const absence = t.unpaidAbsenceDays ?? 0;
  const est = t.workingDaysInMonth === undefined && absence > 0 ? estimateWorkingDays(period, dpw) : undefined;
  return {
    daysWorked: t.daysWorked,
    normalHours: null,
    overtimeHours: t.overtimeHours,
    restDayFull: t.restDaysWorked,
    restDayHalf: t.restDaysWorkedHalfOrLess ?? 0,
    restDayHalfDayPay: 0,
    publicHolidaysWorked: t.publicHolidaysWorked,
    extraOvertimeLines: t.overtimeHours > 0 ? [{ label: "Overtime", hours: t.overtimeHours, ruleId: "overtime_rate" }] : [],
    unpaidAbsenceDays: absence,
    workingDaysInMonth: t.workingDaysInMonth ?? est?.days ?? t.daysWorked + absence,
    longDays: [],
    unclearDays: [],
    workingDaysEstimated: est,
  };
};

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

const DEDUCTION_RULE: Partial<Record<PayLineCategory, string>> = {
  deduction_absence: "incomplete_month",
  deduction_damage_or_loss: "damage_loss_cap",
  deduction_accommodation: "accommodation_cap",
  deduction_amenities: "accommodation_cap",
  deduction_advance_or_loan: "advance_loan_cap",
  deduction_cooperative: "allowed_deductions",
  deduction_other_with_consent: "allowed_deductions",
  deduction_banned: "banned_deductions",
  unclear: "allowed_deductions",
};

export const computeMonth = (input: MonthInput): MonthResult => {
  const { ipa, salaryPeriod } = input;
  const dpw = ipa.daysPerWeek ?? DEFAULT_DAYS_PER_WEEK;
  const basic = ipa.basicMonthlySalary;
  const fixed = round2(basic + ipa.fixedMonthlyAllowances);
  const hr = hourlyBasicRate(basic);
  const otRate = overtimeHourRate(basic);
  const dayRate = dailyBasicRate(basic, dpw);
  const flags: Flag[] = [];
  const lines: ResultLine[] = [];

  if (input.hours.kind === "log") {
    for (const d of input.hours.days) {
      if (d.date < salaryPeriod.start || d.date > salaryPeriod.end) throw new Error(`Day ${d.date} is outside the salary period.`);
    }
  }
  const h = input.hours.kind === "log" ? summarizeLog(input.hours, dpw) : summarizeTotals(input.hours, salaryPeriod, dpw);

  // 1. Fixed monthly salary, cut for unpaid absence.
  lines.push({ label: "Fixed monthly salary", amount: fixed, formula: `${money(basic)} basic + ${money(ipa.fixedMonthlyAllowances)} fixed allowances`, ruleId: "wp_fixed_salary" });
  if (h.unpaidAbsenceDays > 0) {
    const wd = Math.max(h.workingDaysInMonth, h.unpaidAbsenceDays);
    const cut = round2((fixed / wd) * h.unpaidAbsenceDays);
    lines.push({
      label: `Unpaid absence (${dayCount(h.unpaidAbsenceDays)})`,
      amount: -cut,
      formula: `-(${money(fixed)} / ${num(wd)} working days x ${dayCount(h.unpaidAbsenceDays)})`,
      ruleId: "incomplete_month",
    });
    if (h.workingDaysEstimated) {
      flags.push({ code: "working_days_estimated", severity: "warning", message: `The working days in this salary period were estimated from the calendar: ${num(h.workingDaysEstimated.days)} days, with ${h.workingDaysEstimated.restWeekdays} as rest days. Check this number.`, ruleId: "incomplete_month", values: { days: num(h.workingDaysEstimated.days), restDays: h.workingDaysEstimated.restWeekdays } });
    }
    flags.push({ code: "rule_not_verified", severity: "info", message: "The formula for unpaid absence is not checked against MOM's page. Check it with a case officer.", ruleId: "incomplete_month" });
  }

  // 2. Overtime.
  for (const o of h.extraOvertimeLines) {
    lines.push({ label: o.label, amount: round2(o.hours * otRate), formula: `${num(o.hours)} h x ${rate4(otRate)} (1.5 x ${rate4(hr)})`, ruleId: o.ruleId });
  }

  // 3. Rest day pay.
  const restNote = "rest day work taken as done at the employer's request";
  if (h.restDayFull > 0) lines.push({ label: `Rest day pay, more than half a day (${dayCount(h.restDayFull)})`, amount: round2(h.restDayFull * 2 * dayRate), formula: `${num(h.restDayFull)} x 2 x ${rate4(dayRate)}; ${restNote}`, ruleId: "rest_day" });
  if (h.restDayHalf > 0) lines.push({ label: `Rest day pay, 1 day's pay (${dayCount(h.restDayHalf)})`, amount: round2(h.restDayHalf * dayRate), formula: `${num(h.restDayHalf)} x ${rate4(dayRate)}; ${restNote}`, ruleId: "rest_day" });
  if (h.restDayHalfDayPay > 0) lines.push({ label: `Rest day pay at your own request, half a day or less (${dayCount(h.restDayHalfDayPay)})`, amount: round2(h.restDayHalfDayPay * 0.5 * dayRate), formula: `${num(h.restDayHalfDayPay)} x 0.5 x ${rate4(dayRate)}`, ruleId: "rest_day" });

  // 4. Public holiday pay (rule not verified).
  if (h.publicHolidaysWorked > 0) {
    lines.push({ label: `Public holiday pay (${dayCount(h.publicHolidaysWorked)})`, amount: round2(h.publicHolidaysWorked * dayRate), formula: `${num(h.publicHolidaysWorked)} x ${rate4(dayRate)} extra day's basic pay`, ruleId: "public_holiday" });
    flags.push({ code: "rule_not_verified", severity: "info", message: "The public holiday rule is not checked against MOM's page. Check it with a case officer.", ruleId: "public_holiday" });
  }

  // 5. Other allowances shown on the payslip are owed once promised.
  for (const l of input.payslipLines) {
    if (l.side === "payment" && l.category === "other_allowance" && l.amount > 0) {
      lines.push({ label: `Allowance on payslip: ${l.label}`, amount: round2(l.amount), formula: `${money(l.amount)} as shown on the payslip`, ruleId: "wp_fixed_salary" });
    }
  }

  const requiredGross = round2(sum(lines.map((l) => l.amount)));
  const requiredOvertimePay = round2(sum(lines.filter((l) => l.label.startsWith("Overtime")).map((l) => l.amount)));

  // 6. Deductions.
  const limits = deductionLimitsFor(requiredGross);
  const deductions: DeductionDecision[] = [];
  const dedLines = input.payslipLines.filter((l) => l.side === "deduction");
  const byCat = (cats: PayLineCategory[]) => dedLines.filter((l) => cats.includes(l.category));
  const decide = (l: PayslipLine, allowed: number, flagged: number, disallowed: number, note: string, ruleId?: string) =>
    deductions.push({ label: l.label, category: l.category, amount: round2(l.amount), allowed: round2(allowed), flagged: round2(flagged), disallowed: round2(disallowed), ruleId: ruleId ?? DEDUCTION_RULE[l.category] ?? "allowed_deductions", note });

  // Spread an allowed total over lines in order.
  const spread = (ls: PayslipLine[], allowedTotal: number, flaggedTotal: number, noteOver: string, ruleOver: string) => {
    let a = allowedTotal;
    let f = flaggedTotal;
    for (const l of ls) {
      const takeA = Math.min(l.amount, a);
      a -= takeA;
      const takeF = Math.min(l.amount - takeA, f);
      f -= takeF;
      const rest = l.amount - takeA - takeF;
      decide(l, takeA, takeF, rest, rest > 0.004 ? noteOver : takeF > 0.004 ? "Not in your approval letter" : "Allowed", rest > 0.004 ? ruleOver : undefined);
    }
  };

  // Absence: the cut is already in the required pay above, so the payslip line is not taken off again.
  const absenceLines = byCat(["deduction_absence"]);
  for (const l of absenceLines) decide(l, 0, 0, 0, "Already counted in the unpaid absence line");
  const absenceOnSlip = sum(absenceLines.map((l) => l.amount));
  if (absenceOnSlip > 0 && h.unpaidAbsenceDays === 0) {
    flags.push({ code: "absence_deduction_without_absence", severity: "warning", message: `The payslip takes off ${money(absenceOnSlip)} for absence, but your hours record shows no unpaid absence. Check the dates.`, ruleId: "incomplete_month", values: { amount: money(absenceOnSlip) } });
  }

  // Damage or loss: 25% cap.
  const dmg = byCat(["deduction_damage_or_loss"]);
  const dmgSum = sum(dmg.map((l) => l.amount));
  const dmgAllowed = Math.min(dmgSum, limits.damageOrLoss);
  spread(dmg, dmgAllowed, 0, "Over the 25% limit for damage or loss", "damage_loss_cap");

  // Accommodation and amenities: declared in IPA as housing; 25% cap.
  const acc = byCat(["deduction_accommodation", "deduction_amenities"]);
  const accSum = sum(acc.map((l) => l.amount));
  const accDeclared = Math.min(accSum, ipa.housingDeduction);
  const accUndeclared = accSum - accDeclared;
  const accAllowed = Math.min(accDeclared, limits.accommodationAndAmenities);
  const accFlagged = Math.min(accUndeclared, Math.max(0, limits.accommodationAndAmenities - accAllowed));
  spread(acc, accAllowed, accFlagged, "Over the 25% limit for accommodation and amenities", "accommodation_cap");

  // Advances and loans: 25% cap. Outside the 50% total cap.
  const adv = byCat(["deduction_advance_or_loan"]);
  const advSum = sum(adv.map((l) => l.amount));
  spread(adv, Math.min(advSum, limits.advanceOrLoanInstalment), 0, "Over the 25% limit for an advance or loan instalment", "advance_loan_cap");

  // Co-operative dues and other deductions with consent: declared in IPA as other.
  const oth = byCat(["deduction_cooperative", "deduction_other_with_consent"]);
  const othSum = sum(oth.map((l) => l.amount));
  const othDeclared = Math.min(othSum, ipa.otherMonthlyDeductions);
  spread(oth, othDeclared, othSum - othDeclared, "", "allowed_deductions");

  // Banned and unclear.
  for (const l of byCat(["deduction_banned"])) {
    decide(l, 0, 0, l.amount, "Banned deduction: the full amount is owed to you");
    flags.push({ code: "deduction_banned", severity: "problem", message: `"${l.label}" (${money(l.amount)}) is a banned deduction. The law does not allow a deduction for the levy, work pass renewal, security bond, medical insurance, medical fees, repatriation or compulsory training.`, ruleId: "banned_deductions", values: { label: l.label, amount: money(l.amount) } });
  }
  for (const l of byCat(["unclear"])) {
    decide(l, 0, l.amount, 0, "Unclear: ask what this deduction is");
    flags.push({ code: "deduction_unclear", severity: "warning", message: `Ask what this deduction is: "${l.label}" (${money(l.amount)}).`, ruleId: "allowed_deductions", values: { label: l.label, amount: money(l.amount) } });
  }
  // Deduction lines with a payment-only category.
  for (const l of dedLines) {
    if (!(l.category in DEDUCTION_RULE)) {
      decide(l, 0, l.amount, 0, "Unclear: a payment category on a deduction line");
      flags.push({ code: "deduction_unclear", severity: "warning", message: `Ask what this deduction is: "${l.label}" (${money(l.amount)}).`, ruleId: "allowed_deductions", values: { label: l.label, amount: money(l.amount) } });
    }
  }
  for (const l of input.payslipLines) {
    if (l.side === "payment" && l.category === "unclear") {
      flags.push({ code: "payment_unclear", severity: "info", message: `The payslip shows a payment "${l.label}" (${money(l.amount)}) that does not fit a pay category. It is not counted.`, ruleId: "wp_fixed_salary", values: { label: l.label, amount: money(l.amount) } });
    }
  }

  // Undeclared flags.
  const undeclared = deductions.filter((d) => d.note === "Not in your approval letter");
  for (const d of undeclared) {
    flags.push({ code: "deduction_not_declared", severity: "warning", message: `"${d.label}" (${money(d.flagged)}) is not in your approval letter: needs your written consent and notice to MOM.`, ruleId: "wp_deduction_consent", values: { label: d.label, amount: money(d.flagged) } });
  }

  // Total 50% cap over damage, accommodation, amenities and other with consent.
  const capped = deductions.filter((d) => ["deduction_damage_or_loss", "deduction_accommodation", "deduction_amenities", "deduction_other_with_consent"].includes(d.category));
  const capTotal = sum(capped.map((d) => d.allowed));
  if (capTotal > limits.total + 0.004) {
    let over = capTotal - limits.total;
    for (const d of [...capped].reverse()) {
      const cut = Math.min(d.allowed, over);
      d.allowed = round2(d.allowed - cut);
      d.disallowed = round2(d.disallowed + cut);
      d.note = "Over the 50% limit for all deductions";
      d.ruleId = "total_deduction_cap";
      over -= cut;
      if (over <= 0.004) break;
    }
  }
  for (const d of deductions) {
    if (d.disallowed > 0 && d.category !== "deduction_banned") {
      flags.push({ code: "deduction_over_cap", severity: "problem", message: `"${d.label}": ${money(d.disallowed)} is over the legal limit and is owed to you.`, ruleId: d.ruleId, values: { label: d.label, amount: money(d.disallowed) } });
    }
  }

  const allowedDeductions = round2(sum(deductions.map((d) => d.allowed)));
  const flaggedDeductions = round2(sum(deductions.map((d) => d.flagged)));
  const disallowedDeductions = round2(sum(deductions.map((d) => d.disallowed)));
  for (const d of deductions) {
    if (d.allowed > 0) lines.push({ label: `Allowed deduction: ${d.label}`, amount: -d.allowed, formula: `-${money(d.allowed)} of ${money(d.amount)} on the payslip`, ruleId: d.ruleId });
  }
  const requiredNet = round2(requiredGross - allowedDeductions);
  // If the flagged amounts were allowed, the capped categories still stop at the 50% total cap.
  const cappedFlagged = sum(capped.map((d) => d.flagged));
  const cappedAllowedNow = sum(capped.map((d) => d.allowed));
  const capRoom = Math.max(0, limits.total - cappedAllowedNow);
  const flaggedDeductionsWithinCap = round2(flaggedDeductions - cappedFlagged + Math.min(cappedFlagged, capRoom));
  const requiredNetIfFlaggedAllowed = round2(requiredNet - flaggedDeductionsWithinCap);

  // 7. Paid.
  const reimb = round2(sum(input.payslipLines.filter((l) => l.side === "payment" && l.category === "reimbursement").map((l) => l.amount)));
  const credit = input.bankCredit;
  const paid = credit ? round2(Math.max(0, credit.amount - reimb)) : 0;
  if (credit && reimb > 0) {
    flags.push({ code: "reimbursement_excluded", severity: "info", message: `${money(reimb)} of reimbursement on the payslip is not salary. It is taken out of the amount received.`, ruleId: "wp_fixed_salary", values: { amount: money(reimb) } });
  }
  const difference = round2(requiredNet - paid);
  const differenceIfFlaggedAllowed = round2(requiredNetIfFlaggedAllowed - paid);

  // 8. Late payment.
  const sDue = salaryDueDate(salaryPeriod.end);
  const oDue = overtimeDueDate(salaryPeriod.end);
  const ref = credit?.date ?? input.today;
  const salaryDaysLate = ref ? Math.max(0, daysBetween(sDue, ref)) : null;
  const overtimeDaysLate = ref && h.overtimeHours > 0 ? Math.max(0, daysBetween(oDue, ref)) : h.overtimeHours > 0 ? null : 0;
  if (!credit) {
    flags.push({ code: "not_received", severity: "problem", message: `No salary payment is recorded. Salary was due by ${sDue}.`, ruleId: "pay_deadline", values: { dueDate: sDue } });
  } else {
    if (salaryDaysLate && salaryDaysLate > 0) flags.push({ code: "late_salary", severity: "problem", message: `Salary came ${salaryDaysLate} days late. It was due by ${sDue}.`, ruleId: "pay_deadline", values: { days: String(salaryDaysLate), dueDate: sDue } });
    if (overtimeDaysLate && overtimeDaysLate > 0) flags.push({ code: "late_overtime", severity: "problem", message: `Overtime pay came ${overtimeDaysLate} days late. It was due by ${oDue}.`, ruleId: "pay_deadline", values: { days: String(overtimeDaysLate), dueDate: oDue } });
    if (credit.method === "cash" && input.livesInDormitory) flags.push({ code: "cash_in_dormitory", severity: "warning", message: "You live in a dormitory, so your salary must go into your bank account. Cash is not allowed.", ruleId: "payment_method" });
  }

  const paidLate = credit !== null && ((salaryDaysLate ?? 0) > 0 || (overtimeDaysLate ?? 0) > 0);

  // 9. Hours limits.
  for (const d of h.unclearDays) flags.push({ code: "day_hours_unclear", severity: "warning", message: `Check the hours for ${d.date}. The start and end times give ${num(d.hours)} hours, so the day is counted as 0 hours.`, ruleId: "max_hours", values: { date: d.date, hours: num(d.hours) } });
  for (const d of h.longDays) flags.push({ code: "day_over_12_hours", severity: "warning", message: `On ${d.date} you worked ${num(d.hours)} hours. The limit is 12 hours a day.`, ruleId: "max_hours", values: { date: d.date, hours: num(d.hours) } });
  if (h.overtimeHours > MAX_MONTH_OVERTIME) flags.push({ code: "overtime_over_72", severity: "warning", message: `You worked ${num(h.overtimeHours)} overtime hours. The limit is 72 hours a month unless MOM gave an exemption. All hours must still be paid.`, ruleId: "max_hours", values: { hours: num(h.overtimeHours) } });

  // 10. Other checks.
  const slipOt = sum(input.payslipLines.filter((l) => l.side === "payment" && l.category === "overtime_pay").map((l) => l.amount));
  if (input.payslipLines.length > 0 && requiredOvertimePay > 0 && slipOt < requiredOvertimePay - TOLERANCE) {
    flags.push({ code: "payslip_overtime_low", severity: "warning", message: `The payslip shows ${money(slipOt)} overtime pay. Your hours need ${money(requiredOvertimePay)}.`, ruleId: "overtime_rate", values: { shown: money(slipOt), required: money(requiredOvertimePay) } });
  }
  if (input.payslipLines.length === 0) flags.push({ code: "no_payslip", severity: "info", message: "No payslip lines were given. You must get an itemised payslip.", ruleId: "itemised_payslip" });
  if (basic > 4500) flags.push({ code: "workman_not_covered", severity: "warning", message: "Your basic salary is more than S$4,500. The overtime rules of Part 4 may not cover you.", ruleId: "workman_coverage" });
  if (input.lowConfidenceFields.length > 0) flags.push({ code: "low_confidence", severity: "warning", message: `Some values could not be read clearly: ${input.lowConfidenceFields.join(", ")}.`, ruleId: "wp_fixed_salary", values: { fields: input.lowConfidenceFields.join(", ") } });

  // 11. Verdict.
  let verdict: Verdict;
  if (differenceIfFlaggedAllowed > TOLERANCE) verdict = "underpaid";
  else if (flaggedDeductions > 0) verdict = "needs_check";
  else if (difference > TOLERANCE) verdict = "underpaid";
  else if (difference < -TOLERANCE) verdict = "overpaid";
  else verdict = "paid_in_full";
  if (input.lowConfidenceFields.length > 0) verdict = "needs_check";

  return {
    lines,
    deductions,
    requiredGross,
    allowedDeductions,
    flaggedDeductions,
    flaggedDeductionsWithinCap,
    disallowedDeductions,
    requiredNet,
    requiredNetIfFlaggedAllowed,
    paid,
    difference,
    differenceIfFlaggedAllowed,
    latePayment: { salaryDueDate: sDue, overtimeDueDate: oDue, salaryDaysLate, overtimeDaysLate },
    paidLate,
    daysWorked: h.daysWorked,
    normalHours: h.normalHours === null ? null : round2(h.normalHours),
    overtimeHours: round2(h.overtimeHours),
    flags,
    verdict,
  };
};
