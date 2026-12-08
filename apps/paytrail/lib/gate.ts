// The confidence gate. Server only (reads a file). A field passes when the reader is sure enough.
// Method and threshold come from experiments/paytrail-reading-test/results/gate.json when that file exists.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DOC_FIELDS, type DocType, type FieldValue, type ReadField } from "@mt/schemas";
import { repoRoot } from "./repoRoot";

export type GateMethod = "confidence" | "agreement";
export interface GateConfig {
  method: GateMethod;
  threshold: number;
  source: "gate.json" | "default";
}

export const DEFAULT_GATE: GateConfig = { method: "confidence", threshold: 0.9, source: "default" };

export function loadGate(): GateConfig {
  const file = join(repoRoot(), "experiments", "paytrail-reading-test", "results", "gate.json");
  if (!existsSync(file)) return DEFAULT_GATE;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as { method?: unknown; threshold?: unknown };
    const method: GateMethod = raw.method === "agreement" ? "agreement" : "confidence";
    const threshold = typeof raw.threshold === "number" && raw.threshold >= 0 && raw.threshold <= 1 ? raw.threshold : DEFAULT_GATE.threshold;
    return { method, threshold, source: "gate.json" };
  } catch {
    return DEFAULT_GATE;
  }
}

export interface GatedField extends ReadField {
  passed: boolean;
  label: string;
  kind: string;
  critical: boolean;
  // Agreement method only: the value of the second reading.
  second?: FieldValue;
}

const same = (a: FieldValue, b: FieldValue): boolean => {
  if (a === null || b === null) return false;
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) < 0.005;
  return String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
};

// Confidence method: confidence >= threshold. Agreement method: two independent readings give the same value
// (and the first reading still meets the threshold, so a reader that says "I cannot read this" never passes).
export function applyGate(
  docType: DocType,
  first: Record<string, ReadField>,
  gate: GateConfig,
  second?: Record<string, ReadField>,
): Record<string, GatedField> {
  const out: Record<string, GatedField> = {};
  for (const spec of DOC_FIELDS[docType]) {
    const f = first[spec.name] ?? { value: null, confidence: 0 };
    const base = { ...f, label: spec.label, kind: spec.kind, critical: spec.critical };
    if (gate.method === "agreement" && second) {
      const s = second[spec.name] ?? { value: null, confidence: 0 };
      const agree = same(f.value, s.value);
      out[spec.name] = { ...base, confidence: Math.min(f.confidence, s.confidence), second: s.value, passed: agree && f.value !== null && f.confidence >= gate.threshold };
    } else {
      out[spec.name] = { ...base, passed: f.value !== null && f.confidence >= gate.threshold };
    }
  }
  return out;
}
