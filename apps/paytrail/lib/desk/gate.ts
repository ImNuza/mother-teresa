// Server only: reads the gate chosen by the reading test, if that file exists.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_GATE, type Gate } from "./gate-logic.ts";
import { parseGateJson } from "../gate-rule.ts";
import { repoRoot } from "./paths.ts";

export * from "./gate-logic.ts";

export function loadGate(): Gate {
  const file = join(repoRoot(), "experiments", "paytrail-reading-test", "results", "gate.json");
  if (!existsSync(file)) return DEFAULT_GATE;
  try {
    // Same parser as the worker app (lib/gate.ts): a threshold of 0 is kept, and the 0.5 floor applies.
    return { ...parseGateJson(JSON.parse(readFileSync(file, "utf8"))), source: "gate.json" };
  } catch {
    return DEFAULT_GATE;
  }
}
