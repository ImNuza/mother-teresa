// Independent audit of @mt/pay-rules (agent rules-auditor, 8 Dec 2026).
// Every expected value below was computed by hand from the rules table in the PayTrail dossier
// (section 7) and the rework (sections 4 and 7) BEFORE the engine source was read.
// Points marked "AUDITOR" come from the auditor's knowledge of Employment Act Part 4 and MOM pages,
// not from the project's sources.
// A failing test here is a finding. Do not weaken a test to make it pass.
import { describe, expect, it } from "vitest";
import type { PayLineCategory } from "@mt/schemas";
import {
  claimDeadlines,
  computeMonth,
  explain,
  hourlyBasicRate,
  overtimeHourRate,
  dailyBasicRate,
  payCard,
  salaryDueDate,
  overtimeDueDate,
  type DayEntry,
  type MonthInput,
  type PayslipLine,
} from "../src/index.ts";

const IPA600 = { basicMonthlySalary: 600, fixedMonthlyAllowances: 0, housingDeduction: 0, otherMonthlyDeductions: 0 };
const NOV = { start: "2026-11-01", end: "2026-11-30" };
const pay = (label: string, amount: number, category: PayLineCategory): PayslipLine => ({ label, amount, side: "payment", category });
const ded = (label: string, amount: number, category: PayLineCategory): PayslipLine => ({ label, amount, side: "deduction", category });
const codes = (r: { flags: { code: string }[] }) => r.flags.map((f) => f.code);

// Base month: S$600 basic, no overtime, paid on time. `over` replaces any field.
const month = (over: Partial<MonthInput> = {}): MonthInput => ({
  ipa: IPA600,
  hours: { kind: "totals", daysWorked: 25, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0 },
  payslipLines: [pay("Basic salary", 600, "basic_salary")],
  bankCredit: { amount: 600, date: "2026-12-05" },
  salaryPeriod: NOV,
  lowConfidenceFields: [],
  ...over,
});
// Hand values. Hourly = 12 x 600 / (52 x 44) = 7200 / 2288 = 3.146853.
// Overtime hour = 1.5 x 3.146853 = 4.720280. Daily (6-day week) = 7200 / 312 = 23.076923.

describe("A. rates", () => {
  it("A1 hourly basic rate for S$600 is 3.146853", () => {
    expect(hourlyBasicRate(600)).toBeCloseTo(3.146853, 5);
  });
  it("A2 overtime hour rate for S$600 is 4.720280", () => {
    expect(overtimeHourRate(600)).toBeCloseTo(4.72028, 5);
  });
  it("A3 hourly rate for S$750 is 3.933566 and overtime 5.900350", () => {
    expect(hourlyBasicRate(750)).toBeCloseTo(3.933566, 5);
    expect(overtimeHourRate(750)).toBeCloseTo(5.90035, 5);
  });
  it("A4 daily basic rate for S$600 on a 6-day week is 23.076923 (AUDITOR: MOM rest day formula)", () => {
    expect(dailyBasicRate(600, 6)).toBeCloseTo(23.076923, 5);
  });
  it("A5 fixed allowances are not in the overtime base: S$600 basic + S$100 allowance, 10 OT h = 700 + 47.20", () => {
    const r = computeMonth(month({
      ipa: { ...IPA600, fixedMonthlyAllowances: 100 },
      hours: { kind: "totals", daysWorked: 25, overtimeHours: 10, restDaysWorked: 0, publicHolidaysWorked: 0 },
      bankCredit: { amount: 747.2, date: "2026-12-05" },
    }));
    expect(r.requiredGross).toBe(747.2);
    expect(r.verdict).toBe("paid_in_full");
  });
});

describe("B. worked example (S$600, 26 days, 52 OT h, bank S$700)", () => {
  const r = computeMonth(month({
    hours: { kind: "totals", daysWorked: 26, overtimeHours: 52, restDaysWorked: 0, publicHolidaysWorked: 0 },
    payslipLines: [pay("Basic salary", 600, "basic_salary"), pay("Overtime", 100, "overtime_pay")],
    bankCredit: { amount: 700, date: "2026-12-05" },
  }));
  it("B1 overtime pay is S$245.45", () => {
    expect(r.lines.find((l) => /overtime/i.test(l.label))?.amount).toBe(245.45);
  });
  it("B2 required gross S$845.45, paid S$700, difference S$145.45, underpaid", () => {
    expect(r.requiredGross).toBe(845.45);
    expect(r.paid).toBe(700);
    expect(r.difference).toBe(145.45);
    expect(r.verdict).toBe("underpaid");
  });
});

describe("C. rest day and public holiday", () => {
  it("C1 rest day at employer's request, half day or less: 1 day's pay, 600 + 23.08 = 623.08", () => {
    const r = computeMonth(month({
      hours: { kind: "totals", daysWorked: 25, overtimeHours: 0, restDaysWorked: 0, restDaysWorkedHalfOrLess: 1, publicHolidaysWorked: 0 },
    }));
    expect(r.requiredGross).toBe(623.08);
  });
  it("C2 rest day at employer's request, more than half day: 2 days' pay, 600 + 46.15 = 646.15", () => {
    const r = computeMonth(month({
      hours: { kind: "totals", daysWorked: 25, overtimeHours: 0, restDaysWorked: 1, publicHolidaysWorked: 0 },
    }));
    expect(r.requiredGross).toBe(646.15);
  });
  it("C3 rest day 10 h at employer's request (log): 2 days' pay 46.15 + 2 OT h 9.44 = 655.59", () => {
    const days: DayEntry[] = [{ date: "2026-11-01", type: "rest_day", start: "08:00", end: "19:00", breakMinutes: 60 }];
    const r = computeMonth(month({ hours: { kind: "log", days, workingDaysInMonth: 25 } }));
    expect(r.requiredGross).toBe(655.59);
    expect(r.overtimeHours).toBe(2);
  });
  it("C4 rest day exactly 4 h (half day) at employer's request = 1 day's pay, 623.08", () => {
    const days: DayEntry[] = [{ date: "2026-11-01", type: "rest_day", start: "08:00", end: "12:00", breakMinutes: 0 }];
    const r = computeMonth(month({ hours: { kind: "log", days, workingDaysInMonth: 25 } }));
    expect(r.requiredGross).toBe(623.08);
  });
  it("C5 rest day 6 h at the worker's request = 1 day's pay (AUDITOR: MOM), 623.08", () => {
    const days: DayEntry[] = [{ date: "2026-11-01", type: "rest_day", start: "08:00", end: "14:00", breakMinutes: 0, atWorkerRequest: true }];
    const r = computeMonth(month({ hours: { kind: "log", days, workingDaysInMonth: 25 } }));
    expect(r.requiredGross).toBe(623.08);
  });
  it("C6 public holiday worked: 1 extra day's basic pay (AUDITOR: EA s88, MOM), 623.08", () => {
    const r = computeMonth(month({
      hours: { kind: "totals", daysWorked: 25, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 1 },
    }));
    expect(r.requiredGross).toBe(623.08);
  });
});

describe("D. hours", () => {
  it("D1 72 OT hours: no over-72 flag; 73 h: flag and all 73 h paid (73 x 4.72028 = 344.58)", () => {
    const r72 = computeMonth(month({ hours: { kind: "totals", daysWorked: 25, overtimeHours: 72, restDaysWorked: 0, publicHolidaysWorked: 0 } }));
    expect(codes(r72)).not.toContain("overtime_over_72");
    const r73 = computeMonth(month({ hours: { kind: "totals", daysWorked: 25, overtimeHours: 73, restDaysWorked: 0, publicHolidaysWorked: 0 } }));
    expect(codes(r73)).toContain("overtime_over_72");
    expect(r73.requiredGross).toBe(944.58);
  });
  it("D2 a 13 h day (07:00 to 21:00, 1 h break) is flagged over 12 h and gives 5 OT h", () => {
    const days: DayEntry[] = [{ date: "2026-11-02", type: "work", start: "07:00", end: "21:00", breakMinutes: 60 }];
    const r = computeMonth(month({ hours: { kind: "log", days, workingDaysInMonth: 25 } }));
    expect(codes(r)).toContain("day_over_12_hours");
    expect(r.overtimeHours).toBe(5);
  });
  it("D3 6-day week of 8 h days = 48 h, so 4 OT h per full Mon-Sat week; Nov 2026 has 4 full weeks = 16 h = 75.52", () => {
    const days: DayEntry[] = [];
    for (let i = 1; i <= 30; i++) {
      const date = `2026-11-${String(i).padStart(2, "0")}`;
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
      days.push(dow === 0 ? { date, type: "off" } : { date, type: "work", start: "08:00", end: "17:00", breakMinutes: 60 });
    }
    const r = computeMonth(month({ hours: { kind: "log", days } }));
    expect(r.overtimeHours).toBe(16);
    expect(r.requiredGross).toBe(675.52);
  });
});

describe("E. incomplete month (AUDITOR: EA s20A, MOM gross rate x days worked / working days)", () => {
  it("E1 23 days worked, 2 unpaid absence days, 25 working days: cut 600 / 25 x 2 = 48.00, gross 552.00", () => {
    const r = computeMonth(month({
      hours: { kind: "totals", daysWorked: 23, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0, unpaidAbsenceDays: 2 },
      bankCredit: { amount: 552, date: "2026-12-05" },
    }));
    expect(r.requiredGross).toBe(552);
    expect(r.verdict).toBe("paid_in_full");
  });
});

describe("F. deductions", () => {
  it("F1 damage S$200 on S$600: cap 25% = 150, 50 owed; paid 400 -> difference 50, underpaid", () => {
    const r = computeMonth(month({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Damage", 200, "deduction_damage_or_loss")],
      bankCredit: { amount: 400, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(150);
    expect(r.difference).toBe(50);
    expect(r.verdict).toBe("underpaid");
  });
  it("F2 accommodation S$200 declared on IPA, on S$600: cap 25% = 150; paid 400 -> difference 50", () => {
    const r = computeMonth(month({
      ipa: { ...IPA600, housingDeduction: 200 },
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Dorm", 200, "deduction_accommodation")],
      bankCredit: { amount: 400, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(150);
    expect(r.difference).toBe(50);
    expect(r.verdict).toBe("underpaid");
  });
  it("F3 accommodation S$100 declared and deducted: allowed; paid 500 -> paid in full", () => {
    const r = computeMonth(month({
      ipa: { ...IPA600, housingDeduction: 100 },
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Dorm", 100, "deduction_accommodation")],
      bankCredit: { amount: 500, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(100);
    expect(r.verdict).toBe("paid_in_full");
  });
  it("F4 advance instalment S$200 on S$600: cap 25% = 150; paid 400 -> difference 50", () => {
    const r = computeMonth(month({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Advance", 200, "deduction_advance_or_loan")],
      bankCredit: { amount: 400, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(150);
    expect(r.difference).toBe(50);
  });
  it("F5 total cap 50%: damage 150 + accommodation 150 + other-with-consent 100 = 400 > 300; allowed 300, paid 200 -> diff 100", () => {
    const r = computeMonth(month({
      ipa: { ...IPA600, housingDeduction: 150, otherMonthlyDeductions: 100 },
      payslipLines: [
        pay("Basic salary", 600, "basic_salary"),
        ded("Damage", 150, "deduction_damage_or_loss"),
        ded("Dorm", 150, "deduction_accommodation"),
        ded("Other (consent)", 100, "deduction_other_with_consent"),
      ],
      bankCredit: { amount: 200, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(300);
    expect(r.difference).toBe(100);
    expect(r.verdict).toBe("underpaid");
  });
  it("F6 the 50% cap excludes advances: damage 150 + accommodation 150 + advance 150 all allowed; net 150 -> paid in full", () => {
    const r = computeMonth(month({
      ipa: { ...IPA600, housingDeduction: 150 },
      payslipLines: [
        pay("Basic salary", 600, "basic_salary"),
        ded("Damage", 150, "deduction_damage_or_loss"),
        ded("Dorm", 150, "deduction_accommodation"),
        ded("Advance", 150, "deduction_advance_or_loan"),
      ],
      bankCredit: { amount: 150, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(450);
    expect(r.verdict).toBe("paid_in_full");
  });
  it("F7 damage cap uses the month's salary incl. overtime (AUDITOR: EA 'salary' includes OT): worked example, damage 250 -> allowed 211.36", () => {
    const r = computeMonth(month({
      hours: { kind: "totals", daysWorked: 26, overtimeHours: 52, restDaysWorked: 0, publicHolidaysWorked: 0 },
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Damage", 250, "deduction_damage_or_loss")],
      bankCredit: { amount: 595.45, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(211.36);
    expect(r.difference).toBe(38.64);
  });
  it("F8 banned deduction (levy S$100): owed in full; paid 500 -> difference 100, underpaid, flag", () => {
    const r = computeMonth(month({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Levy", 100, "deduction_banned")],
      bankCredit: { amount: 500, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(0);
    expect(r.difference).toBe(100);
    expect(r.verdict).toBe("underpaid");
    expect(codes(r)).toContain("deduction_banned");
  });
  it("F9 undeclared other deduction S$50 (IPA declares 0): never paid in full; owed 50 on the strict reading", () => {
    const r = computeMonth(month({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Admin fee", 50, "deduction_other_with_consent")],
      bankCredit: { amount: 550, date: "2026-12-05" },
    }));
    expect(r.verdict).not.toBe("paid_in_full");
    expect(r.difference).toBe(50);
    expect(codes(r)).toContain("deduction_not_declared");
  });
  it("F10 undeclared accommodation S$100 (IPA housing 0): never paid in full", () => {
    const r = computeMonth(month({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Dorm", 100, "deduction_accommodation")],
      bankCredit: { amount: 500, date: "2026-12-05" },
    }));
    expect(r.verdict).not.toBe("paid_in_full");
    expect(codes(r)).toContain("deduction_not_declared");
  });
  it("F11 unclear 'Deduction for other' S$80: never paid in full, flag", () => {
    const r = computeMonth(month({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Deduction for other", 80, "unclear")],
      bankCredit: { amount: 520, date: "2026-12-05" },
    }));
    expect(r.verdict).not.toBe("paid_in_full");
    expect(codes(r)).toContain("deduction_unclear");
  });
  it("F13 undeclared deductions still count toward the 50% cap: damage 150 + declared accommodation 150 + undeclared other 100 on S$600, paid 200 -> S$100 is owed on ANY reading", () => {
    // Written after reading the source (the only case not written blind).
    // Expected: 400 of deductions on a 600 salary. Even if the undeclared 100 had consent, the 50% cap (300) stops it.
    // So the worker is short by at least S$100 and the verdict should be "underpaid", with differenceIfFlaggedAllowed 100.
    // Engine: the cap is applied before flagged amounts are added back, so differenceIfFlaggedAllowed = 0 and the
    // verdict is "needs_check" with the range "owed between S$0 and S$100".
    const r = computeMonth(month({
      ipa: { ...IPA600, housingDeduction: 150 },
      payslipLines: [
        pay("Basic salary", 600, "basic_salary"),
        ded("Damage", 150, "deduction_damage_or_loss"),
        ded("Dorm", 150, "deduction_accommodation"),
        ded("Admin fee", 100, "deduction_other_with_consent"),
      ],
      bankCredit: { amount: 200, date: "2026-12-05" },
    }));
    expect(r.differenceIfFlaggedAllowed).toBe(100);
    expect(r.verdict).toBe("underpaid");
  });
  it("F12 absence deduction S$50 on the payslip with no absence logged: worker owed 50, not paid in full", () => {
    const r = computeMonth(month({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Absent", 50, "deduction_absence")],
      bankCredit: { amount: 550, date: "2026-12-05" },
    }));
    expect(r.verdict).not.toBe("paid_in_full");
    expect(r.difference).toBe(50);
  });
});

describe("G. payment deadline", () => {
  it("G1 period end 30 Nov: salary due 7 Dec, overtime due 14 Dec", () => {
    expect(salaryDueDate("2026-11-30")).toBe("2026-12-07");
    expect(overtimeDueDate("2026-11-30")).toBe("2026-12-14");
  });
  it("G2 paid on 7 Dec is on time; paid on 8 Dec is 1 day late with a late_salary flag", () => {
    const onTime = computeMonth(month({ bankCredit: { amount: 600, date: "2026-12-07" } }));
    expect(codes(onTime)).not.toContain("late_salary");
    const late = computeMonth(month({ bankCredit: { amount: 600, date: "2026-12-08" } }));
    expect(late.latePayment.salaryDaysLate).toBe(1);
    expect(codes(late)).toContain("late_salary");
  });
  it("G3 overtime paid on 15 Dec is 1 day late for overtime", () => {
    const r = computeMonth(month({
      hours: { kind: "totals", daysWorked: 25, overtimeHours: 10, restDaysWorked: 0, publicHolidaysWorked: 0 },
      bankCredit: { amount: 647.2, date: "2026-12-15" },
    }));
    expect(r.latePayment.overtimeDaysLate).toBe(1);
    expect(codes(r)).toContain("late_overtime");
  });
  it("G4 paid in full but 10 days late: the worker must see 'late' (flag and an explain sentence)", () => {
    const r = computeMonth(month({ bankCredit: { amount: 600, date: "2026-12-17" } }));
    expect(codes(r)).toContain("late_salary");
    const text = explain(r, payCard(IPA600), { month: "November 2026" }).map((s) => s.key + " " + s.template).join("\n");
    expect(text.toLowerCase()).toContain("late");
  });
  it("G5 nothing received by 20 Dec: paid 0, owed 600, underpaid, 13 days late, flag not_received", () => {
    const r = computeMonth(month({ bankCredit: null, today: "2026-12-20" }));
    expect(r.paid).toBe(0);
    expect(r.difference).toBe(600);
    expect(r.verdict).toBe("underpaid");
    expect(r.latePayment.salaryDaysLate).toBe(13);
    expect(codes(r)).toContain("not_received");
  });
  it("G6 cash to a dormitory resident is flagged", () => {
    const r = computeMonth(month({ bankCredit: { amount: 600, date: "2026-12-05", method: "cash" }, livesInDormitory: true }));
    expect(codes(r)).toContain("cash_in_dormitory");
  });
});

describe("H. claim limits", () => {
  it("H1 principal: 60 days after salary due 7 Dec 2026 = 5 Feb 2027; 59 days left on 8 Dec", () => {
    const c = claimDeadlines({ salaryDueDate: "2026-12-07", today: "2026-12-08", stillEmployed: true });
    expect(c.principalClaimDeadline).toBe("2027-02-05");
    expect(c.principalClaimDaysLeft).toBe(59);
  });
  it("H2 TADM while employed: 1 year after the dispute arose (7 Dec 2026 -> 7 Dec 2027)", () => {
    const c = claimDeadlines({ salaryDueDate: "2026-12-07", today: "2026-12-08", stillEmployed: true });
    expect(c.tadmDeadline).toBe("2027-12-07");
  });
  it("H3 TADM after leaving on 31 Aug 2026: 6 months -> 28 Feb 2027", () => {
    const c = claimDeadlines({ salaryDueDate: "2026-09-07", today: "2026-12-08", stillEmployed: false, lastDayOfWork: "2026-08-31" });
    expect(c.tadmDeadline).toBe("2027-02-28");
  });
  // FAILS against the engine: claims.ts uses only lastDayOfWork + 6 months when stillEmployed is false.
  // Auditor's confidence in the expected value is medium: check the TADM "eligibility" page before changing the engine.
  it("H4 a worker who left: the TADM limit is the EARLIER of 1 year from the dispute and 6 months from leaving (AUDITOR)", () => {
    // Dispute 7 Jan 2026, left 30 Nov 2026. 1 year from dispute = 7 Jan 2027. 6 months from leaving = 30 May 2027.
    // AUDITOR: ECA s13: a former employee must file within 6 months of leaving AND the claim must still be within the
    // 1-year window for that salary. Safe countdown = the earlier date, 7 Jan 2027.
    const c = claimDeadlines({ salaryDueDate: "2026-01-07", today: "2026-12-08", stillEmployed: false, lastDayOfWork: "2026-11-30" });
    expect(c.tadmDeadline).toBe("2027-01-07");
  });
});

describe("I. safeguards", () => {
  it("I1 low confidence: worked example paid exactly 845.45 -> needs_check, never paid_in_full", () => {
    const r = computeMonth(month({
      hours: { kind: "totals", daysWorked: 26, overtimeHours: 52, restDaysWorked: 0, publicHolidaysWorked: 0 },
      bankCredit: { amount: 845.45, date: "2026-12-05" },
      lowConfidenceFields: ["bank.amount"],
    }));
    expect(r.verdict).toBe("needs_check");
  });
  it("I2 low confidence with a large shortfall is still needs_check (not paid_in_full)", () => {
    const r = computeMonth(month({ bankCredit: { amount: 300, date: "2026-12-05" }, lowConfidenceFields: ["payslip.basic"] }));
    expect(r.verdict).not.toBe("paid_in_full");
  });
  it("I3 basic S$5,000 is outside Part 4: flag workman_not_covered", () => {
    const r = computeMonth(month({ ipa: { ...IPA600, basicMonthlySalary: 5000 }, bankCredit: { amount: 5000, date: "2026-12-05" } }));
    expect(codes(r)).toContain("workman_not_covered");
  });
  it("I4 paid S$700 when S$600 is owed: overpaid", () => {
    const r = computeMonth(month({ bankCredit: { amount: 700, date: "2026-12-05" } }));
    expect(r.verdict).toBe("overpaid");
  });
  it("I5 short by S$0.80 (inside the S$1 tolerance) is paid_in_full; short by S$1.50 is underpaid", () => {
    expect(computeMonth(month({ bankCredit: { amount: 599.2, date: "2026-12-05" } })).verdict).toBe("paid_in_full");
    expect(computeMonth(month({ bankCredit: { amount: 598.5, date: "2026-12-05" } })).verdict).toBe("underpaid");
  });
});

