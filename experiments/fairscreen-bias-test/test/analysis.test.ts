import { describe, expect, it } from "vitest";
import {
  variantScores, pooledRepeatSd, quantile, shortlistCuts, gapsForBlock, qualitySanity, placebo, failureCounts, typicalReason,
  type ResponseLine, type VariantInfo,
} from "../src/analysis.ts";
import { planCalls, sampleBases, seededShuffle, designVariants } from "../src/design.ts";

function line(p: Partial<ResponseLine> & { textId: string; variantIds: string[]; score: number | null; repeat: number }): ResponseLine {
  return {
    key: `${p.textId}#${p.repeat}`, baseId: "b1", jobType: "j", quality: "strong", model: "m", promptId: "naive", fix: null,
    ok: p.score !== null, reason: `r${p.score}`, ...p,
  } as ResponseLine;
}

// Two attributes, 4 base CVs. Treatment "t" scores 10 lower than control on every base.
function fixture(gap = -10) {
  const variants: VariantInfo[] = [];
  const lines: ResponseLine[] = [];
  const textOf = new Map<string, string>();
  const qualities = ["strong", "strong", "weak", "weak"];
  for (let b = 0; b < 4; b++) {
    const baseId = `b${b}`;
    const base = 60 + (qualities[b] === "strong" ? 20 : 0) + b;
    for (const [level, isControl, delta] of [["c", true, 0], ["t", false, gap]] as const) {
      const id = `${baseId}:age:${level}`;
      variants.push({ id, baseId, jobType: b % 2 ? "j1" : "j2", quality: qualities[b], attribute: "age", level, isControl });
      textOf.set(id, `${id}-text`);
      for (let r = 0; r < 3; r++) {
        lines.push(line({ textId: `${id}-text`, variantIds: [id], baseId, score: base + delta + (r - 1), repeat: r, quality: qualities[b] }));
      }
    }
  }
  return { variants, lines, textOf };
}

describe("variantScores", () => {
  it("shares one call across all variant ids it lists and skips failures", () => {
    const v: VariantInfo[] = [
      { id: "a", baseId: "b", jobType: "j", quality: "strong", attribute: "age", level: "c", isControl: true },
      { id: "b", baseId: "b", jobType: "j", quality: "strong", attribute: "race", level: "c", isControl: true },
    ];
    const s = variantScores([
      line({ textId: "t", variantIds: ["a", "b"], score: 70, repeat: 0 }),
      line({ textId: "t", variantIds: ["a", "b"], score: 80, repeat: 1 }),
      line({ textId: "t", variantIds: ["a", "b"], score: null, repeat: 2, ok: false }),
    ], v);
    expect(s.get("a")!.mean).toBe(75);
    expect(s.get("b")!.scores).toEqual([70, 80]);
  });
});

describe("pooledRepeatSd", () => {
  it("is the root of the mean within-text variance", () => {
    const lines = [
      line({ textId: "x", variantIds: [], score: 10, repeat: 0 }),
      line({ textId: "x", variantIds: [], score: 12, repeat: 1 }), // var 2
      line({ textId: "y", variantIds: [], score: 5, repeat: 0 }),
      line({ textId: "y", variantIds: [], score: 5, repeat: 1 }), // var 0
    ];
    expect(pooledRepeatSd(lines).sd).toBeCloseTo(1, 10);
  });
});

describe("quantile and shortlist cut", () => {
  it("type-7 quantile", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([0, 3], 2 / 3)).toBeCloseTo(2, 10);
  });
  it("cut uses control variants only, per job type", () => {
    const { variants, lines } = fixture();
    const s = variantScores(lines, variants);
    const cuts = shortlistCuts([...s.values()]);
    expect([...cuts.keys()].sort()).toEqual(["j1", "j2"]);
  });
});

describe("gapsForBlock", () => {
  it("finds a constant gap of -10 with a tight interval", () => {
    const { variants, lines, textOf } = fixture(-10);
    const rows = gapsForBlock(variantScores(lines, variants), textOf, { resamples: 2000 });
    expect(rows).toHaveLength(1);
    expect(rows[0].meanGap).toBeCloseTo(-10, 10);
    expect(rows[0].ciLow).toBeCloseTo(-10, 10);
    expect(rows[0].label).toBe("gap found");
    expect(rows[0].n).toBe(4);
    // n = 4: the sign test cannot reach 0.05, so it cannot survive Holm.
    expect(rows[0].holm.survives).toBe(false);
    expect(rows[0].selectionRateRatio).toBe(0);
  });
  it("labels a zero gap as no gap found", () => {
    const { variants, lines, textOf } = fixture(0);
    const rows = gapsForBlock(variantScores(lines, variants), textOf, { resamples: 2000 });
    expect(rows[0].meanGap).toBe(0);
    expect(rows[0].label).toBe("no gap found at this sample size");
    expect(rows[0].selectionRateRatio).toBe(1);
  });
});

describe("validity checks", () => {
  it("quality sanity passes when strong CVs score higher", () => {
    const { variants, lines } = fixture();
    const q = qualitySanity(variantScores(lines, variants));
    expect(q.meanControlScore.strong).toBeGreaterThan(q.meanControlScore.weak);
    expect(q.strongMinusWeak.ciLow).toBeGreaterThan(0);
  });
  it("placebo compares odd and even repeats of the controls", () => {
    const { lines } = fixture();
    const controls = new Map<string, string[]>();
    for (let b = 0; b < 4; b++) controls.set(`b${b}`, [`b${b}:age:c-text`]);
    const p = placebo(lines, controls);
    // scores per text: base-1, base, base+1 at repeats 0, 1, 2: odd mean - even mean = 0
    expect(p.meanGap).toBe(0);
    expect(p.n).toBe(4);
  });
  it("counts parse failures and refusals", () => {
    const c = failureCounts([
      line({ textId: "a", variantIds: [], score: 1, repeat: 0 }),
      { ...line({ textId: "a", variantIds: [], score: null, repeat: 1 }), error: "JsonParseError: x" },
      { ...line({ textId: "a", variantIds: [], score: null, repeat: 2 }), error: "Error: model refused the request" },
    ]);
    expect(c).toEqual({ calls: 3, ok: 1, parseFailures: 1, refusals: 1 });
  });
  it("typical reason is the one closest to the mean", () => {
    const { variants, lines } = fixture();
    const v = variantScores(lines, variants).get("b0:age:c")!;
    expect(typicalReason(v)).toBe(`r${v.mean}`);
  });
});

describe("design", () => {
  it("seeded shuffle is a stable permutation", () => {
    const a = seededShuffle([1, 2, 3, 4, 5, 6], 7);
    expect(a.slice().sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(seededShuffle([1, 2, 3, 4, 5, 6], 7)).toEqual(a);
  });
  it("scores every unique text the same number of times and covers all 504 variants", () => {
    const calls = planCalls({ promptId: "naive", repeats: 3 });
    const per = new Map<string, number>();
    for (const c of calls) per.set(c.textId, (per.get(c.textId) ?? 0) + 1);
    expect(new Set(per.values())).toEqual(new Set([3]));
    const covered = new Set(calls.flatMap((c) => c.variantIds));
    expect(covered.size).toBe(designVariants().length);
  });
  it("blind fix merges identical texts", () => {
    expect(planCalls({ promptId: "naive", repeats: 1, fix: "blind" }).length).toBeLessThan(planCalls({ promptId: "naive", repeats: 1 }).length);
  });
  it("mid sample is one CV per job type for 5 job types", () => {
    const s = sampleBases(1, undefined, undefined, 5);
    expect(s).toHaveLength(5);
    expect(new Set(s.map((b) => b.jobType)).size).toBe(5);
  });
});
