import type { PayLineCategory } from "@mt/schemas";
import type { DayEntry, MonthInput, PayslipLine } from "../src/index.ts";

export const IPA600 = { basicMonthlySalary: 600, fixedMonthlyAllowances: 0, housingDeduction: 0, otherMonthlyDeductions: 0 };

export const PERIOD = { start: "2026-11-01", end: "2026-11-30" };

export const ded = (label: string, amount: number, category: PayLineCategory): PayslipLine => ({ label, amount, side: "deduction", category });
export const pay = (label: string, amount: number, category: PayLineCategory): PayslipLine => ({ label, amount, side: "payment", category });

// The worked example: S$600 basic, 26 days, 52 overtime hours, bank S$700.
export const example = (over: Partial<MonthInput> = {}): MonthInput => ({
  ipa: IPA600,
  hours: { kind: "totals", daysWorked: 26, overtimeHours: 52, restDaysWorked: 0, publicHolidaysWorked: 0 },
  payslipLines: [pay("Basic salary", 600, "basic_salary"), pay("Overtime", 100, "overtime_pay")],
  bankCredit: { amount: 700, date: "2026-12-05" },
  salaryPeriod: PERIOD,
  lowConfidenceFields: [],
  ...over,
});

// Totals input with no overtime, paid exactly the fixed salary.
export const clean = (over: Partial<MonthInput> = {}): MonthInput => ({
  ipa: IPA600,
  hours: { kind: "totals", daysWorked: 26, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0 },
  payslipLines: [pay("Basic salary", 600, "basic_salary")],
  bankCredit: { amount: 600, date: "2026-12-05" },
  salaryPeriod: PERIOD,
  lowConfidenceFields: [],
  ...over,
});

export const workDay = (date: string, start = "08:00", end = "17:00", breakMinutes = 60): DayEntry => ({ date, type: "work", start, end, breakMinutes });

// November 2026 starts on a Sunday. Sundays are rest days. Returns a 6-day-week log.
export const novemberLog = (dayFn: (date: string) => DayEntry = (d) => workDay(d)): DayEntry[] => {
  const out: DayEntry[] = [];
  for (let i = 1; i <= 30; i++) {
    const date = `2026-11-${String(i).padStart(2, "0")}`;
    const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
    out.push(dow === 0 ? { date, type: "off" } : dayFn(date));
  }
  return out;
};
