import { describe, expect, it } from "vitest";
import type { DocResult } from "../../lib/desk/types.ts";
import { groupFiles, parseFileName } from "../../lib/desk/filenames.ts";
import { buildCase, buildRows, honestPanel, reconcileDeductions, toCsv, totals, workingDaysMonSat, fieldKey } from "../../lib/desk/compute.ts";
import { DEFAULT_GATE, judgeField, sameValue } from "../../lib/desk/gate-logic.ts";
import { generateProject, SUBS } from "../../lib/desk/project-seed.ts";
import { viewProject } from "../../lib/desk/project.ts";

describe("file names", () => {
  it("parses worker, month and type", () => {
    expect(parseFileName("W007-2026-11-payslip.jpg")).toEqual({ workerId: "W007", month: "2026-11", docType: "payslip" });
    expect(parseFileName("w007_2026_11_timecard_handwriting.PNG")).toEqual({ workerId: "W007", month: "2026-11", docType: "timecard" });
    expect(parseFileName("W001-2026-11-bank-clean.jpg")).toEqual({ workerId: "W001", month: "2026-11", docType: "bank" });
  });
  it("parses the IPA with or without a month", () => {
    expect(parseFileName("W007-ipa.jpg")).toEqual({ workerId: "W007", month: null, docType: "ipa" });
    expect(parseFileName("W007-ipa-clean.jpg")).toEqual({ workerId: "W007", month: null, docType: "ipa" });
    expect(parseFileName("W007-2026-11-ipa.jpg")).toEqual({ workerId: "W007", month: null, docType: "ipa" });
  });
  it("rejects names that do not match", () => {
    expect(parseFileName("IMG_2034.jpg")).toBeNull();
    expect(parseFileName("W007-2026-13-payslip.jpg")).toBeNull();
    expect(parseFileName("W007-2026-11-receipt.jpg")).toBeNull();
    expect(parseFileName("payslip november.jpg")).toBeNull();
  });
  it("groups files by worker and month, the rest to the unsorted tray", () => {
    const g = groupFiles([{ name: "W1-2026-11-payslip.jpg" }, { name: "W1-2026-11-bank.jpg" }, { name: "W1-ipa.jpg" }, { name: "W2-2026-10-timecard.jpg" }, { name: "photo.jpg" }]);
    expect([...g.workers.keys()].sort()).toEqual(["W1", "W2"]);
    expect(g.workers.get("W1")!.ipa).toHaveLength(1);
    expect(g.workers.get("W1")!.months.get("2026-11")).toHaveLength(2);
    expect(g.unsorted.map((f) => f.name)).toEqual(["photo.jpg"]);
  });
});

describe("gate", () => {
  it("accepts by confidence", () => {
    expect(judgeField(DEFAULT_GATE, { value: 52, confidence: 0.95 }, undefined, "number").accepted).toBe(true);
    expect(judgeField(DEFAULT_GATE, { value: 52, confidence: 0.6 }, undefined, "number").accepted).toBe(false);
    expect(judgeField(DEFAULT_GATE, { value: null, confidence: 0.99 }, undefined, "number").accepted).toBe(false);
  });
  it("accepts by agreement when a second reading exists", () => {
    const g = { ...DEFAULT_GATE, method: "agreement" as const, threshold: 0 };
    // Same rule as the worker app: agreement plus confidence above max(threshold, 0.5).
    expect(judgeField(g, { value: 52, confidence: 0.51 }, { value: 52, confidence: 0.5 }, "number").accepted).toBe(true);
    expect(judgeField(g, { value: 52, confidence: 0.5 }, { value: 52, confidence: 0.5 }, "number").accepted).toBe(false);
    const j = judgeField(g, { value: 52, confidence: 0.99 }, { value: 48, confidence: 0.99 }, "number");
    expect(j.accepted).toBe(false);
    expect(j.reason).toBe("2 readings disagree (52 and 48)");
    expect(sameValue("Oakmere  Pte", "oakmere pte", "text")).toBe(true);
  });
});

const f = (value: number | string | null, confidence = 0.99) => ({ value, confidence });
const calls = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
function worker(id: string, opts: { otHours?: number; otConf?: number; bank?: number | null; bankDate?: string; misc?: number } = {}): DocResult[] {
  const docs: DocResult[] = [
    { id: `${id}-ipa`, workerId: id, month: null, docType: "ipa", model: "t", calls, fields: { basicMonthlySalary: f(600), fixedMonthlyAllowances: f(0), fixedMonthlySalary: f(600), housingDeduction: f(0), otherMonthlyDeductions: f(0) } },
    { id: `${id}-tc`, workerId: id, month: "2026-11", docType: "timecard", model: "t", calls, fields: { month: f("2026-11"), daysWorked: f(26), totalOvertimeHours: f(opts.otHours ?? 52, opts.otConf ?? 0.99), restDaysWorked: f(0) } },
  ];
  if (opts.bank !== null) docs.push({ id: `${id}-bank`, workerId: id, month: "2026-11", docType: "bank", model: "t", calls, fields: { creditAmount: f(opts.bank ?? 845.45), creditDate: f(opts.bankDate ?? "2026-12-05") } });
  if (opts.misc) {
    const lines = [{ label: "Misc", amount: opts.misc, side: "deduction" as const }];
    docs.push({ id: `${id}-slip`, workerId: id, month: "2026-11", docType: "payslip", model: "t", calls, fields: {}, lines, classified: [{ ...lines[0], category: "unclear", confidence: 0.95, reason: "vague" }] });
  }
  return docs;
}

describe("table maths", () => {
  it("computes owed from the rules engine (600 basic, 52 OT hours, paid 700)", () => {
    const r = buildCase("A", "2026-11", worker("A", { bank: 700 }), DEFAULT_GATE, {}, { today: "2026-12-08" });
    expect(r.requiredNet).toBe(845.45);
    expect(r.owed).toBe(145.45);
    expect(r.status).toBe("underpaid");
  });
  it("never shows paid in full when a critical field is below the gate", () => {
    const r = buildCase("B", "2026-11", worker("B", { otConf: 0.5 }), DEFAULT_GATE, {}, { today: "2026-12-08" });
    expect(r.status).toBe("needs_check");
    expect(r.checks[0]).toContain("total overtime hours on the time card");
  });
  it("an officer edit accepts the field and recomputes", () => {
    const docs = worker("C", { otConf: 0.5 });
    const r = buildCase("C", "2026-11", docs, DEFAULT_GATE, { [fieldKey("C-tc", "totalOvertimeHours")]: 40 }, { today: "2026-12-08" });
    expect(r.status).not.toBe("needs_check");
    expect(r.owed).toBe(0);
    expect(r.paid).toBe(845.45);
  });
  it("a missing bank message waits for a check", () => {
    const r = buildCase("D", "2026-11", worker("D", { bank: null }), DEFAULT_GATE, {}, { today: "2026-12-08" });
    expect(r.status).toBe("needs_check");
    expect(r.checks.join(" ")).toContain("no bank message");
  });
  it("an unclear deduction is named in plain words", () => {
    const r = buildCase("E", "2026-11", worker("E", { bank: 795.45, misc: 50 }), DEFAULT_GATE, {}, { today: "2026-12-08" });
    expect(r.status).toBe("needs_check");
    expect(r.checks).toContain('deduction "Misc" is unclear');
  });
  it("totals split confirmed and waiting amounts, and the honest panel counts", () => {
    const docs = [...worker("A", { bank: 700 }), ...worker("B", { otConf: 0.5, bank: 800 }), ...worker("C")];
    const truth = [
      { workerId: "A", month: "2026-11", caseType: "x", requiredNet: 845.45, paid: 700, owed: 145.45, verdict: "underpaid" },
      { workerId: "B", month: "2026-11", caseType: "x", requiredNet: 845.45, paid: 800, owed: 0, verdict: "paid_in_full" },
      { workerId: "C", month: "2026-11", caseType: "x", requiredNet: 845.45, paid: 845.45, owed: 100, verdict: "underpaid" },
    ];
    const rows = buildRows(docs, DEFAULT_GATE, {}, { today: "2026-12-08", truth });
    const t = totals(rows);
    expect(t.confirmedOwed).toBe(145.45);
    expect(t.pendingOwed).toBe(45.45);
    expect(t.byStatus).toEqual({ underpaid: 1, paid_in_full: 1, needs_check: 1 });
    const h = honestPanel(rows);
    expect(h).toMatchObject({ total: 3, within: 1, sentToCheck: 1, wrongNotFlagged: 1, wrongFlagged: 1, wrongRows: ["C-2026-11"] });
    const csv = toCsv(rows, { source: "test", model: "m", date: "d" });
    expect(csv.split("\n")[1]).toBe("worker,month,required_net_sgd,paid_sgd,owed_sgd,late_days,lowest_critical_confidence,status,needs_a_human_check");
    expect(csv).toContain("TOTAL");
  });
  it("reconciles IPA other deductions read as amenities", () => {
    const out = reconcileDeductions([
      { label: "Dormitory", amount: 80, side: "deduction", category: "deduction_accommodation" },
      { label: "Utilities", amount: 120, side: "deduction", category: "deduction_amenities" },
    ], 80, 120);
    expect(out.lines[1].category).toBe("deduction_other_with_consent");
  });
  it("counts Monday to Saturday days", () => {
    expect(workingDaysMonSat("2026-11")).toBe(25);
  });
});

describe("project seed", () => {
  it("has 14 subcontractors and exactly 620 workers, crews 6 to about 110, at least two under 10", () => {
    const p = generateProject();
    expect(p.subs).toHaveLength(14);
    expect(p.subs.reduce((a, s) => a + s.crew, 0)).toBe(620);
    for (const s of p.subs) for (const m of s.months) expect(m.workers).toHaveLength(s.crew);
    expect(p.subs.filter((s) => s.crew < 10).length).toBeGreaterThanOrEqual(2);
    expect(Math.min(...SUBS.map((s) => s.crew))).toBe(6);
    expect(new Set(p.subs.flatMap((s) => s.months[0].workers.map((w) => w.workerId))).size).toBe(620);
  });
  it("is deterministic", () => {
    expect(JSON.stringify(generateProject())).toBe(JSON.stringify(generateProject()));
    expect(JSON.stringify(generateProject(1))).not.toBe(JSON.stringify(generateProject()));
  });
  it("tells the seeded stories in November", () => {
    const v = viewProject(generateProject(), 2);
    const st = (id: string) => v.subs.find((s) => s.sub.id === id)!.assessment;
    expect(v.byStatus.green).toBeGreaterThanOrEqual(6);
    expect(v.byStatus.red).toBeGreaterThanOrEqual(2);
    expect(v.byStatus.red).toBeLessThanOrEqual(4);
    expect(st("SC05").reasons).toContain("18 workers paid after day 7, two months running");
    expect(st("SC02").reasons.join(" ")).toMatch(/Paid overtime is 4\d% below attendance/);
    expect(st("SC08").reasons.join(" ")).toContain("Switch from bank to cash");
    expect(st("SC13").signals.confirmationsHidden).toBe(true);
    const drift = [0, 1, 2].map((i) => viewProject(generateProject(), i).subs.find((s) => s.sub.id === "SC04")!.assessment.status);
    expect(drift).toEqual(["green", "amber", "red"]);
  });
});

import { isVagueLabel, reconcileDeductions as reconcileForTest } from "../../lib/desk/compute";

describe("named deductions against the approval letter", () => {
  it("knows a vague label from a named one", () => {
    for (const l of ["Deduction for other", "LESS MISC", "Site claim", "Sundry", "Adjustment", "TOTAL DEDUCT", "Others"]) expect(isVagueLabel(l)).toBe(true);
    for (const l of ["Transport", "LESS TRANSPORT", "Meals", "Utilities"]) expect(isVagueLabel(l)).toBe(false);
  });
  it("accepts an unclear named deduction that fits the declared amount, and never a vague one", () => {
    const lines = [
      { label: "LESS TRANSPORT", amount: 30, side: "deduction", category: "unclear" },
      { label: "Misc", amount: 20, side: "deduction", category: "unclear" },
    ] as never[];
    const out = reconcileForTest(lines, 0, 60).lines as { category: string }[];
    expect(out[0].category).toBe("deduction_other_with_consent");
    expect(out[1].category).toBe("unclear");
    const tooBig = reconcileForTest(lines, 0, 10).lines as { category: string }[];
    expect(tooBig[0].category).toBe("unclear");
  });
});

import { reconcileAllowances } from "../../lib/desk/compute";

describe("allowances against the approval letter", () => {
  const lines = [
    { label: "Transport allowance", amount: 100, side: "payment", category: "fixed_allowance" },
    { label: "Attendance allowance", amount: 30, side: "payment", category: "other_allowance" },
  ] as never[];
  it("treats allowance lines that add up to the declared amount as fixed allowances", () => {
    const out = reconcileAllowances(lines, 130) as { category: string }[];
    expect(out.map((l) => l.category)).toEqual(["fixed_allowance", "fixed_allowance"]);
  });
  it("leaves the lines alone when they do not add up to the declared amount", () => {
    const out = reconcileAllowances(lines, 100) as { category: string }[];
    expect(out[1].category).toBe("other_allowance");
  });
});
