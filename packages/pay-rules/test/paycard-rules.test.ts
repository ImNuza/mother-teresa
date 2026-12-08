import { describe, expect, it } from "vitest";
import { RULES, payCard, hourlyBasicRate, overtimeHourRate, dailyBasicRate, normalHoursPerDay, money, round2 } from "../src/index.ts";
import { IPA600 } from "./helpers.ts";

describe("RULES", () => {
  it("has every rule from the dossier table", () => {
    for (const id of [
      "salary_period", "pay_deadline", "wp_fixed_salary", "payment_method", "normal_hours", "max_hours", "overtime_rate",
      "rest_day", "public_holiday", "allowed_deductions", "damage_loss_cap", "accommodation_cap", "advance_loan_cap",
      "total_deduction_cap", "wp_deduction_consent", "banned_deductions", "itemised_payslip", "key_employment_terms",
    ]) expect(RULES[id], id).toBeDefined();
  });

  it("gives each rule a title, plain words, a source and an https link", () => {
    for (const r of Object.values(RULES)) {
      expect(r.title.length).toBeGreaterThan(3);
      expect(r.plain.length).toBeGreaterThan(20);
      expect(r.source.length).toBeGreaterThan(3);
      expect(r.url).toMatch(/^https:\/\//);
    }
  });

  it("marks the public holiday rule as not verified", () => {
    expect(RULES.public_holiday.verified).toBe(false);
  });

  it("marks the verified table rules as verified", () => {
    expect(RULES.overtime_rate.verified).toBe(true);
    expect(RULES.total_deduction_cap.verified).toBe(true);
  });

  it("has no emoji or long dashes in user-visible text", () => {
    for (const r of Object.values(RULES)) expect(`${r.title} ${r.plain}`).not.toMatch(/[\u2013\u2014\u{1F300}-\u{1FAFF}]/u);
  });
});

describe("payCard", () => {
  const card = payCard(IPA600);

  it("computes the hourly basic rate with (12 x basic) / (52 x 44)", () => {
    expect(card.hourlyBasicRate.toFixed(4)).toBe("3.1469");
    expect(hourlyBasicRate(600)).toBeCloseTo(7200 / 2288, 10);
  });

  it("computes the overtime rate as 1.5 x the hourly rate", () => {
    expect(card.overtimeHourRate.toFixed(4)).toBe("4.7203");
    expect(overtimeHourRate(600)).toBeCloseTo(1.5 * hourlyBasicRate(600), 10);
  });

  it("computes the daily basic rate for a 6-day week as basic / 26", () => {
    expect(card.dailyBasicRate).toBeCloseTo(600 / 26, 10);
    expect(dailyBasicRate(600, 5)).toBeCloseTo(7200 / 260, 10);
  });

  it("adds fixed allowances to the fixed monthly salary", () => {
    const c = payCard({ ...IPA600, fixedMonthlyAllowances: 150 });
    expect(c.fixedMonthlySalary).toBe(750);
  });

  it("does not add allowances to the overtime base", () => {
    const c = payCard({ ...IPA600, fixedMonthlyAllowances: 150 });
    expect(c.overtimeHourRate).toBeCloseTo(overtimeHourRate(600), 10);
  });

  it("computes deduction limits in dollars from the fixed monthly salary", () => {
    const c = payCard({ ...IPA600, fixedMonthlyAllowances: 200 });
    expect(c.deductionLimits).toEqual({ base: 800, damageOrLoss: 200, accommodationAndAmenities: 200, advanceOrLoanInstalment: 200, total: 400 });
  });

  it("gives the pay deadline rule", () => {
    expect(card.payDeadlineRule).toMatch(/7 days/);
    expect(card.payDeadlineRule).toMatch(/14 days/);
  });

  it("computes the net after declared deductions", () => {
    const c = payCard({ ...IPA600, fixedMonthlyAllowances: 100, housingDeduction: 50, otherMonthlyDeductions: 20 });
    expect(c.expectedNetWithoutOvertime).toBe(630);
  });

  it("gives each line a known rule id", () => {
    for (const l of card.lines) expect(RULES[l.ruleId], l.label).toBeDefined();
  });

  it("uses a 9-hour normal day for a 5-day week", () => {
    expect(normalHoursPerDay(5)).toBe(9);
    expect(normalHoursPerDay(6)).toBe(8);
    expect(payCard({ ...IPA600, daysPerWeek: 5 }).normalHoursPerDay).toBe(9);
  });

  it("rejects a negative salary", () => {
    expect(() => payCard({ ...IPA600, basicMonthlySalary: -1 })).toThrow();
  });
});

describe("money helpers", () => {
  it("formats SGD with 2 decimals and thousands", () => {
    expect(money(600)).toBe("S$600.00");
    expect(money(1234.5)).toBe("S$1,234.50");
    expect(money(-145.45)).toBe("-S$145.45");
  });

  it("rounds half cents up", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round2(245.4545)).toBe(245.45);
  });
});
