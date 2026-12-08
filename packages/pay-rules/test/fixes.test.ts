// Tests for the fixes made after docs/audit-pay-rules.md (8 December 2026).
import { describe, expect, it } from "vitest";
import { RULES, claimDeadlines, computeMonth, estimateWorkingDays, explain, payCard, type DayEntry } from "../src/index.ts";
import { IPA600, PERIOD, clean, ded, example, novemberLog, pay, workDay } from "./helpers.ts";

const codes = (r: { flags: { code: string }[] }) => r.flags.map((f) => f.code);

describe("fix 1: flagged deductions and the 50% total cap", () => {
  it("flagged amount inside the cap room lowers the low end in full", () => {
    const r = computeMonth(clean({
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Damage", 100, "deduction_damage_or_loss"), ded("Admin fee", 100, "deduction_other_with_consent")],
      bankCredit: { amount: 400, date: "2026-12-05" },
    }));
    expect(r.requiredNet).toBe(500);
    expect(r.flaggedDeductions).toBe(100);
    expect(r.flaggedDeductionsWithinCap).toBe(100);
    expect(r.requiredNetIfFlaggedAllowed).toBe(400);
    expect(r.verdict).toBe("needs_check");
  });

  it("only the part of a flagged amount under the cap counts: allowed 250, room 50", () => {
    const r = computeMonth(clean({
      ipa: { ...IPA600, housingDeduction: 100 },
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Damage", 150, "deduction_damage_or_loss"), ded("Dorm", 100, "deduction_accommodation"), ded("Admin fee", 100, "deduction_other_with_consent")],
      bankCredit: { amount: 250, date: "2026-12-05" },
    }));
    expect(r.allowedDeductions).toBe(250);
    expect(r.flaggedDeductionsWithinCap).toBe(50);
    expect(r.requiredNetIfFlaggedAllowed).toBe(300);
    expect(r.differenceIfFlaggedAllowed).toBe(50);
    expect(r.verdict).toBe("underpaid");
  });

  it("an unclear deduction is outside the cap and still counts in full", () => {
    const r = computeMonth(clean({
      ipa: { ...IPA600, housingDeduction: 150 },
      payslipLines: [pay("Basic salary", 600, "basic_salary"), ded("Damage", 150, "deduction_damage_or_loss"), ded("Dorm", 150, "deduction_accommodation"), ded("Misc", 80, "unclear")],
      bankCredit: { amount: 220, date: "2026-12-05" },
    }));
    expect(r.flaggedDeductionsWithinCap).toBe(80);
    expect(r.requiredNetIfFlaggedAllowed).toBe(220);
    expect(r.verdict).toBe("needs_check");
  });
});

describe("fix 2: working days for the absence cut with totals input", () => {
  it("estimates the working days from the salary period: November 2026, 6-day week = 25", () => {
    expect(estimateWorkingDays(PERIOD, 6)).toEqual({ days: 25, restWeekdays: "Sunday" });
    expect(estimateWorkingDays(PERIOD, 5).days).toBe(21);
    expect(estimateWorkingDays(PERIOD, 5.5).days).toBe(23);
  });

  it("uses the estimate, not daysWorked + absence, and flags it", () => {
    // daysWorked 26 includes rest days in error; the old default would divide by 28.
    const r = computeMonth(clean({
      hours: { kind: "totals", daysWorked: 26, overtimeHours: 0, restDaysWorked: 2, publicHolidaysWorked: 0, unpaidAbsenceDays: 2 },
      payslipLines: [],
      bankCredit: { amount: 552, date: "2026-12-05" },
    }));
    const cut = r.lines.find((l) => l.ruleId === "incomplete_month");
    expect(cut?.amount).toBe(-48);
    expect(cut?.formula).toContain("25 working days");
    expect(codes(r)).toContain("working_days_estimated");
  });

  it("uses daysPerWeek: 5-day week gives 21 working days", () => {
    const r = computeMonth(clean({
      ipa: { ...IPA600, daysPerWeek: 5 },
      hours: { kind: "totals", daysWorked: 19, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0, unpaidAbsenceDays: 2 },
    }));
    expect(r.lines.find((l) => l.ruleId === "incomplete_month")?.amount).toBe(-57.14);
  });

  it("no estimate and no flag when workingDaysInMonth is given or there is no absence", () => {
    const given = computeMonth(clean({ hours: { kind: "totals", daysWorked: 24, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0, unpaidAbsenceDays: 2, workingDaysInMonth: 26 } }));
    expect(codes(given)).not.toContain("working_days_estimated");
    expect(codes(computeMonth(clean()))).not.toContain("working_days_estimated");
  });

  it("explain() says the working days were estimated", () => {
    const r = computeMonth(clean({ hours: { kind: "totals", daysWorked: 23, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0, unpaidAbsenceDays: 2 } }));
    const s = explain(r, payCard(IPA600)).find((x) => x.key === "working_days_estimated");
    expect(s?.values.days).toBe("25");
  });
});

describe("fix 3: paidLate and the unverified-rule sentence", () => {
  it("paidLate is false on time and true when the salary came late; the verdict stays paid_in_full", () => {
    expect(computeMonth(clean({ bankCredit: { amount: 600, date: "2026-12-07" } })).paidLate).toBe(false);
    const late = computeMonth(clean({ bankCredit: { amount: 600, date: "2026-12-08" } }));
    expect(late.paidLate).toBe(true);
    expect(late.verdict).toBe("paid_in_full");
    expect(late.latePayment.salaryDaysLate).toBe(1);
  });

  it("a month with overtime: on time on 7 Dec; paid on 15 Dec, salary and overtime are both late", () => {
    expect(computeMonth(example({ bankCredit: { amount: 845.45, date: "2026-12-07" } })).paidLate).toBe(false);
    const r = computeMonth(example({ bankCredit: { amount: 845.45, date: "2026-12-15" } }));
    expect(r.paidLate).toBe(true);
    expect(codes(r)).toContain("late_overtime");
  });

  it("paidLate is false when nothing was received (not_received covers it)", () => {
    const r = computeMonth(clean({ bankCredit: null, today: "2026-12-20" }));
    expect(r.paidLate).toBe(false);
    expect(codes(r)).toContain("not_received");
  });

  it("explain() has a late sentence for a late month", () => {
    const keys = explain(computeMonth(clean({ bankCredit: { amount: 600, date: "2026-12-10" } })), payCard(IPA600)).map((s) => s.key);
    expect(keys).toContain("late_salary");
  });

  it("explain() voices rule_not_verified once per rule", () => {
    const r = computeMonth(clean({ hours: { kind: "totals", daysWorked: 23, overtimeHours: 0, restDaysWorked: 0, publicHolidaysWorked: 0, unpaidAbsenceDays: 2, workingDaysInMonth: 25 } }));
    const ss = explain(r, payCard(IPA600)).filter((x) => x.key === "rule_not_verified");
    expect(ss).toHaveLength(1);
    expect(ss[0]!.template).toBe("One rule in this calculation is not yet checked against the Ministry of Manpower page: {rule}.");
    expect(ss[0]!.values.rule).toBe(RULES.incomplete_month!.title);
  });
});

describe("fix 4: safe principal claim date", () => {
  it("adds 60 days from the end of the salary period, next to the current date", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-12-07", today: "2026-12-08", stillEmployed: true });
    expect(r.principalClaimDeadline).toBe("2027-02-05");
    expect(r.principalClaimDeadlineEarliest).toBe("2027-01-29");
    expect(r.principalClaimDaysLeftEarliest).toBe(52);
    const line = r.lines.find((l) => l.label.startsWith("To be safe"));
    expect(line?.label).toBe("To be safe, file the claim against the main contractor before 2027-01-29");
    expect(line?.date).toBe("2027-01-29");
  });

  it("uses salaryPeriodEnd when given", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-12-07", salaryPeriodEnd: "2026-11-28", today: "2026-12-08", stillEmployed: true });
    expect(r.principalClaimDeadlineEarliest).toBe("2027-01-27");
  });
});

describe("fix 5: TADM limit after leaving", () => {
  it("uses 6 months from leaving when that is earlier", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-09-07", today: "2026-12-08", stillEmployed: false, lastDayOfWork: "2026-08-31" });
    expect(r.tadmDeadline).toBe("2027-02-28");
    expect(r.tadmLimitFrom).toBe("last_day_6_months");
    expect(r.tadmBasis).toBe("left_6_months");
  });

  it("uses 1 year from the salary due date when that is earlier", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-01-07", today: "2026-12-08", stillEmployed: false, lastDayOfWork: "2026-11-30" });
    expect(r.tadmDeadline).toBe("2027-01-07");
    expect(r.tadmLimitFrom).toBe("salary_due_1_year");
  });

  it("marks the TADM rule not verified, with a note", () => {
    expect(RULES.tadm_claim!.verified).toBe(false);
    expect(RULES.tadm_claim!.note).toBe("check the TADM page");
  });
});

describe("fix 6: a day with the same start and end, or more than 16 hours", () => {
  const withDay = (day: DayEntry) => novemberLog((d) => (d === "2026-11-03" ? day : workDay(d)));
  const baseline = computeMonth(clean({ hours: { kind: "log", days: withDay({ date: "2026-11-03", type: "work" }) } }));

  it("08:00 to 08:00 counts 0 hours and is flagged", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: withDay(workDay("2026-11-03", "08:00", "08:00")) } }));
    expect(r.overtimeHours).toBe(baseline.overtimeHours);
    expect(r.normalHours).toBe(baseline.normalHours);
    expect(codes(r)).toContain("day_hours_unclear");
    expect(codes(r)).not.toContain("day_over_12_hours");
    expect(r.flags.find((f) => f.code === "day_hours_unclear")?.message).toContain("Check the hours for 2026-11-03");
    expect(explain(r, payCard(IPA600)).map((s) => s.key)).toContain("day_hours_unclear");
  });

  it("17 hours counts 0 hours and is flagged", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: withDay(workDay("2026-11-03", "06:00", "23:30", 30)) } }));
    expect(r.overtimeHours).toBe(baseline.overtimeHours);
    expect(codes(r)).toContain("day_hours_unclear");
  });

  it("a night shift of 8 hours past midnight still counts", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: withDay(workDay("2026-11-03", "21:00", "06:00")) } }));
    expect(codes(r)).not.toContain("day_hours_unclear");
    expect(r.daysWorked).toBe(baseline.daysWorked + 1);
  });

  it("13 hours is still counted and gives day_over_12_hours", () => {
    const r = computeMonth(clean({ hours: { kind: "log", days: withDay(workDay("2026-11-03", "07:00", "21:00")) } }));
    expect(codes(r)).toContain("day_over_12_hours");
    expect(codes(r)).not.toContain("day_hours_unclear");
  });
});
