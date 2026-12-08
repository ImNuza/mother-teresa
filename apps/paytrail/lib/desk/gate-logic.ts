import type { FieldKind, FieldValue, ReadField } from "@mt/schemas";
import { CONFIDENCE_FLOOR, DEFAULT_THRESHOLD, fieldPasses } from "../gate-rule.ts";

export interface Gate {
  method: "confidence" | "agreement";
  threshold: number;
  // Where the gate came from: the reading test result file, or the default.
  source: "gate.json" | "default";
}

export const DEFAULT_GATE: Gate = { method: "confidence", threshold: DEFAULT_THRESHOLD, source: "default" };

export function gateText(g: Gate): string {
  const pct = `${Math.round(Math.max(g.threshold, CONFIDENCE_FLOOR) * 100)}%`;
  const from = g.source === "gate.json" ? "set by the reading test" : "default, the reading test has not set it yet";
  return g.method === "confidence"
    ? `A field is accepted when the reader's confidence is ${pct} or more (${from}).`
    : `A field is accepted when two readings of the same photo agree and the confidence is above ${pct}; without a second reading, when confidence is above ${pct} (${from}).`;
}

export function sameValue(a: FieldValue | undefined, b: FieldValue | undefined, kind: FieldKind): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return a === b;
  if (kind === "money" || kind === "number") return Math.abs(Number(a) - Number(b)) < 0.005;
  return String(a).trim().toLowerCase().replace(/\s+/g, " ") === String(b).trim().toLowerCase().replace(/\s+/g, " ");
}

export interface FieldJudgement {
  accepted: boolean;
  agree: boolean | null; // null = no second reading
  reason: string | null; // why it waits for a check, in plain words
}

export function judgeField(gate: Gate, primary: ReadField | undefined, second: ReadField | undefined, kind: FieldKind): FieldJudgement {
  if (!primary || primary.value === null) return { accepted: false, agree: null, reason: "not found on the document" };
  const agree = second ? sameValue(primary.value, second.value, kind) : null;
  const pct = `${Math.round(primary.confidence * 100)}%`;
  if (gate.method === "agreement" && agree !== null) {
    if (!agree) return { accepted: false, agree, reason: `2 readings disagree (${fmt(primary.value)} and ${fmt(second?.value ?? null)})` };
    return fieldPasses("agreement", gate.threshold, true, primary.confidence, agree)
      ? { accepted: true, agree, reason: null }
      : { accepted: false, agree, reason: `readings agree, but reader confidence is only ${pct}` };
  }
  return fieldPasses("confidence", gate.threshold, true, primary.confidence, null)
    ? { accepted: true, agree, reason: null }
    : { accepted: false, agree, reason: `reader confidence ${pct}` };
}

function fmt(v: FieldValue): string {
  return v === null ? "blank" : String(v);
}
