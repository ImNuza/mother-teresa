import { describe, expect, it } from "vitest";
import { RULES, computeMonth, salaryDueDate, overtimeDueDate, type DayEntry } from "../src/index.ts";
import { IPA600, PERIOD, clean, ded, example, novemberLog, pay, workDay } from "./helpers.ts";

const flagCodes = (r: { flags: { code: string }[] }) => r.flags.map((f) => f.code);

describe("worked example", () => {
  const r = computeMonth(example());

  it("computes overtime pay S$245.45 from 52 h at S$4.7203", () => {
    const ot = r.lines.find((l) => l.label === "Overtime");
    expect(ot?.amount).toBe(245.45);
    expect(ot?.formula).toContain("52 h x S$4.7203");
    expect(ot?.formula).toContain("S$3.1469");
  });

  it("computes required gross S$845.45", () => {
    expect(r.requiredGross).toBe(845.45);
    expect(r.requiredNet).toBe(845.45);
  });

  it("shows paid S$700 and a difference of S$145.45", () => {
    expect(r.paid).toBe(700);
    expect(r.difference).toBe(145.45);
    expect(r.verdict).toBe("underpaid");
  });

  it("flags payslip overtime below the required overtime", () => {
    expect(flagCodes(r)).toContain("payslip_overtime_low");
  });

  it("gives every line a known rule id", () => {
    for (const l of r.lines) expect(RULES[l.ruleId], l.label).toBeDefined();
    for (const f of r.flags) expect(RULES[f.ruleId], f.code).toBeDefined();
  });
});

describe("hours from a day log", () => {
  it("makes hours above 8 a day overtime", () => {
    const days: DayEntry[] = [workDay("2026-11-02", "08:00", "19:00", 60)]; // 10 h
    const r = computeMonth(clean({ hours: { kind: "log", days } }));
    expect(r.overtimeHours).toBe(2);
    expect(r.normalHours).toBe(8);
  });

  it("makes hours above 44 a week overtime", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: novemberLog() } }));
    // 4 full Monday-to-Saturday weeks of 48 h: 4 h overtime each
    expect(r.overtimeHours).toBe(16);
    expect(r.normalHours).toBe(25 * 8 - 16);
    expect(r.daysWorked).toBe(25);
  });

  it("gives zero overtime for a 44-hour week", () => {
    const days = ["02", "03", "04", "05", "06"].map((d) => workDay(`2026-11-${d}`)).concat([workDay("2026-11-07", "08:00", "12:00", 0)]);
    const r = computeMonth(clean({ hours: { kind: "log", days } }));
    expect(r.overtimeHours).toBe(0);
    expect(r.lines.some((l) => l.label.startsWith("Overtime"))).toBe(false);
  });

  it("uses 9 normal hours a day for a 5-day week", () => {
    const days = [workDay("2026-11-02", "08:00", "18:00", 60)]; // 9 h
    const r = computeMonth(clean({ ipa: { ...IPA600, daysPerWeek: 5 }, hours: { kind: "log", days } }));
    expect(r.overtimeHours).toBe(0);
  });

  it("handles a shift that ends after midnight", () => {
    const days = [workDay("2026-11-02", "20:00", "06:00", 60)]; // 9 h
    const r = computeMonth(clean({ hours: { kind: "log", days } }));
    expect(r.overtimeHours).toBe(1);
  });

  it("warns above 12 hours a day", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: [workDay("2026-11-02", "07:00", "21:00", 60)] } }));
    expect(flagCodes(r)).toContain("day_over_12_hours");
  });

  it("does not warn at exactly 12 hours a day", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: [workDay("2026-11-02", "07:00", "20:00", 60)] } }));
    expect(flagCodes(r)).not.toContain("day_over_12_hours");
  });

  it("rejects a day outside the salary period", () => {
    expect(() => computeMonth(clean({ hours: { kind: "log", days: [workDay("2026-12-01")] } }))).toThrow();
  });
});

describe("72-hour overtime limit", () => {
  const withOt = (h: number) => computeMonth(clean({ hours: { kind: "totals", daysWorked: 26, overtimeHours: h, restDaysWorked: 0, publicHolidaysWorked: 0 } }));

  it("zero overtime gives no overtime line", () => {
    const r = withOt(0);
    expect(r.requiredGross).toBe(600);
    expect(r.verdict).toBe("paid_in_full");
  });

  it("exactly 72 hours raises no flag", () => {
    expect(flagCodes(withOt(72))).not.toContain("overtime_over_72");
  });

  it("73 hours raises a flag and is still paid in full", () => {
    const r = withOt(73);
    expect(flagCodes(r)).toContain("overtime_over_72");
    expect(r.requiredGross).toBe(Math.round((600 + 73 * 1.5 * (7200 / 2288)) * 100) / 100);
  });
});

describe("rest day", () => {
  const dayRate = 600 / 26;
  const rest = (start: string, end: string, extra: Partial<DayEntry> = {}): DayEntry => ({ date: "2026-11-01", type: "rest_day", start, end, breakMinutes: 0, ...extra });

  it("half a day or less gives 1 day's pay", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: [rest("08:00", "12:00")] } }));
    const l = r.lines.find((x) => x.ruleId === "rest_day");
    expect(l?.amount).toBe(Math.round(dayRate * 100) / 100);
    expect(l?.formula).toContain("employer's request");
  });

  it("more than half a day gives 2 days' pay", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: [rest("08:00", "16:00")] } }));
    const l = r.lines.find((x) => x.ruleId === "rest_day");
    expect(l?.amount).toBe(Math.round(2 * dayRate * 100) / 100);
  });

  it("pays overtime beyond normal hours on a rest day", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: [rest("08:00", "18:00")] } }));
    expect(r.overtimeHours).toBe(2);
    expect(r.lines.find((l) => l.label === "Overtime on rest days")?.amount).toBe(Math.round(2 * 1.5 * (7200 / 2288) * 100) / 100);
  });

  it("at the worker's own request, half a day gives half a day's pay", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: [rest("08:00", "12:00", { atWorkerRequest: true })] } }));
    expect(r.lines.find((x) => x.ruleId === "rest_day")?.amount).toBe(Math.round(0.5 * dayRate * 100) / 100);
  });

  it("totals: rest days count as more than half a day", () => {
    const r = computeMonth(clean({ hours: { kind: "totals", daysWorked: 27, overtimeHours: 0, restDaysWorked: 1, publicHolidaysWorked: 0 } }));
    expect(r.requiredGross).toBe(Math.round((600 + 2 * dayRate) * 100) / 100);
  });
});

describe("public holiday", () => {
  it("adds an extra day's basic pay and flags the rule as not verified", () => {
    const r = computeMonth(clean({ hours: { kind: "totals", daysWorked: 26, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 1 } }));
    expect(r.requiredGross).toBe(Math.round((600 + 600 / 26) * 100) / 100);
    expect(r.flags.some((f) => f.code === "rule_not_verified" && f.ruleId === "public_holiday")).toBe(true);
  });

  it("pays overtime beyond normal hours on a public holiday", () => {
    const days: DayEntry[] = [{ date: "2026-11-09", type: "public_holiday", start: "08:00", end: "19:00", breakMinutes: 60 }];
    const r = computeMonth(clean({ hours: { kind: "log", days } }));
    expect(r.overtimeHours).toBe(2);
  });
});

describe("unpaid absence", () => {
  it("cuts the fixed salary with salary / working days x days absent", () => {
    const r = computeMonth(clean({ hours: { kind: "totals", daysWorked: 24, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0, unpaidAbsenceDays: 2, workingDaysInMonth: 26 }, bankCredit: { amount: 553.85, date: "2026-12-05" } }));
    const l = r.lines.find((x) => x.ruleId === "incomplete_month");
    expect(l?.amount).toBe(-46.15);
    expect(l?.formula).toContain("26 working days");
    expect(r.requiredGross).toBe(553.85);
    expect(r.verdict).toBe("paid_in_full");
  });

  it("counts absence from a day log", () => {
    const days = novemberLog((d) => (d === "2026-11-03" ? { date: d, type: "unpaid_absence" } : workDay(d)));
    const r = computeMonth(clean({ hours: { kind: "log", days } }));
    expect(r.lines.find((x) => x.ruleId === "incomplete_month")?.amount).toBe(-24);
  });

  it("does not take a payslip absence line off twice", () => {
    const r = computeMonth(clean({
      hours: { kind: "totals", daysWorked: 24, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0, unpaidAbsenceDays: 2, workingDaysInMonth: 26 },
      payslipLines: [pay("Basic", 600, "basic_salary"), ded("No pay leave", 46.15, "deduction_absence")],
      bankCredit: { amount: 553.85, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(0);
    expect(r.verdict).toBe("paid_in_full");
  });

  it("warns when the payslip deducts absence that the hours record does not show", () => {
    const r = computeMonth(clean({ payslipLines: [pay("Basic", 600, "basic_salary"), ded("Absent", 50, "deduction_absence")], bankCredit: { amount: 550, date: "2026-12-05" } }));
    expect(flagCodes(r)).toContain("absence_deduction_without_absence");
    expect(r.verdict).toBe("underpaid");
  });
});

describe("deductions", () => {
  const withDed = (lines: ReturnType<typeof ded>[], paid: number, ipa = IPA600) =>
    computeMonth(clean({ ipa, payslipLines: [pay("Basic", 600, "basic_salary"), ...lines], bankCredit: { amount: paid, date: "2026-12-05" } }));

  it("allows a declared housing deduction", () => {
    const r = withDed([ded("Dormitory", 100, "deduction_accommodation")], 500, { ...IPA600, housingDeduction: 100 });
    expect(r.allowedDeductions).toBe(100);
    expect(r.requiredNet).toBe(500);
    expect(r.verdict).toBe("paid_in_full");
  });

  it("caps damage or loss at 25%", () => {
    const r = withDed([ded("Broken tool", 200, "deduction_damage_or_loss")], 400);
    expect(r.allowedDeductions).toBe(150);
    expect(r.disallowedDeductions).toBe(50);
    expect(flagCodes(r)).toContain("deduction_over_cap");
    expect(r.difference).toBe(50);
    expect(r.verdict).toBe("underpaid");
  });

  it("caps accommodation and amenities together at 25%", () => {
    const r = withDed([ded("Dormitory", 120, "deduction_accommodation"), ded("Transport", 60, "deduction_amenities")], 420, { ...IPA600, housingDeduction: 200 });
    expect(r.allowedDeductions).toBe(150);
    expect(r.disallowedDeductions).toBe(30);
  });

  it("caps an advance or loan instalment at 25%", () => {
    const r = withDed([ded("Loan", 200, "deduction_advance_or_loan")], 400);
    expect(r.allowedDeductions).toBe(150);
    expect(r.disallowedDeductions).toBe(50);
  });

  it("caps the total at 50%, excluding advances and loans", () => {
    const r = withDed([
      ded("Broken tool", 150, "deduction_damage_or_loss"),
      ded("Dormitory", 150, "deduction_accommodation"),
      ded("Canteen", 100, "deduction_other_with_consent"),
      ded("Loan", 150, "deduction_advance_or_loan"),
    ], 0, { ...IPA600, housingDeduction: 150, otherMonthlyDeductions: 100 });
    // 300 inside the total cap + 150 loan outside it
    expect(r.allowedDeductions).toBe(450);
    expect(r.disallowedDeductions).toBe(100);
    expect(r.deductions.find((d) => d.label === "Canteen")?.ruleId).toBe("total_deduction_cap");
  });

  it("does not count co-operative dues toward the 50% cap", () => {
    const r = withDed([ded("Broken tool", 150, "deduction_damage_or_loss"), ded("Dormitory", 150, "deduction_accommodation"), ded("Co-op", 20, "deduction_cooperative")], 280, { ...IPA600, housingDeduction: 150, otherMonthlyDeductions: 20 });
    expect(r.allowedDeductions).toBe(320);
    expect(r.disallowedDeductions).toBe(0);
  });

  it("never allows a banned deduction and names the ban", () => {
    const r = withDed([ded("Levy", 300, "deduction_banned")], 300);
    expect(r.allowedDeductions).toBe(0);
    expect(r.disallowedDeductions).toBe(300);
    expect(r.difference).toBe(300);
    expect(r.verdict).toBe("underpaid");
    const f = r.flags.find((x) => x.code === "deduction_banned");
    expect(f?.message).toContain("Levy");
    expect(f?.ruleId).toBe("banned_deductions");
  });

  it("does not count an unclear deduction and gives needs_check", () => {
    const r = withDed([ded("Deduction for other", 50, "unclear")], 550);
    expect(r.allowedDeductions).toBe(0);
    expect(r.flaggedDeductions).toBe(50);
    expect(r.verdict).toBe("needs_check");
    expect(r.flags.find((f) => f.code === "deduction_unclear")?.message).toContain("Ask what this deduction is");
  });

  it("gives underpaid with an unclear deduction if the worker is short even when it is allowed", () => {
    const r = withDed([ded("Deduction for other", 50, "unclear")], 400);
    expect(r.verdict).toBe("underpaid");
    expect(r.difference).toBe(200);
    expect(r.differenceIfFlaggedAllowed).toBe(150);
  });

  it("flags a deduction that is not declared in the approval letter", () => {
    const r = withDed([ded("Dormitory", 100, "deduction_accommodation")], 500);
    const f = r.flags.find((x) => x.code === "deduction_not_declared");
    expect(f?.message).toContain("not in your approval letter");
    expect(f?.message).toContain("written consent and notice to MOM");
    expect(r.verdict).toBe("needs_check");
  });

  it("flags only the part above the declared amount", () => {
    const r = withDed([ded("Dormitory", 130, "deduction_accommodation")], 470, { ...IPA600, housingDeduction: 100 });
    expect(r.allowedDeductions).toBe(100);
    expect(r.flaggedDeductions).toBe(30);
  });

  it("flags an undeclared other deduction", () => {
    const r = withDed([ded("Canteen", 40, "deduction_other_with_consent")], 560);
    expect(flagCodes(r)).toContain("deduction_not_declared");
  });
});

describe("late payment", () => {
  it("salary is due 7 days after the period end, overtime 14 days", () => {
    expect(salaryDueDate("2026-11-30")).toBe("2026-12-07");
    expect(overtimeDueDate("2026-11-30")).toBe("2026-12-14");
  });

  it("paid on day 7 is on time", () => {
    const r = computeMonth(clean({ bankCredit: { amount: 600, date: "2026-12-07" } }));
    expect(r.latePayment.salaryDaysLate).toBe(0);
    expect(flagCodes(r)).not.toContain("late_salary");
  });

  it("paid on day 8 is late by 1 day", () => {
    const r = computeMonth(clean({ bankCredit: { amount: 600, date: "2026-12-08" } }));
    expect(r.latePayment.salaryDaysLate).toBe(1);
    expect(flagCodes(r)).toContain("late_salary");
  });

  it("overtime paid on day 15 is late by 1 day", () => {
    const r = computeMonth(example({ bankCredit: { amount: 845.45, date: "2026-12-15" } }));
    expect(r.latePayment.overtimeDaysLate).toBe(1);
    expect(r.latePayment.salaryDaysLate).toBe(8);
  });

  it("nothing received gives underpaid and days late from today", () => {
    const r = computeMonth(clean({ bankCredit: null, today: "2026-12-17" }));
    expect(r.paid).toBe(0);
    expect(r.verdict).toBe("underpaid");
    expect(r.latePayment.salaryDaysLate).toBe(10);
    expect(flagCodes(r)).toContain("not_received");
  });

  it("flags cash pay for a dormitory resident", () => {
    const r = computeMonth(clean({ livesInDormitory: true, bankCredit: { amount: 600, date: "2026-12-05", method: "cash" } }));
    expect(flagCodes(r)).toContain("cash_in_dormitory");
  });
});

describe("verdict and rounding", () => {
  it("low confidence gives needs_check even when the numbers match", () => {
    const r = computeMonth(clean({ lowConfidenceFields: ["bank.creditAmount"] }));
    expect(r.verdict).toBe("needs_check");
    expect(flagCodes(r)).toContain("low_confidence");
  });

  it("low confidence gives needs_check even when underpaid", () => {
    expect(computeMonth(example({ lowConfidenceFields: ["timecard.totalOvertimeHours"] })).verdict).toBe("needs_check");
  });

  it("a shortfall of S$1 or less is paid in full", () => {
    expect(computeMonth(clean({ bankCredit: { amount: 599, date: "2026-12-05" } })).verdict).toBe("paid_in_full");
  });

  it("a shortfall of S$1.01 is underpaid", () => {
    expect(computeMonth(clean({ bankCredit: { amount: 598.99, date: "2026-12-05" } })).verdict).toBe("underpaid");
  });

  it("more than S$1 extra is overpaid", () => {
    const r = computeMonth(clean({ bankCredit: { amount: 650, date: "2026-12-05" } }));
    expect(r.verdict).toBe("overpaid");
    expect(r.difference).toBe(-50);
  });

  it("rounds each line to cents", () => {
    const r = computeMonth(example({ hours: { kind: "totals", daysWorked: 26, overtimeHours: 7.5, restDaysWorked: 0, publicHolidaysWorked: 0 } }));
    for (const l of r.lines) expect(Math.round(l.amount * 100) / 100).toBe(l.amount);
    expect(r.lines.find((l) => l.label === "Overtime")?.amount).toBe(35.4);
  });

  it("takes reimbursements out of the amount received", () => {
    const r = computeMonth(clean({ payslipLines: [pay("Basic", 600, "basic_salary"), pay("Medical claim", 40, "reimbursement")], bankCredit: { amount: 640, date: "2026-12-05" } }));
    expect(r.paid).toBe(600);
    expect(r.verdict).toBe("paid_in_full");
  });

  it("adds an allowance shown on the payslip to the required pay", () => {
    const r = computeMonth(clean({ payslipLines: [pay("Basic", 600, "basic_salary"), pay("Site allowance", 50, "other_allowance")], bankCredit: { amount: 600, date: "2026-12-05" } }));
    expect(r.requiredGross).toBe(650);
    expect(r.verdict).toBe("underpaid");
  });

  it("flags a basic salary above S$4,500", () => {
    const r = computeMonth(clean({ ipa: { ...IPA600, basicMonthlySalary: 5000 }, bankCredit: { amount: 5000, date: "2026-12-05" } }));
    expect(flagCodes(r)).toContain("workman_not_covered");
  });

  it("flags a missing payslip", () => {
    expect(flagCodes(computeMonth(clean({ payslipLines: [] })))).toContain("no_payslip");
  });

  it("uses the salary period from the input", () => {
    const r = computeMonth(clean({ salaryPeriod: { start: "2026-02-01", end: "2026-02-28" }, bankCredit: { amount: 600, date: "2026-03-07" } }));
    expect(r.latePayment.salaryDueDate).toBe("2026-03-07");
    expect(r.latePayment.salaryDaysLate).toBe(0);
  });

  it("is deterministic", () => {
    expect(computeMonth(example())).toEqual(computeMonth(example()));
  });

  it("keeps PERIOD helpers consistent", () => {
    expect(PERIOD.end).toBe("2026-11-30");
  });
});

describe("properties", () => {
  // Small deterministic generator so the checks repeat exactly.
  let seed = 42;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

  it("required pay never goes down when overtime hours go up", () => {
    for (let i = 0; i < 200; i++) {
      const basic = 400 + Math.floor(rnd() * 2000);
      const h = Math.floor(rnd() * 100);
      const more = h + Math.floor(rnd() * 20);
      const mk = (ot: number) => computeMonth(clean({ ipa: { ...IPA600, basicMonthlySalary: basic }, hours: { kind: "totals", daysWorked: 26, overtimeHours: ot, restDaysWorked: 0, publicHolidaysWorked: 0 } })).requiredGross;
      expect(mk(more)).toBeGreaterThanOrEqual(mk(h));
    }
  });

  it("required pay never goes down when a day in the log gets longer", () => {
    for (let i = 0; i < 100; i++) {
      const endA = 17 + Math.floor(rnd() * 4);
      const endB = endA + Math.floor(rnd() * 3);
      const log = (end: number) => novemberLog((d) => workDay(d, "08:00", d === "2026-11-10" ? `${end}:00` : "17:00"));
      const a = computeMonth(clean({ hours: { kind: "log", days: log(endA) } })).requiredGross;
      const b = computeMonth(clean({ hours: { kind: "log", days: log(endB) } })).requiredGross;
      expect(b).toBeGreaterThanOrEqual(a);
    }
  });

  it("the verdict is never paid_in_full when lowConfidenceFields is not empty", () => {
    for (let i = 0; i < 200; i++) {
      const paid = Math.round(rnd() * 1500 * 100) / 100;
      const r = computeMonth(example({ bankCredit: { amount: paid, date: "2026-12-05" }, lowConfidenceFields: ["x"] }));
      expect(r.verdict).not.toBe("paid_in_full");
    }
  });

  it("the verdict is never paid_in_full while an unclear deduction exists", () => {
    for (let i = 0; i < 200; i++) {
      const paid = Math.round(rnd() * 1500 * 100) / 100;
      const r = computeMonth(clean({ payslipLines: [ded("Other", 1 + Math.round(rnd() * 100), "unclear")], bankCredit: { amount: paid, date: "2026-12-05" } }));
      expect(r.verdict).not.toBe("paid_in_full");
    }
  });

  it("allowed deductions never exceed 50% plus advances, loans and co-operative dues", () => {
    for (let i = 0; i < 200; i++) {
      const lines = [
        ded("Damage", Math.round(rnd() * 400), "deduction_damage_or_loss"),
        ded("Dorm", Math.round(rnd() * 400), "deduction_accommodation"),
        ded("Other", Math.round(rnd() * 400), "deduction_other_with_consent"),
      ];
      const r = computeMonth(clean({ ipa: { ...IPA600, housingDeduction: 400, otherMonthlyDeductions: 400 }, payslipLines: lines }));
      expect(r.allowedDeductions).toBeLessThanOrEqual(300 + 0.001);
    }
  });
});
