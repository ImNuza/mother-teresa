import { describe, expect, it } from "vitest";
import { applyGate, type GateConfig } from "../../lib/gate.ts";
import { fieldPasses, parseGateJson } from "../../lib/gate-rule.ts";
import { judgeField, type Gate } from "../../lib/desk/gate-logic.ts";
import { unsureLines, LINE_CONFIDENCE } from "../../lib/desk/compute.ts";
import { computeAll, lowConfidence, nextToAsk, unreadable } from "../../lib/compute.ts";
import type { State } from "../../lib/store.ts";

describe("one gate rule for both apps", () => {
  it("keeps threshold 0 from gate.json (the desk used to fall back to 0.90)", () => {
    expect(parseGateJson({ method: "agreement", threshold: 0 })).toEqual({ method: "agreement", threshold: 0 });
    expect(parseGateJson({ method: "x", threshold: 7 })).toEqual({ method: "confidence", threshold: 0.9 });
  });
  it("agreement: both readings agree and confidence above max(threshold, 0.5)", () => {
    expect(fieldPasses("agreement", 0, true, 0.2, true)).toBe(false);
    expect(fieldPasses("agreement", 0, true, 0.5, true)).toBe(false);
    expect(fieldPasses("agreement", 0, true, 0.51, true)).toBe(true);
    expect(fieldPasses("agreement", 0.8, true, 0.75, true)).toBe(false);
    expect(fieldPasses("agreement", 0, true, 0.99, false)).toBe(false);
    expect(fieldPasses("agreement", 0, false, 0.99, true)).toBe(false);
  });
  it("confidence: at or above the threshold, with the 0.5 floor", () => {
    expect(fieldPasses("confidence", 0.9, true, 0.9, null)).toBe(true);
    expect(fieldPasses("confidence", 0.9, true, 0.89, null)).toBe(false);
    expect(fieldPasses("confidence", 0, true, 0.4, null)).toBe(false);
  });
  it("the worker app and the desk give the same answer on the same readings", () => {
    const cases: [number, number, number, number][] = [
      [52, 0.2, 52, 0.3],
      [52, 0.6, 52, 0.9],
      [52, 0.99, 48, 0.99],
      [52, 0.5, 52, 0.99],
    ];
    for (const threshold of [0, 0.7, 0.9]) {
      const worker: GateConfig = { method: "agreement", threshold, source: "gate.json" };
      const desk: Gate = { method: "agreement", threshold, source: "gate.json" };
      for (const [v1, c1, v2, c2] of cases) {
        const w = applyGate("timecard", { daysWorked: { value: v1, confidence: c1 } }, worker, { daysWorked: { value: v2, confidence: c2 } }).daysWorked!.passed;
        const d = judgeField(desk, { value: v1, confidence: c1 }, { value: v2, confidence: c2 }, "number").accepted;
        expect(d).toBe(w);
      }
    }
  });
});

const IPA = { fixedMonthlyAllowances: 90, housingDeduction: 150, otherMonthlyDeductions: 50 };
const line = (side: "payment" | "deduction", category: string, amount: number, confidence: number) =>
  ({ side, category, amount, confidence }) as Parameters<typeof unsureLines>[0][number];

describe("unsure payslip lines go to a person", () => {
  it("an unsure payment line goes to a person (not only deductions)", () => {
    expect(LINE_CONFIDENCE).toBe(0.9);
    expect(unsureLines([line("payment", "overtime_pay", 300, 0.7)], IPA)).toEqual([0]);
    expect(unsureLines([line("payment", "overtime_pay", 300, 0.95)], IPA)).toEqual([]);
  });
  it("allowance lines that add up to the IPA fixed allowances are anchored", () => {
    expect(unsureLines([line("payment", "fixed_allowance", 90, 0.7)], IPA)).toEqual([]);
    expect(unsureLines([line("payment", "other_allowance", 120, 0.7)], IPA)).toEqual([0]);
  });
  it("declared deductions that fit the IPA are anchored; others go to a person", () => {
    expect(unsureLines([line("deduction", "deduction_accommodation", 150, 0.6)], IPA)).toEqual([]);
    expect(unsureLines([line("deduction", "deduction_accommodation", 260, 0.6)], IPA)).toEqual([0]);
    expect(unsureLines([line("deduction", "deduction_loan", 40, 0.6)], IPA)).toEqual([0]);
  });
  it("an edited line never goes to a person", () => {
    expect(unsureLines([{ ...line("payment", "overtime_pay", 300, 0.2), edited: true }], IPA)).toEqual([]);
  });
});

describe("worker app: an unsure line stops 'paid in full'", () => {
  const field = (value: number | string) => ({ value, confidence: 0.99, passed: true, critical: true, label: "x", kind: "money" });
  const state = (category: string, confidence: number) =>
    ({
      docs: {
        ipa: { status: "read", fields: { basicMonthlySalary: field(800), fixedMonthlyAllowances: field(90), housingDeduction: field(0), otherMonthlyDeductions: field(0) } },
        payslip: { status: "read", fields: {}, lines: [{ label: "Site bonus", amount: 90, side: "payment" }], classified: [{ label: "Site bonus", amount: 90, side: "payment", category, confidence, reason: "" }] },
      },
      log: {},
    }) as unknown as State;
  it("lists an unsure, unanchored line", () => {
    expect(lowConfidence(state("overtime_pay", 0.7), ["ipa", "payslip"])).toEqual(["payslip.line:Site bonus"]);
  });
  it("does not list a line that the IPA anchors or a sure line", () => {
    expect(lowConfidence(state("other_allowance", 0.7), ["ipa", "payslip"])).toEqual([]);
    expect(lowConfidence(state("overtime_pay", 0.95), ["ipa", "payslip"])).toEqual([]);
  });
});

describe("chat flow: a time card that could not be read", () => {
  const ok = (value: number | string) => ({ value, confidence: 0.99, passed: true, critical: true, label: "x", kind: "money" });
  const none = (label: string) => ({ value: null, confidence: 0, passed: false, critical: true, label, kind: "number" });
  const zaw = () =>
    ({
      docs: {
        ipa: { status: "read", fields: { basicMonthlySalary: ok(800), fixedMonthlyAllowances: ok(0), housingDeduction: ok(0), otherMonthlyDeductions: ok(0) } },
        timecard: { status: "read", fields: { month: none("Month"), daysWorked: none("Days worked"), totalOvertimeHours: none("Total overtime hours"), restDaysWorked: none("Rest days worked") } },
      },
      log: {},
      hoursSource: "card",
    }) as unknown as State;
  it("does not ask for the same time card again", () => {
    expect(nextToAsk(zaw())).toBe("payslip");
  });
  it("lists what could not be read, for the case officer message", () => {
    expect(unreadable(zaw())).toEqual([{ docType: "timecard", fields: ["Month", "Days worked", "Total overtime hours", "Rest days worked"] }]);
  });
  it("gives no result (so never 'paid in full') when the bank message is in too", () => {
    const s = zaw() as unknown as { docs: Record<string, unknown> };
    s.docs.bank = { status: "read", fields: { creditAmount: ok(800), creditDate: ok("2026-12-05") } };
    expect(computeAll(s as unknown as State)).toBeNull();
    expect(nextToAsk(s as unknown as State)).toBe("payslip");
  });
});

import { restDaysFromRows } from "../../lib/compute";

describe("rest days from the day rows of a time card", () => {
  const month = (worked: number[]) => Array.from({ length: 30 }, (_, i) => ({ day: i + 1, restDay: (i + 1) % 7 === 1, timeIn: (i + 1) % 7 !== 1 || worked.includes(i + 1) ? "08:00" : null }));
  it("counts 0 when no rest day has a time in", () => expect(restDaysFromRows(month([]))).toBe(0));
  it("counts the rest days that have a time in", () => expect(restDaysFromRows(month([1, 15]))).toBe(2));
  it("gives null when the rows are not a full month", () => expect(restDaysFromRows(month([]).slice(0, 10))).toBeNull());
  it("gives null with no rows", () => expect(restDaysFromRows(undefined)).toBeNull());
});
