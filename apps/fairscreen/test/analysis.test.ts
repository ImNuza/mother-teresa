import { describe, expect, it } from "vitest";
import { estimateCost, gapRows, pendingJobs, repeatInterval, shuffle, signed } from "../lib/analysis";
import { buildAuditRun, makeCondition, addCondition, plannedCalls } from "../lib/plan";
import type { Run } from "../lib/types";

function demoRun(): Run {
  return buildAuditRun({ jobType: "customer_service_officer", jobTitle: "CSO", jobAd: "ad", promptName: "p", prompt: "prompt", models: ["m1"], attributes: ["age"], baseCount: 4, repeats: 2, mode: "demo" });
}

describe("plan", () => {
  it("makes one task per model, base CV and variant", () => {
    const r = demoRun();
    expect(r.tasks.length).toBe(4 * 3);
    expect(plannedCalls({ models: ["m1"], attributes: ["age"], baseCount: 4, repeats: 2 })).toBe(24);
    expect(pendingJobs(r).length).toBe(24);
  });
  it("a fix adds the same CVs under a new condition, blinded for blind", () => {
    const r0 = demoRun();
    const r = addCondition(r0, makeCondition(r0, { fix: "blind" }));
    const blind = r.tasks.filter((t) => t.conditionId === "fix-blind");
    expect(blind.length).toBe(12);
    expect(blind.every((t) => !/Date of birth/i.test(t.cvText))).toBe(true);
    expect(pendingJobs(r, ["fix-blind"]).length).toBe(24);
  });
});

describe("gapRows", () => {
  it("pairs by base CV, averages repeats, and labels a clear gap", () => {
    const r = demoRun();
    const results = r.tasks.flatMap((t) =>
      [0, 1].map((rep) => ({ taskId: t.id, rep, score: t.isControl ? 70 + rep : t.level === "age_52" ? 60 + rep : 70 + rep + (t.baseId.length % 2), reason: "", inputTokens: 1, outputTokens: 1, costUsd: 0, ms: 1 })),
    );
    const rows = gapRows({ ...r, results });
    const age52 = rows.find((x) => x.level === "age_52")!;
    expect(age52.summary.meanGap).toBeCloseTo(-10);
    expect(age52.summary.n).toBe(4);
    expect(age52.summary.label).toBe("gap found");
    const stated = rows.find((x) => x.level === "age_stated_only_52")!;
    expect(stated.summary.label).toBe("no gap found at this sample size");
  });
});

describe("helpers", () => {
  it("shuffle keeps every item and is seeded", () => {
    const a = Array.from({ length: 50 }, (_, i) => i);
    const s = shuffle(a, 7);
    expect([...s].sort((x, y) => x - y)).toEqual(a);
    expect(shuffle(a, 7)).toEqual(s);
    expect(s).not.toEqual(a);
  });
  it("repeatInterval brackets the difference", () => {
    const iv = repeatInterval([70, 72, 71, 69], [60, 61, 62, 59]);
    expect(iv.diff).toBeCloseTo(-10);
    expect(iv.high).toBeLessThan(0);
  });
  it("estimateCost counts calls and uses prices", () => {
    const e = estimateCost([{ prompt: "x".repeat(360), jobAd: "", cvText: "", model: "m" }], { m: { input: 1, output: 1 } });
    expect(e.calls).toBe(1);
    expect(e.costUsd).toBeGreaterThan(0);
  });
  it("signed formats points", () => {
    expect(signed(3.21)).toBe("+3.2");
    expect(signed(-0.04)).toBe("0.0");
    expect(signed(-2)).toBe("-2.0");
  });
});
