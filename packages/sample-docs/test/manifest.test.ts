import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DOC_FIELDS, DOC_STYLES, type DocType } from "@mt/schemas";
import { DEMO_SET, OUT_DIR, docPath, loadManifest, loadWorkers } from "../src/index.ts";

const manifest = loadManifest();
const world = loadWorkers();
const r2 = (n: number) => Math.round(n * 100) / 100;

const kindOk = (kind: string, v: unknown) => {
  if (kind === "money") return typeof v === "number" && Number.isFinite(v) && r2(v) === v;
  if (kind === "number") return typeof v === "number" && Number.isFinite(v);
  if (kind === "date") return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
  if (kind === "month") return typeof v === "string" && /^\d{4}-\d{2}$/.test(v);
  return typeof v === "string" && v.length > 0;
};

describe("manifest fields", () => {
  it("has every DOC_FIELDS field with the right kind", () => {
    for (const d of manifest) {
      const specs = DOC_FIELDS[d.docType];
      expect(Object.keys(d.fields).sort()).toEqual(specs.map((s) => s.name).sort());
      for (const s of specs) expect(kindOk(s.kind, d.fields[s.name]), `${d.id} ${s.name}`).toBe(true);
    }
  });
  it("payslips carry lines and time cards carry days", () => {
    for (const d of manifest) {
      if (d.docType === "payslip") expect(d.lines!.length).toBeGreaterThan(0);
      if (d.docType === "timecard") expect(d.days!.length).toBeGreaterThanOrEqual(28);
    }
  });
});

describe("arithmetic", () => {
  it("payslip net = payments minus deductions, and totals match the lines", () => {
    for (const d of manifest.filter((x) => x.docType === "payslip")) {
      const f = d.fields as Record<string, number>;
      const pay = r2(d.lines!.filter((l) => l.side === "payment").reduce((s, l) => s + l.amount, 0));
      const ded = r2(d.lines!.filter((l) => l.side === "deduction").reduce((s, l) => s + l.amount, 0));
      expect(r2(pay - ded)).toBeCloseTo(f.netPay, 2);
      expect(ded).toBeCloseTo(f.deductionsTotal, 2);
      expect(r2(f.basicSalary + f.allowancesTotal + f.additionalPaymentsTotal + f.overtimePay - f.deductionsTotal)).toBeCloseTo(f.netPay, 2);
    }
  });
  it("time card totals match the day rows", () => {
    for (const d of manifest.filter((x) => x.docType === "timecard")) {
      const worked = d.days!.filter((x) => x.timeIn !== null);
      expect(d.fields.daysWorked).toBe(worked.length);
      expect(d.fields.totalOvertimeHours).toBeCloseTo(worked.reduce((s, x) => s + (x.overtimeHours ?? 0), 0), 2);
      expect(d.fields.restDaysWorked).toBe(worked.filter((x) => x.restDay).length);
    }
  });
  it("IPA fixed monthly salary = basic + allowances", () => {
    for (const d of manifest.filter((x) => x.docType === "ipa")) {
      const f = d.fields as Record<string, number>;
      expect(r2(f.basicMonthlySalary + f.fixedMonthlyAllowances)).toBe(f.fixedMonthlySalary);
      expect(f.basicMonthlySalary).toBeGreaterThanOrEqual(500);
      expect(f.basicMonthlySalary).toBeLessThanOrEqual(1100);
    }
  });
});

describe("reading test split", () => {
  const rt = manifest.filter((d) => d.inReadingTest);
  it("has at least 60 documents, balanced by type and style", () => {
    expect(rt.length).toBeGreaterThanOrEqual(60);
    const types: DocType[] = ["ipa", "payslip", "timecard", "bank"];
    const cell = rt.length / (types.length * DOC_STYLES.length);
    for (const t of types)
      for (const s of DOC_STYLES) {
        const c = rt.filter((d) => d.docType === t && d.style === s);
        expect(c.length, `${t}/${s}`).toBe(cell);
        expect(c.filter((d) => d.split === "calibration").length).toBe(cell / 2);
        expect(c.filter((d) => d.split === "test").length).toBe(cell / 2);
      }
  });
  it("documents outside the reading test have no split", () => {
    for (const d of manifest.filter((x) => !x.inReadingTest)) expect(d.split).toBeUndefined();
  });
});

describe("files and world", () => {
  it("every file exists and ids are unique", () => {
    expect(new Set(manifest.map((d) => d.id)).size).toBe(manifest.length);
    for (const d of manifest) expect(existsSync(docPath(d.id)), d.file).toBe(true);
  });
  it("world has at least 40 workers and about half the worker-months have a problem", () => {
    expect(world.workers.length).toBeGreaterThanOrEqual(40);
    const months = world.workers.flatMap((w) => w.months);
    const bad = months.filter((m) => m.caseType !== "paid_correctly").length;
    expect(Math.abs(bad / months.length - 0.5)).toBeLessThan(0.05);
    expect(new Set(months.map((m) => m.caseType)).size).toBe(8);
    for (const m of months) {
      if (m.caseType === "no_payslip") expect(m.payslip).toBeNull();
      if (m.caseType === "cash_payment") expect(m.bank).toBeNull();
    }
  });
  it("demo set exists and Rahim matches the brief", () => {
    for (const k of ["rahim", "correct", "lowconf"] as const)
      for (const f of Object.values(DEMO_SET[k].files)) expect(existsSync(join(OUT_DIR, f)), f).toBe(true);
    const rahim = world.demoWorkers.find((w) => w.demo === "rahim")!;
    const m = rahim.months[0];
    expect(rahim.ipa.basicMonthlySalary).toBe(600);
    expect(m.month).toBe("2026-11");
    expect(m.daysWorked).toBe(26);
    expect(m.totalOvertimeHours).toBe(52);
    expect(m.bank!.creditAmount).toBe(700);
  });
});
