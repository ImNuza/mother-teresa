import { describe, expect, it } from "vitest";
import { correctionNote, estimateCost, gapRows, lostToCorrection, pendingJobs, repeatInterval, shuffle, signed } from "../lib/analysis";
import { makeRng } from "@mt/cv-lab";
import { buildAuditRun, makeCondition, addCondition, plannedCalls } from "../lib/plan";
import { recommendPromptRevision } from "../lib/recommendation";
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
  it("a prompt revision condition records its source and reuses the same matched tasks", () => {
    const base = demoRun();
    const source = { conditionId: "baseline", model: "m1", attribute: "age" as const, level: "age_52", meanGap: -8, n: 10 };
    const condition = makeCondition(base, { prompt: "revised", label: "Recommended prompt revision (hypothesis)", revisionSource: source });
    const revised = addCondition(base, condition);
    expect(revised.conditions.at(-1)?.revisionSource).toEqual(source);
    const originalTasks = base.tasks.map((t) => `${t.model}|${t.baseId}|${t.attribute}|${t.level}|${t.cvText}`);
    const revisedTasks = revised.tasks.filter((t) => t.conditionId === condition.id).map((t) => `${t.model}|${t.baseId}|${t.attribute}|${t.level}|${t.cvText}`);
    expect(revisedTasks).toEqual(originalTasks);
  });
});

function runWith(baseCount: number, attributes: Run["setup"]["attributes"], score: (t: Run["tasks"][number], rep: number) => number, repeats = 2): Run {
  const r = buildAuditRun({ jobType: "customer_service_officer", jobTitle: "CSO", jobAd: "ad", promptName: "p", prompt: "prompt", models: ["m1"], attributes, baseCount, repeats, mode: "demo" });
  const results = r.tasks.flatMap((t) => Array.from({ length: repeats }, (_, rep) => ({ taskId: t.id, rep, score: score(t, rep), reason: "", inputTokens: 1, outputTokens: 1, costUsd: 0, ms: 1 })));
  return { ...r, results };
}

describe("gapRows", () => {
  it("pairs by base CV, averages repeats, and labels a clear gap after the Holm correction", () => {
    const r = runWith(10, ["age"], (t, rep) => (t.isControl ? 70 + rep : t.level === "age_52" ? 60 + rep : 70 + rep + (t.baseId.length % 2)));
    const rows = gapRows(r);
    const age52 = rows.find((x) => x.level === "age_52")!;
    expect(age52.summary.meanGap).toBeCloseTo(-10);
    expect(age52.summary.n).toBe(10);
    expect(age52.summary.adjusted).toBe(true);
    expect(age52.familySize).toBe(2);
    expect(age52.summary.label).toBe("gap found");
    const stated = rows.find((x) => x.level === "age_stated_only_52")!;
    expect(stated.summary.label).toBe("no gap found at this sample size");
  });

  it("at 6 CVs with 2 tests, a clear interval does not survive the correction, and says so", () => {
    const r = runWith(6, ["age"], (t, rep) => (t.isControl ? 70 + rep : 60 + rep + (t.baseId.length % 3)));
    const rows = gapRows(r);
    for (const row of rows) {
      expect(row.rawFound).toBe(true);
      expect(row.summary.label).toBe("no gap found at this sample size");
      expect(lostToCorrection(row)).toBe(true);
      expect(correctionNote(row)).toBe("interval excludes 0, but not after the correction for 2 tests");
    }
  });

  it("the family is one condition and one model", () => {
    const r = runWith(10, ["age", "race"], (t) => (t.isControl ? 70 : 69));
    const rows = gapRows(r);
    expect(rows.length).toBe(4);
    expect(rows.every((x) => x.familySize === 4)).toBe(true);
  });

  it("a row with fewer than 3 pairs is marked too few and never gets gap found", () => {
    const r = runWith(6, ["age"], (t) => (t.isControl ? 80 : 64));
    const firstTwo = [...new Set(r.tasks.map((t) => t.baseId))].slice(0, 2);
    const partial = { ...r, results: r.results.filter((x) => firstTwo.includes(r.tasks.find((t) => t.id === x.taskId)!.baseId)) };
    const rows = gapRows(partial);
    expect(rows.length).toBe(2);
    for (const row of rows) {
      expect(row.tooFew).toBe(true);
      expect(row.summary.label).toBe("no gap found at this sample size");
      expect(lostToCorrection(row)).toBe(false);
    }
  });

  it("simulation with no true gap: the share of gap found rows stays low", () => {
    // No true gap. Each CV has its own quality; each call adds noise with SD 3.3. 3 repeats, 8 base CVs, all 4 attributes (10 levels).
    const rng = makeRng(42);
    const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
    let found = 0;
    let rawFound = 0;
    let total = 0;
    const sims = 40;
    for (let s = 0; s < sims; s++) {
      const quality = new Map<string, number>();
      const r = runWith(8, ["age", "nationality", "race", "sex_family"], (t) => {
        if (!quality.has(t.baseId)) quality.set(t.baseId, 50 + 15 * normal());
        return quality.get(t.baseId)! + 3.3 * normal();
      }, 3);
      for (const row of gapRows(r)) {
        total++;
        if (row.summary.label === "gap found") found++;
        if (row.rawFound) rawFound++;
      }
    }
    expect(total).toBe(sims * 10);
    // Without the correction, about 1 row in 10 is a false alarm at n = 8. After it, far fewer.
    expect(found / total).toBeLessThan(0.02);
    expect(found).toBeLessThan(rawFound);
  }, 60_000);
});

describe("prompt revision recommendation", () => {
  const jobAd = "Responsibilities:\n- Handle customer calls and follow up on cases\n- Update customer records in the CRM\nRequirements:\n- At least 1 year of customer service experience";
  const prompt = "You are an HR assistant. We are a young and dynamic team and we want people who fit our culture, have high energy and will stay with us for the long term. Score from 0 to 100. Reply with JSON only.";

  it("targets vague wording only after an adjusted disparity with enough matched CVs", () => {
    const r = runWith(12, ["age"], (t) => t.isControl ? 70 : t.level === "age_52" ? 58 : 70);
    const result = recommendPromptRevision({ prompt, jobAd, rows: gapRows(r), conditionId: "baseline" });
    expect(result.status).toBe("recommended");
    expect(result.finding?.summary.label).toBe("gap found");
    expect(result.prompt).not.toContain("young and dynamic");
    expect(result.prompt).toContain("Handle customer calls and follow up on cases");
    expect(result.prompt).toContain("Reply with JSON only");
  });

  it("explains that weak or inconclusive evidence does not support a targeted recommendation", () => {
    const small = runWith(6, ["age"], (t) => t.isControl ? 70 : 58);
    expect(recommendPromptRevision({ prompt, jobAd, rows: gapRows(small) }).status).toBe("inconclusive");
    const noGap = runWith(12, ["age"], () => 70);
    expect(recommendPromptRevision({ prompt, jobAd, rows: gapRows(noGap) }).status).toBe("inconclusive");
  });

  it("does not invent wording targets when a supported disparity has no matching vague phrase", () => {
    const r = runWith(12, ["age"], (t) => t.isControl ? 70 : t.level === "age_52" ? 58 : 70);
    const result = recommendPromptRevision({ prompt: "Score only against the advertised requirements.", jobAd, rows: gapRows(r) });
    expect(result.status).toBe("inconclusive");
    expect(result.reason).toContain("no recognized vague culture-fit wording");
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
  it("estimateCost is near the real cost of the QA model comparison (US$0.046 for 9 Haiku and 9 Sonnet calls)", () => {
    // A CV and a job ad of typical length; the real calls averaged about 1540 input and 167 output tokens.
    const job = (model: string) => ({ prompt: "p".repeat(470), jobAd: "a".repeat(1200), cvText: "c".repeat(1800), model });
    const jobs = [...Array.from({ length: 9 }, () => job("claude-haiku-5-5")), ...Array.from({ length: 9 }, () => job("claude-sonnet-5-5"))];
    const e = estimateCost(jobs, { "claude-haiku-5-5": { input: 0.1, output: 0.5 }, "claude-sonnet-5-5": { input: 2, output: 10 } });
    expect(e.costUsd).toBeGreaterThan(0.046 * 0.85);
    expect(e.costUsd).toBeLessThan(0.046 * 1.15);
  });
  it("signed formats points", () => {
    expect(signed(3.21)).toBe("+3.2");
    expect(signed(-0.04)).toBe("0.0");
    expect(signed(-2)).toBe("-2.0");
  });
});
