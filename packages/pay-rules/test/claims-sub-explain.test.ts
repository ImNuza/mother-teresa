import { describe, expect, it } from "vitest";
import { assessSubcontractor, claimDeadlines, computeMonth, explain, fill, payCard, salaryDueDate, type SubcontractorMonth, type SubWorkerMonth } from "../src/index.ts";
import { IPA600, clean, ded, example } from "./helpers.ts";

describe("claimDeadlines", () => {
  it("gives 60 days after the salary due date for a claim against the principal", () => {
    const due = salaryDueDate("2026-11-30"); // 2026-12-07
    const r = claimDeadlines({ salaryDueDate: due, today: "2026-12-08", stillEmployed: true });
    expect(r.principalClaimDeadline).toBe("2027-02-05");
    expect(r.principalClaimDaysLeft).toBe(59);
    expect(r.principalClaimOpen).toBe(true);
  });

  it("gives 1 year for a TADM claim while employed", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-12-07", today: "2026-12-08", stillEmployed: true });
    expect(r.tadmDeadline).toBe("2027-12-07");
    expect(r.tadmBasis).toBe("employed_1_year");
  });

  it("gives 6 months after the last day of work after leaving", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-12-07", today: "2026-12-08", stillEmployed: false, lastDayOfWork: "2026-08-31" });
    expect(r.tadmDeadline).toBe("2027-02-28");
    expect(r.tadmDaysLeft).toBe(82);
  });

  it("shows a passed principal deadline as closed", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-09-07", today: "2026-12-08", stillEmployed: true });
    expect(r.principalClaimDaysLeft).toBeLessThan(0);
    expect(r.principalClaimOpen).toBe(false);
  });

  it("returns null for TADM when the last day of work is unknown", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-12-07", today: "2026-12-08", stillEmployed: false });
    expect(r.tadmDeadline).toBeNull();
    expect(r.tadmOpen).toBeNull();
  });

  it("cites rules on each line", () => {
    const r = claimDeadlines({ salaryDueDate: "2026-12-07", today: "2026-12-08", stillEmployed: true });
    expect(r.lines.map((l) => l.ruleId)).toEqual(["principal_claim", "principal_claim", "tadm_claim"]);
  });
});

const worker = (i: number, over: Partial<SubWorkerMonth> = {}): SubWorkerMonth => ({
  workerId: `W${i}`,
  requiredPay: 845.45,
  attendanceOvertimeHours: 52,
  paidOvertimeHours: 52,
  payment: { method: "bank", amount: 845.45, date: "2026-12-05" },
  deductionCategories: [],
  ...over,
});

const month = (m: string, end: string, workers: SubWorkerMonth[], confirmations?: SubcontractorMonth["confirmations"]): SubcontractorMonth => ({ month: m, salaryPeriodEnd: end, workers, confirmations });
const crew = (n: number, f: (i: number) => Partial<SubWorkerMonth> = () => ({})) => Array.from({ length: n }, (_, i) => worker(i, f(i)));

describe("assessSubcontractor", () => {
  it("is green when everything is on time and in full", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(20))]);
    expect(r.status).toBe("green");
    expect(r.reasons[0]).toContain("No warning signs");
  });

  it("is red when many workers are paid after day 7, two months running", () => {
    const late = (end: string, date: string) => crew(30, (i) => (i < 18 ? { payment: { method: "bank", amount: 845.45, date } } : {}));
    const r = assessSubcontractor([month("2026-10", "2026-10-31", late("2026-10-31", "2026-11-12")), month("2026-11", "2026-11-30", late("2026-11-30", "2026-12-12"))]);
    expect(r.status).toBe("red");
    expect(r.reasons).toContain("18 workers paid after day 7, two months running");
    expect(r.signals.latePayDrift).toBe(true);
  });

  it("is amber when a few workers are paid late in one month", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(20, (i) => (i < 3 ? { payment: { method: "bank", amount: 845.45, date: "2026-12-09" } } : {})))]);
    expect(r.status).toBe("amber");
    expect(r.signals.latePaidCount).toBe(3);
  });

  it("finds a switch from bank to cash", () => {
    const cash = crew(20, (i) => (i < 12 ? { payment: { method: "cash", amount: 845.45, date: "2026-12-05" } } : {}));
    const r = assessSubcontractor([month("2026-10", "2026-10-31", crew(20, () => ({ payment: { method: "bank", amount: 845.45, date: "2026-11-05" } }))), month("2026-11", "2026-11-30", cash)]);
    expect(r.signals.cashSwitch).toBeCloseTo(0.6);
    expect(r.status).toBe("red");
    expect(r.reasons.some((x) => x.startsWith("Switch from bank to cash: 60%"))).toBe(true);
  });

  it("finds a gap between attendance overtime and paid overtime", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(20, () => ({ paidOvertimeHours: 30 })))]);
    expect(r.signals.overtimeGap).toBeCloseTo(1 - 30 / 52);
    expect(r.reasons.some((x) => x.includes("below attendance"))).toBe(true);
  });

  it("finds overtime stuck at exactly 72 hours", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(20, () => ({ attendanceOvertimeHours: 72, paidOvertimeHours: 72 })))]);
    expect(r.signals.overtimeAtCapShare).toBe(1);
    expect(r.status).toBe("red");
  });

  it("finds unclear or banned deductions on many payslips", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(20, (i) => ({ deductionCategories: i < 12 ? ["unclear"] : [] })))]);
    expect(r.signals.unclearOrBannedShare).toBe(0.6);
    expect(r.reasons.some((x) => x.includes("12 of 20 payslips"))).toBe(true);
  });

  it("is at least amber for one banned deduction", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(20, (i) => ({ deductionCategories: i === 0 ? ["deduction_banned"] : [] })))]);
    expect(r.status).toBe("amber");
  });

  it("measures short pay share and size", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(20, (i) => (i < 6 ? { payment: { method: "bank", amount: 700, date: "2026-12-05" } } : {})))]);
    expect(r.signals.shortPaidCount).toBe(6);
    expect(r.signals.shortfallTotal).toBe(872.7);
    expect(r.status).toBe("red");
  });

  it("uses not-received confirmations for a crew of 10 or more", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(12), { received: 8, notReceived: 4 })]);
    expect(r.signals.notReceivedShare).toBeCloseTo(1 / 3);
    expect(r.status).toBe("red");
  });

  it("hides confirmations for a crew under 10 and says so", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(9), { received: 0, notReceived: 9 })]);
    expect(r.signals.notReceivedShare).toBeNull();
    expect(r.signals.confirmationsHidden).toBe(true);
    expect(r.status).toBe("green");
    expect(r.notes.join(" ")).toContain("fewer than 10");
  });

  it("finds rising late pay over three months", () => {
    const m = (mm: string, end: string, date: string, k: number) =>
      month(mm, end, crew(20, (i) => ({ payment: { method: "bank", amount: 845.45, date: i < k ? date : end } })));
    const r = assessSubcontractor([m("2026-09", "2026-09-30", "2026-10-09", 0), m("2026-10", "2026-10-31", "2026-11-09", 1), m("2026-11", "2026-11-30", "2026-12-09", 1)]);
    expect(r.signals.latePaidShareByMonth.map((x) => x.share)).toEqual([0, 0.05, 0.05]);
    const r2 = assessSubcontractor([m("2026-09", "2026-09-30", "2026-10-09", 0), m("2026-10", "2026-10-31", "2026-11-09", 1), m("2026-11", "2026-11-30", "2026-12-09", 3)]);
    expect(r2.signals.latePayDrift).toBe(true);
  });

  it("counts an unpaid worker as late and short", () => {
    const r = assessSubcontractor([month("2026-11", "2026-11-30", crew(10, (i) => (i === 0 ? { payment: null } : {})))]);
    expect(r.signals.latePaidCount).toBe(1);
    expect(r.signals.shortPaidCount).toBe(1);
  });

  it("rejects an empty list", () => {
    expect(() => assessSubcontractor([])).toThrow();
  });
});

describe("explain", () => {
  const card = payCard(IPA600);

  it("gives the worked example as fixed sentences with values", () => {
    const s = explain(computeMonth(example()), card, { month: "November 2026" });
    expect(s[0]).toEqual({ key: "approved_salary", template: "Your approved salary is {amount}.", values: { amount: "S$600.00" } });
    const text = s.map((x) => fill(x)).join(" ");
    expect(text).toContain("In November 2026 you worked 26 days and 52 overtime hours.");
    expect(text).toContain("Overtime at 1.5 times your hourly rate is S$245.45.");
    expect(text).toContain("You should get S$845.45 before allowed deductions.");
    expect(text).toContain("Your bank shows S$700.00.");
    expect(text).toContain("The difference is S$145.45.");
  });

  it("adds the safeguard sentence for needs_check and never says paid correctly", () => {
    const s = explain(computeMonth(clean({ lowConfidenceFields: ["bank.creditAmount"] })), card);
    const keys = s.map((x) => x.key);
    expect(keys).toContain("needs_check");
    expect(keys).not.toContain("paid_in_full");
    const text = s.map((x) => fill(x)).join(" ");
    expect(text).toContain("I could not read everything clearly. Please check with a case officer.");
    expect(text.toLowerCase()).not.toContain("paid correctly");
  });

  it("says paid in full only for that verdict", () => {
    expect(explain(computeMonth(clean()), card).map((x) => x.key)).toContain("paid_in_full");
  });

  it("explains a banned and an unclear deduction", () => {
    const r = computeMonth(clean({ payslipLines: [ded("Levy", 100, "deduction_banned"), ded("Others", 30, "unclear")], bankCredit: { amount: 470, date: "2026-12-05" } }));
    const keys = explain(r, card).map((x) => x.key);
    expect(keys).toContain("deduction_banned");
    expect(keys).toContain("deduction_unclear");
    expect(keys).toContain("difference_short_range");
  });

  it("keeps every placeholder filled", () => {
    const r = computeMonth(example({ bankCredit: { amount: 700, date: "2026-12-20" }, payslipLines: [ded("Dorm", 50, "deduction_accommodation")] }));
    for (const s of explain(r, card)) {
      for (const k of s.template.match(/\{(\w+)\}/g) ?? []) expect(s.values[k.slice(1, -1)], `${s.key} ${k}`).toBeTruthy();
    }
  });

  it("has no emoji or long dashes in templates", () => {
    for (const s of explain(computeMonth(example()), card)) expect(s.template).not.toMatch(/[\u2013\u2014\u{1F300}-\u{1FAFF}]/u);
  });
});
