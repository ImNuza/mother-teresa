import type { MonthResult } from "./month.ts";
import type { PayCard } from "./payCard.ts";
import { RULES } from "./rules.ts";
import { money, num, rate4 } from "./util.ts";

export interface Sentence {
  key: string;
  template: string; // English, with {placeholders}
  values: Record<string, string>;
}

// Fixed sentences. A translator translates the template once and fills the values.
export const TEMPLATES = {
  approved_salary: "Your approved salary is {amount}.",
  fixed_allowances: "Your fixed allowances are {amount} a month.",
  hours_worked: "In {month} you worked {days} days and {overtimeHours} overtime hours.",
  overtime_hour_value: "One overtime hour is worth {rate}.",
  overtime_pay: "Overtime at 1.5 times your hourly rate is {amount}.",
  rest_day_pay: "Pay for work on rest days is {amount}.",
  public_holiday_pay: "Pay for work on public holidays is {amount}. Check this rule with MOM's page.",
  unpaid_absence: "For {days} days of unpaid absence, {amount} is taken off.",
  required_gross: "You should get {amount} before allowed deductions.",
  allowed_deductions: "Allowed deductions are {amount}.",
  required_net: "After allowed deductions you should get {amount}.",
  paid_bank: "Your bank shows {amount}.",
  paid_none: "No salary payment is recorded.",
  difference_short: "The difference is {amount}.",
  difference_short_range: "You are owed between {low} and {high}. It depends on the deductions that need a check.",
  paid_in_full: "The amount you received matches the amount the law requires for these hours.",
  overpaid: "You received {amount} more than the computed amount.",
  needs_check: "I could not read everything clearly. Please check with a case officer.",
  needs_check_deduction: "Some deductions need a check before I can give a result.",
  deduction_banned: "The deduction \"{label}\" of {amount} is not allowed by law. This money is yours.",
  deduction_unclear: "Ask your employer what the deduction \"{label}\" of {amount} is.",
  deduction_not_declared: "The deduction \"{label}\" of {amount} is not in your approval letter. It needs your written consent and notice to MOM.",
  deduction_over_cap: "{amount} of the deduction \"{label}\" is over the legal limit. This money is yours.",
  late_salary: "Your salary came {days} days late. It was due by {dueDate}.",
  late_overtime: "Your overtime pay came {days} days late. It was due by {dueDate}.",
  overtime_over_72: "You worked {hours} overtime hours. The legal limit is 72 hours a month.",
  day_over_12_hours: "On {date} you worked {hours} hours. The legal limit is 12 hours a day.",
  cash_in_dormitory: "You live in a dormitory, so your salary must go into your bank account.",
  rule_not_verified: "One rule in this calculation is not yet checked against the Ministry of Manpower page: {rule}.",
  working_days_estimated: "The working days in this month are estimated from the calendar: {days} days. Check this number.",
  day_hours_unclear: "Check the hours for {date}. They are not counted.",
} as const;

export type SentenceKey = keyof typeof TEMPLATES;

const s = (key: SentenceKey, values: Record<string, string> = {}): Sentence => ({ key, template: TEMPLATES[key], values });

const lineSum = (r: MonthResult, pred: (ruleId: string, label: string) => boolean): number =>
  r.lines.filter((l) => pred(l.ruleId, l.label)).reduce((a, l) => a + l.amount, 0);

export const explain = (result: MonthResult, card: PayCard, opts: { month?: string } = {}): Sentence[] => {
  const out: Sentence[] = [];
  out.push(s("approved_salary", { amount: money(card.basicMonthlySalary) }));
  if (card.fixedMonthlyAllowances > 0) out.push(s("fixed_allowances", { amount: money(card.fixedMonthlyAllowances) }));
  out.push(s("hours_worked", { month: opts.month ?? "this month", days: num(result.daysWorked), overtimeHours: num(result.overtimeHours) }));
  if (result.overtimeHours > 0) {
    out.push(s("overtime_hour_value", { rate: rate4(card.overtimeHourRate) }));
    out.push(s("overtime_pay", { amount: money(lineSum(result, (_r, label) => label.startsWith("Overtime"))) }));
  }
  const rest = lineSum(result, (r, label) => r === "rest_day" && !label.startsWith("Overtime"));
  if (rest > 0) out.push(s("rest_day_pay", { amount: money(rest) }));
  const ph = lineSum(result, (r, label) => r === "public_holiday" && !label.startsWith("Overtime"));
  if (ph > 0) out.push(s("public_holiday_pay", { amount: money(ph) }));
  const absence = result.lines.find((l) => l.ruleId === "incomplete_month");
  if (absence) {
    const days = /\((\d+(?:\.\d+)?) days?\)/.exec(absence.label)?.[1] ?? "";
    out.push(s("unpaid_absence", { days, amount: money(-absence.amount) }));
  }
  out.push(s("required_gross", { amount: money(result.requiredGross) }));
  if (result.allowedDeductions > 0) {
    out.push(s("allowed_deductions", { amount: money(result.allowedDeductions) }));
    out.push(s("required_net", { amount: money(result.requiredNet) }));
  }

  // Problems found in the deductions and the dates.
  const unverified = new Set<string>();
  for (const f of result.flags) {
    const v = f.values ?? {};
    if (f.code === "deduction_banned") out.push(s("deduction_banned", { label: v.label, amount: v.amount }));
    else if (f.code === "deduction_unclear") out.push(s("deduction_unclear", { label: v.label, amount: v.amount }));
    else if (f.code === "deduction_not_declared") out.push(s("deduction_not_declared", { label: v.label, amount: v.amount }));
    else if (f.code === "deduction_over_cap") out.push(s("deduction_over_cap", { label: v.label, amount: v.amount }));
    else if (f.code === "late_salary") out.push(s("late_salary", { days: v.days, dueDate: v.dueDate }));
    else if (f.code === "late_overtime") out.push(s("late_overtime", { days: v.days, dueDate: v.dueDate }));
    else if (f.code === "overtime_over_72") out.push(s("overtime_over_72", { hours: v.hours }));
    else if (f.code === "day_over_12_hours") out.push(s("day_over_12_hours", { date: v.date, hours: v.hours }));
    else if (f.code === "cash_in_dormitory") out.push(s("cash_in_dormitory"));
    else if (f.code === "working_days_estimated") out.push(s("working_days_estimated", { days: v.days }));
    else if (f.code === "day_hours_unclear") out.push(s("day_hours_unclear", { date: v.date }));
    else if (f.code === "rule_not_verified" && !unverified.has(f.ruleId)) {
      unverified.add(f.ruleId);
      out.push(s("rule_not_verified", { rule: RULES[f.ruleId]?.title ?? f.ruleId }));
    }
  }

  const received = !result.flags.some((f) => f.code === "not_received");
  out.push(received ? s("paid_bank", { amount: money(result.paid) }) : s("paid_none"));

  // The verdict. "paid_in_full" text is used only for that verdict.
  switch (result.verdict) {
    case "underpaid":
      if (result.flaggedDeductions > 0 && result.differenceIfFlaggedAllowed !== result.difference) {
        out.push(s("difference_short_range", { low: money(result.differenceIfFlaggedAllowed), high: money(result.difference) }));
      } else {
        out.push(s("difference_short", { amount: money(result.difference) }));
      }
      if (result.flags.some((f) => f.code === "low_confidence")) out.push(s("needs_check"));
      break;
    case "paid_in_full":
      out.push(s("paid_in_full"));
      break;
    case "overpaid":
      out.push(s("overpaid", { amount: money(-result.difference) }));
      break;
    case "needs_check":
      if (result.flaggedDeductions > 0 && result.difference > 1) {
        out.push(s("difference_short_range", { low: money(Math.max(0, result.differenceIfFlaggedAllowed)), high: money(result.difference) }));
      } else if (result.difference > 1) {
        out.push(s("difference_short", { amount: money(result.difference) }));
      }
      if (result.flaggedDeductions > 0) out.push(s("needs_check_deduction"));
      out.push(s("needs_check"));
      break;
  }
  return out;
};

// Fill a template with its values (English). Another agent translates the template first.
export const fill = (sentence: Sentence, template = sentence.template): string =>
  template.replace(/\{(\w+)\}/g, (_m, k: string) => sentence.values[k] ?? `{${k}}`);
