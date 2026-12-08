// Server only: reads the gate chosen by the reading test, if that file exists.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_GATE, type Gate } from "./gate-logic.ts";
import { repoRoot } from "./paths.ts";

export * from "./gate-logic.ts";

export function loadGate(): Gate {
  const file = join(repoRoot(), "experiments", "paytrail-reading-test", "results", "gate.json");
  if (!existsSync(file)) return DEFAULT_GATE;
  try {
    const g = JSON.parse(readFileSync(file, "utf8")) as { method?: string; threshold?: number };
    const method = g.method === "agreement" ? "agreement" : "confidence";
    const threshold = typeof g.threshold === "number" && g.threshold > 0 && g.threshold <= 1 ? g.threshold : DEFAULT_GATE.threshold;
    return { method, threshold, source: "gate.json" };
  } catch {
    return DEFAULT_GATE;
  }
}
