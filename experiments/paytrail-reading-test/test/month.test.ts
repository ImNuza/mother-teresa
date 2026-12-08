import { describe, expect, it } from "vitest";
import type { MonthInput } from "@mt/pay-rules";
import { computeMonth, substitute, trueCategory } from "../src/month.ts";

const base: MonthInput = {
  ipa: { basicMonthlySalary: 600, fixedMonthlyAllowances: 0, housingDeduction: 0, otherMonthlyDeductions: 0 },
  hours: { kind: "totals", daysWorked: 26, overtimeHours: 52, restDaysWorked: 0, publicHolidaysWorked: 0 },
  payslipLines: [],
  bankCredit: { amount: 700, date: "2026-12-05" },
  salaryPeriod: { start: "2026-11-01", end: "2026-11-30" },
  lowConfidenceFields: [],
};

describe("trueCategory", () => {
  it("maps generated lines to legal categories", () => {
    expect(trueCategory({ label: "Basic pay", side: "payment", group: "basic" }, [])).toBe("basic_salary");
    expect(trueCategory({ label: "Sunday work", side: "payment", group: "additional" }, [])).toBe("rest_day_pay");
    expect(trueCategory({ label: "Safety bonus", side: "payment", group: "additional" }, [])).toBe("other_allowance");
    expect(trueCategory({ label: "Levy", side: "deduction", group: "deduction" }, [])).toBe("deduction_banned");
    expect(trueCategory({ label: "Misc", side: "deduction", group: "deduction" }, [])).toBe("unclear");
    expect(trueCategory({ label: "Dormitory", side: "deduction", group: "deduction" }, [])).toBe("deduction_accommodation");
    expect(trueCategory({ label: "Utilities", side: "deduction", group: "deduction" }, ["Utilities"])).toBe("deduction_other_with_consent");
  });
});

describe("substitute", () => {
  it("the true input is underpaid", () => {
    expect(computeMonth(base).verdict).toBe("underpaid");
  });
  it("a wrong bank amount that is used can flip the verdict to paid_in_full", () => {
    const wrong = substitute(base, "bank", { creditAmount: 845.45, creditDate: "2026-12-05" }, () => true);
    expect(wrong.bankCredit?.amount).toBe(845.45);
    expect(computeMonth(wrong).verdict).toBe("paid_in_full");
  });
  it("a value the gate does not accept goes to lowConfidenceFields and gives needs_check", () => {
    const gated = substitute(base, "bank", { creditAmount: 845.45, creditDate: "2026-12-05" }, (f) => f !== "creditAmount");
    expect(gated.bankCredit?.amount).toBe(700);
    expect(gated.lowConfidenceFields).toEqual(["creditAmount"]);
    expect(computeMonth(gated).verdict).toBe("needs_check");
  });
  it("a null reading is never used", () => {
    const s = substitute(base, "timecard", { daysWorked: null, totalOvertimeHours: 52, restDaysWorked: 0 }, () => true);
    expect(s.lowConfidenceFields).toEqual(["daysWorked"]);
  });
  it("does not change the input it was given", () => {
    substitute(base, "ipa", { basicMonthlySalary: 1, fixedMonthlyAllowances: 0, housingDeduction: 0, otherMonthlyDeductions: 0 }, () => true);
    expect(base.ipa.basicMonthlySalary).toBe(600);
  });
});
