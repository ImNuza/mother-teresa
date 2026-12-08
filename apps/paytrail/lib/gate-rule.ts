// The one gate rule for the worker app and the case desk. Pure: no file access, runs in the browser too.
// Both apps read the same file: experiments/paytrail-reading-test/results/gate.json.

export type GateMethod = "confidence" | "agreement";

// A value that the reader itself calls unclear never passes, whatever gate.json says.
export const CONFIDENCE_FLOOR = 0.5;
export const DEFAULT_THRESHOLD = 0.9;

/** Reads the raw content of gate.json. A threshold from 0 to 1 is kept (0 is valid: the floor still applies). */
export function parseGateJson(raw: unknown): { method: GateMethod; threshold: number } {
  const g = (raw ?? {}) as { method?: unknown; threshold?: unknown };
  const method: GateMethod = g.method === "agreement" ? "agreement" : "confidence";
  const threshold = typeof g.threshold === "number" && g.threshold >= 0 && g.threshold <= 1 ? g.threshold : DEFAULT_THRESHOLD;
  return { method, threshold };
}

/**
 * Agreement: both readings agree AND the confidence is above max(threshold, 0.5).
 * Confidence (or agreement with no second reading): confidence at or above the threshold AND above 0.5.
 */
export function fieldPasses(method: GateMethod, threshold: number, hasValue: boolean, confidence: number, agree: boolean | null): boolean {
  if (!hasValue) return false;
  if (method === "agreement" && agree !== null) return agree && confidence > Math.max(threshold, CONFIDENCE_FLOOR);
  return confidence >= threshold && confidence > CONFIDENCE_FLOOR;
}
