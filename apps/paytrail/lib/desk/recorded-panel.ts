// Server only: the desk's honest panel on the recorded run (40 sample worker-months), with the same functions
// and the same gate that the desk screen uses. No model calls.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { buildRows, honestPanel, type Honest } from "./compute.ts";
import { loadGate } from "./gate.ts";
import { deskDataDir } from "./paths.ts";
import type { RunData } from "./types.ts";

export function recordedHonest(today = new Date().toISOString().slice(0, 10)): (Honest & { models: RunData["models"] }) | null {
  const file = join(deskDataDir(), "recorded-run.json");
  if (!existsSync(file)) return null;
  const run = JSON.parse(readFileSync(file, "utf8")) as RunData;
  return { ...honestPanel(buildRows(run.docs, loadGate(), {}, { today, truth: run.truth })), models: run.models };
}
