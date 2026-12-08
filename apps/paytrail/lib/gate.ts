// The confidence gate. Server only (reads a file). A field passes when the reader is sure enough.
// Method and threshold come from experiments/paytrail-reading-test/results/gate.json when that file exists.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DOC_FIELDS, type DocType, type FieldValue, type ReadField } from "@mt/schemas";
import { repoRoot } from "./repoRoot";
import { DEFAULT_THRESHOLD, fieldPasses, parseGateJson, type GateMethod } from "./gate-rule";

export type { GateMethod };
export interface GateConfig {
  method: GateMethod;
  threshold: number;
  source: "gate.json" | "default";
}

export const DEFAULT_GATE: GateConfig = { method: "confidence", threshold: DEFAULT_THRESHOLD, source: "default" };

export function loadGate(): GateConfig {
  const file = join(repoRoot(), "experiments", "paytrail-reading-test", "results", "gate.json");
  if (!existsSync(file)) return DEFAULT_GATE;
  try {
    return { ...parseGateJson(JSON.parse(readFileSync(file, "utf8"))), source: "gate.json" };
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

// The rule is in gate-rule.ts (shared with the case desk). Agreement method: two readings of the same photo give
// the same value and the first reading's confidence is above max(threshold, 0.5), so a reader that says
// "I cannot read this" never passes.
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
      out[spec.name] = { ...base, confidence: Math.min(f.confidence, s.confidence), second: s.value, passed: fieldPasses("agreement", gate.threshold, f.value !== null, f.confidence, agree) };
    } else {
      out[spec.name] = { ...base, passed: fieldPasses("confidence", gate.threshold, f.value !== null, f.confidence, null) };
    }
  }
  return out;
}
