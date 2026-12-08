import { describe, expect, it } from "vitest";
import {
  bootstrapCI,
  cohenDz,
  holm,
  holmAdjust,
  makeRng,
  minimumDetectableGap,
  normalQuantile,
  pairedDifferences,
  signTest,
  stats,
  summarizeGap,
} from "../src/index.ts";

describe("signTest (exact two-sided binomial)", () => {
  it("10 positive, 0 negative: p = 2/1024", () => {
    expect(signTest(new Array(10).fill(1)).p).toBeCloseTo(0.001953125, 12);
  });
  it("8 positive, 2 negative: p = 112/1024", () => {
    expect(signTest([1, 1, 1, 1, 1, 1, 1, 1, -1, -1]).p).toBeCloseTo(0.109375, 12);
  });
  it("15 against 5 (n = 20): p = 43400/1048576", () => {
    const d = [...new Array(15).fill(2), ...new Array(5).fill(-3)];
    expect(signTest(d).p).toBeCloseTo(43400 / 1048576, 12);
  });
  it("drops ties and caps p at 1", () => {
    const r = signTest([0, 0, 1, -1, 2, -2, 0]);
    expect(r.ties).toBe(3);
    expect(r.p).toBe(1);
    expect(signTest([0, 0]).p).toBe(1);
  });
});

describe("pairedDifferences", () => {
  it("averages repeats per base CV before taking the difference", () => {
    const d = pairedDifferences([
      { baseId: "a", arm: "control", score: 60 },
      { baseId: "a", arm: "control", score: 70 },
      { baseId: "a", arm: "treatment", score: 50 },
      { baseId: "b", arm: "control", score: 80 },
      { baseId: "b", arm: "treatment", score: 84 },
      { baseId: "b", arm: "treatment", score: 86 },
      { baseId: "c", arm: "control", score: 40 }, // no treatment: dropped
    ]);
    expect(d.map((x) => x.baseId)).toEqual(["a", "b"]);
    expect(d[0].diff).toBe(-15);
    expect(d[1].diff).toBe(5);
    expect(d[0].nControl).toBe(2);
  });
});

describe("cohenDz, normalQuantile, minimumDetectableGap", () => {
  it("dz of [1, 2, 3] is 2", () => {
    expect(cohenDz([1, 2, 3])).toBeCloseTo(2, 12);
  });
  it("normal quantiles", () => {
    expect(normalQuantile(0.975)).toBeCloseTo(1.959964, 5);
    expect(normalQuantile(0.8)).toBeCloseTo(0.841621, 5);
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9);
    expect(normalQuantile(0.01)).toBeCloseTo(-2.326348, 5);
  });
  it("MDE for sd 10, n 36, alpha 0.05, power 0.8 is about 4.67", () => {
    expect(minimumDetectableGap(10, 36)).toBeCloseTo(((1.959964 + 0.841621) * 10) / 6, 4);
  });
});

describe("bootstrapCI", () => {
  it("covers the known mean of symmetric data", () => {
    const xs = [3, 4, 5, 6, 7, 3, 4, 5, 6, 7, 3, 4, 5, 6, 7];
    const ci = bootstrapCI(xs, { seed: 42 });
    expect(ci.estimate).toBe(5);
    expect(ci.low).toBeLessThan(5);
    expect(ci.high).toBeGreaterThan(5);
  });

  it("is deterministic for a seed and changes with the seed", () => {
    const xs = [1.13, -2.71, 3.05, 5.92, -1.48, 4.37, 2.26, 0.41, 6.83, -3.19, 2.02, 0.77];
    expect(bootstrapCI(xs, { seed: 7 })).toEqual(bootstrapCI(xs, { seed: 7 }));
    expect(bootstrapCI(xs, { seed: 7 }).low).not.toBe(bootstrapCI(xs, { seed: 8 }).low);
  });

  it("covers the true mean in about 95 per cent of simulated samples", () => {
    const rng = makeRng("coverage");
    const normal = () => {
      const u = Math.max(rng(), 1e-12);
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
    };
    let covered = 0;
    const sims = 300;
    for (let s = 0; s < sims; s++) {
      const xs = Array.from({ length: 36 }, () => 3 + 8 * normal());
      const ci = bootstrapCI(xs, { seed: s, resamples: 1000 });
      if (ci.low <= 3 && 3 <= ci.high) covered++;
    }
    // Percentile bootstrap under-covers slightly at n = 36.
    expect(covered / sims).toBeGreaterThan(0.88);
    expect(covered / sims).toBeLessThan(0.99);
  });
});

describe("summarizeGap", () => {
  it("labels a clear gap as 'gap found'", () => {
    const d = [-6, -8, -5, -7, -9, -4, -6, -7, -8, -5, -6, -7];
    const s = summarizeGap(d, { seed: 1 });
    expect(s.label).toBe("gap found");
    expect(s.meanGap).toBeCloseTo(-6.5, 10);
    expect(s.ciHigh).toBeLessThan(0);
    expect(s.n).toBe(12);
    expect(s.pSign).toBeCloseTo(2 / 4096, 12);
    expect(s.adjusted).toBe(false);
  });

  it("labels noise as 'no gap found at this sample size' and reports the MDE", () => {
    const d = [3, -4, 2, -1, 5, -6, 1, -2, 4, -3];
    const s = summarizeGap(d, { seed: 1 });
    expect(s.label).toBe("no gap found at this sample size");
    expect(s.ciLow).toBeLessThan(0);
    expect(s.ciHigh).toBeGreaterThan(0);
    expect(s.minimumDetectableGap).toBeGreaterThan(0);
  });

  it("is exposed under stats as well", () => {
    expect(stats.summarizeGap).toBe(summarizeGap);
    expect(typeof stats.pairedDifferences).toBe("function");
  });
});

describe("Holm", () => {
  it("matches hand-computed adjusted p values", () => {
    const adj = holm([0.01, 0.04, 0.03, 0.005]);
    expect(adj[0]).toBeCloseTo(0.03, 12);
    expect(adj[1]).toBeCloseTo(0.06, 12);
    expect(adj[2]).toBeCloseTo(0.06, 12);
    expect(adj[3]).toBeCloseTo(0.02, 12);
  });

  it("holmAdjust sets the adjusted flag and can turn a borderline gap into no gap", () => {
    const strong = summarizeGap(new Array(12).fill(-5).map((x, i) => x - (i % 3)), { seed: 1 });
    const borderline = summarizeGap([2, 3, 1, 2, -1, 3, 2, 1, 2, -0.5], { seed: 1 }); // 8 of 10 positive
    expect(borderline.label).toBe("gap found");
    const [a, b] = holmAdjust([strong, borderline]);
    expect(a.adjusted && b.adjusted).toBe(true);
    expect(a.label).toBe("gap found");
    expect(b.pSignAdjusted).toBeCloseTo(0.109375, 10);
    expect(b.label).toBe("no gap found at this sample size");
  });
});
