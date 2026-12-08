import { money, rate4, round2, num } from "./util.ts";

export interface IpaValues {
  basicMonthlySalary: number;
  fixedMonthlyAllowances: number;
  housingDeduction: number;
  otherMonthlyDeductions: number;
  // Working days in a normal week. Default 6. Sets the daily rate and the 8 or 9 hour normal day.
  daysPerWeek?: number;
}

export interface ResultLine {
  label: string;
  amount: number; // SGD, rounded to cents
  formula: string; // the arithmetic with the numbers in it
  ruleId: string;
}

export interface DeductionLimits {
  base: number; // the month's salary that the caps apply to
  damageOrLoss: number; // 25%
  accommodationAndAmenities: number; // 25%
  advanceOrLoanInstalment: number; // 25%
  total: number; // 50%, excluding absence, advances and loans, co-operative dues
}

export interface PayCard {
  basicMonthlySalary: number;
  fixedMonthlyAllowances: number;
  fixedMonthlySalary: number;
  declaredDeductions: number;
  expectedNetWithoutOvertime: number;
  hourlyBasicRate: number; // unrounded
  overtimeHourRate: number; // unrounded
  dailyBasicRate: number; // unrounded
  daysPerWeek: number;
  normalHoursPerDay: number;
  payDeadlineRule: string;
  deductionLimits: DeductionLimits;
  lines: ResultLine[];
}

export const DEFAULT_DAYS_PER_WEEK = 6;

export const hourlyBasicRate = (basic: number): number => (12 * basic) / (52 * 44);
export const overtimeHourRate = (basic: number): number => 1.5 * hourlyBasicRate(basic);
export const dailyBasicRate = (basic: number, daysPerWeek = DEFAULT_DAYS_PER_WEEK): number => (12 * basic) / (52 * daysPerWeek);
export const normalHoursPerDay = (daysPerWeek = DEFAULT_DAYS_PER_WEEK): number => (daysPerWeek <= 5 ? 9 : 8);

export const PAY_DEADLINE_RULE =
  "Salary is due within 7 days after the last day of the salary period. Overtime pay is due within 14 days.";

export const deductionLimitsFor = (base: number): DeductionLimits => ({
  base: round2(base),
  damageOrLoss: round2(base * 0.25),
  accommodationAndAmenities: round2(base * 0.25),
  advanceOrLoanInstalment: round2(base * 0.25),
  total: round2(base * 0.5),
});

const checkIpa = (ipa: IpaValues): void => {
  for (const k of ["basicMonthlySalary", "fixedMonthlyAllowances", "housingDeduction", "otherMonthlyDeductions"] as const) {
    const v = ipa[k];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) throw new Error(`IPA value ${k} must be a number of 0 or more.`);
  }
  if (ipa.daysPerWeek !== undefined && (ipa.daysPerWeek <= 0 || ipa.daysPerWeek > 7)) throw new Error("daysPerWeek must be more than 0 and not more than 7.");
};

export const payCard = (ipa: IpaValues): PayCard => {
  checkIpa(ipa);
  const basic = ipa.basicMonthlySalary;
  const dpw = ipa.daysPerWeek ?? DEFAULT_DAYS_PER_WEEK;
  const fixed = round2(basic + ipa.fixedMonthlyAllowances);
  const declared = round2(ipa.housingDeduction + ipa.otherMonthlyDeductions);
  const hr = hourlyBasicRate(basic);
  const ot = overtimeHourRate(basic);
  const day = dailyBasicRate(basic, dpw);
  const limits = deductionLimitsFor(fixed);
  const lines: ResultLine[] = [
    { label: "Basic monthly salary", amount: round2(basic), formula: `${money(basic)} from the approval letter`, ruleId: "wp_fixed_salary" },
    { label: "Fixed monthly allowances", amount: round2(ipa.fixedMonthlyAllowances), formula: `${money(ipa.fixedMonthlyAllowances)} from the approval letter`, ruleId: "wp_fixed_salary" },
    { label: "Fixed monthly salary", amount: fixed, formula: `${money(basic)} + ${money(ipa.fixedMonthlyAllowances)}`, ruleId: "wp_fixed_salary" },
    { label: "Hourly basic rate", amount: round2(hr), formula: `(12 x ${money(basic)}) / (52 x 44) = ${rate4(hr)}`, ruleId: "hourly_basic_rate" },
    { label: "One overtime hour", amount: round2(ot), formula: `1.5 x ${rate4(hr)} = ${rate4(ot)}`, ruleId: "overtime_rate" },
    { label: "One day's basic pay", amount: round2(day), formula: `(12 x ${money(basic)}) / (52 x ${num(dpw)}) = ${rate4(day)}`, ruleId: "daily_basic_rate" },
    { label: "Declared deduction: housing", amount: round2(ipa.housingDeduction), formula: `${money(ipa.housingDeduction)} from the approval letter`, ruleId: "allowed_deductions" },
    { label: "Declared deductions: other", amount: round2(ipa.otherMonthlyDeductions), formula: `${money(ipa.otherMonthlyDeductions)} from the approval letter`, ruleId: "allowed_deductions" },
    { label: "Salary after declared deductions, without overtime", amount: round2(fixed - declared), formula: `${money(fixed)} - ${money(declared)}`, ruleId: "wp_fixed_salary" },
    { label: "Limit: damage or loss deduction", amount: limits.damageOrLoss, formula: `25% x ${money(fixed)}`, ruleId: "damage_loss_cap" },
    { label: "Limit: accommodation and amenities deduction", amount: limits.accommodationAndAmenities, formula: `25% x ${money(fixed)}`, ruleId: "accommodation_cap" },
    { label: "Limit: advance or loan instalment", amount: limits.advanceOrLoanInstalment, formula: `25% x ${money(fixed)}`, ruleId: "advance_loan_cap" },
    { label: "Limit: all deductions together", amount: limits.total, formula: `50% x ${money(fixed)}`, ruleId: "total_deduction_cap" },
  ];
  return {
    basicMonthlySalary: round2(basic),
    fixedMonthlyAllowances: round2(ipa.fixedMonthlyAllowances),
    fixedMonthlySalary: fixed,
    declaredDeductions: declared,
    expectedNetWithoutOvertime: round2(fixed - declared),
    hourlyBasicRate: hr,
    overtimeHourRate: ot,
    dailyBasicRate: day,
    daysPerWeek: dpw,
    normalHoursPerDay: normalHoursPerDay(dpw),
    payDeadlineRule: PAY_DEADLINE_RULE,
    deductionLimits: limits,
    lines,
  };
};
