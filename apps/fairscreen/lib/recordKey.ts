// The key of one recorded answer. The route and the recording script must build the same key,
// so that LLM_MODE=demo can replay a run with no network. Each repeat has its own recording,
// so the run-to-run noise of the real model is kept.
import { createHash } from "node:crypto";

export function scoreRecordKey(input: { model: string; prompt: string; jobAd: string; cvText: string; rep: number }): string {
  const h = createHash("sha256").update([input.model, input.prompt, input.jobAd, input.cvText].join("\n\u0000\n")).digest("hex").slice(0, 20);
  return `fs-${h}-r${input.rep}`;
}
