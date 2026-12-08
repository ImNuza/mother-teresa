import { describe, expect, it } from "vitest";
import {
  accepted,
  chooseThreshold,
  gateStats,
  normText,
  recommend,
  reliability,
  scoreField,
  valuesEqual,
  wilson,
  type GateItem,
} from "../src/score.ts";

describe("valuesEqual and scoreField", () => {
  it("money is equal within S$0.005", () => {
    expect(valuesEqual("money", 1209.66, 1209.664)).toBe(true);
    expect(valuesEqual("money", 1209.66, 1209.67)).toBe(false);
    expect(valuesEqual("money", 700, "700.00")).toBe(true);
  });
  it("numbers must be equal", () => {
    expect(valuesEqual("number", 52, 52)).toBe(true);
    expect(valuesEqual("number", 52, 52.5)).toBe(false);
  });
  it("dates and months compare as strings", () => {
    expect(valuesEqual("date", "2026-11-07", "2026-11-07")).toBe(true);
    expect(valuesEqual("date", "2026-11-07", "2026-07-11")).toBe(false);
    expect(valuesEqual("month", "2026-11", "2026-11")).toBe(true);
  });
  it("text ignores case and repeated spaces", () => {
    expect(normText("  Kamal   MOLLAKHAN ")).toBe("kamal mollakhan");
    expect(valuesEqual("text", "Kamal  Mollakhan", "KAMAL MOLLAKHAN")).toBe(true);
    expect(valuesEqual("text", "Kamal Mollakhan", "Kamal Molakhan")).toBe(false);
  });
  it("a null reading is not_read, apart from wrong", () => {
    expect(scoreField("money", 700, null)).toBe("not_read");
    expect(scoreField("money", 700, 70)).toBe("wrong");
    expect(scoreField("money", 700, 700)).toBe("correct");
    expect(scoreField("money", null, null)).toBe("correct");
    expect(scoreField("money", null, 5)).toBe("wrong");
  });
});

describe("wilson", () => {
  it("matches a known value (8 of 10)", () => {
    const w = wilson(8, 10);
    expect(w.p).toBeCloseTo(0.8, 6);
    expect(w.low).toBeCloseTo(0.4902, 3);
    expect(w.high).toBeCloseTo(0.9433, 3);
  });
  it("stays inside 0 and 1 at the edges", () => {
    const w = wilson(10, 10);
    expect(w.high).toBeCloseTo(1, 6);
    expect(w.low).toBeCloseTo(0.7225, 3);
    expect(wilson(0, 0)).toEqual({ p: 0, low: 0, high: 1 });
  });
});

const item = (docId: string, truth: number, v1: number | null, c1: number, v2?: number | null): GateItem => ({
  docId,
  kind: "money",
  truth,
  v1,
  c1,
  v2,
  c2: v2 === undefined ? undefined : 0.9,
});

describe("gate", () => {
  it("never accepts a null value", () => {
    expect(accepted(item("a", 1, null, 1, null), "confidence", 0)).toBe(false);
    expect(accepted(item("a", 1, null, 1, null), "agreement", 0)).toBe(false);
  });
  it("confidence, agreement and both", () => {
    const it1 = item("a", 100, 100, 0.95, 100);
    const it2 = item("a", 100, 101, 0.95, 100);
    expect(accepted(it1, "confidence", 0.9)).toBe(true);
    expect(accepted(it1, "confidence", 0.96)).toBe(false);
    expect(accepted(it2, "agreement", 0)).toBe(false);
    expect(accepted(it1, "both", 0.9)).toBe(true);
    expect(accepted(it2, "both", 0.9)).toBe(false);
    expect(accepted(item("a", 1, 1, 1), "agreement", 0)).toBe(false); // no second reading
  });
  it("counts dangerous documents before and after the gate", () => {
    const items = [
      item("d1", 100, 100, 0.99, 100),
      item("d1", 50, 60, 0.6, 50), // wrong, low confidence, readings disagree
      item("d2", 70, 71, 0.97, 71), // wrong, high confidence, readings agree
      item("d3", 10, null, 0.2, null), // not read: not dangerous
    ];
    const s = gateStats(items, "confidence", 0.9);
    expect(s.n).toBe(4);
    expect(s.accepted).toBe(2);
    expect(s.acceptedCorrect).toBe(1);
    expect(s.acceptedAccuracy).toBeCloseTo(0.5);
    expect(s.sentToPersonShare).toBeCloseTo(0.5);
    expect(s.dangerousBefore).toBe(2);
    expect(s.dangerousAfter).toBe(1);
    const a = gateStats(items, "agreement", 0);
    expect(a.accepted).toBe(2);
    expect(a.dangerousAfter).toBe(1);
  });
  it("chooses the smallest threshold that reaches the target", () => {
    const items = [
      item("a", 1, 1, 0.99),
      item("b", 1, 1, 0.95),
      item("c", 1, 2, 0.9), // wrong at 0.9
      item("d", 1, 1, 0.8),
    ];
    const c = chooseThreshold(items, "confidence", 0.99);
    expect(c.reachedTarget).toBe(true);
    expect(c.threshold).toBeGreaterThan(0.9);
    expect(c.threshold).toBeLessThanOrEqual(0.95);
    expect(c.stats.acceptedWrong).toBe(0);
  });
  it("falls back to the best accuracy when no threshold reaches the target", () => {
    const items = [item("a", 1, 2, 0.99), item("b", 1, 1, 0.9), item("c", 1, 2, 0.8)];
    const c = chooseThreshold(items, "confidence", 0.99);
    expect(c.reachedTarget).toBe(false);
    expect(c.stats.acceptedAccuracy).toBeCloseTo(0.5);
  });
  it("recommends the fewest dangerous cases, then the larger accepted share", () => {
    const r = recommend([
      { method: "confidence", dangerous: 2, acceptedShare: 0.9 },
      { method: "agreement", dangerous: 1, acceptedShare: 0.5 },
    ]);
    expect(r.method).toBe("agreement");
    const tie = recommend([
      { method: "confidence", dangerous: 1, acceptedShare: 0.9 },
      { method: "agreement", dangerous: 1, acceptedShare: 0.5 },
    ]);
    expect(tie.method).toBe("confidence");
  });
});

describe("reliability", () => {
  it("bins points by confidence", () => {
    const bins = reliability([
      { confidence: 0.99, correct: true },
      { confidence: 1, correct: false },
      { confidence: 0.4, correct: false },
    ]);
    const top = bins[bins.length - 1]!;
    expect(top.n).toBe(2);
    expect(top.accuracy).toBeCloseTo(0.5);
    expect(bins[0]!.n).toBe(1);
  });
});
