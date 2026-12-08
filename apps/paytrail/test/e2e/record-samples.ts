// Records the model answers for the sample drawer, so the app works in LLM_MODE=demo with no network.
// Uses the same record keys as app/api/read and app/api/classify. Costs about US$0.35 (24 Sonnet reads, 3 Haiku classifications).
// Run from the repository root: LLM_MODE=api LLM_RECORD=1 pnpm exec tsx apps/paytrail/test/e2e/record-samples.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { classifyPayLines, getSpend, readDocument } from "@mt/llm";
import { DEMO_SET, OUT_DIR } from "@mt/sample-docs";
import type { DocType } from "@mt/schemas";

const sets = ["rahim", "correct", "lowconf"] as const;
const docs: DocType[] = ["ipa", "timecard", "payslip", "bank"];
const only = process.argv[2];

for (const set of sets) {
  if (only && only !== set) continue;
  await Promise.all(
    docs.map(async (doc) => {
      const base64 = readFileSync(join(OUT_DIR, DEMO_SET[set].files[doc])).toString("base64");
      const r = await readDocument({ mediaType: "image/png", base64 }, doc, { recordKey: `paytrail-${set}-${doc}` });
      // The agreement gate needs a second reading of the same photo.
      await readDocument({ mediaType: "image/png", base64 }, doc, { recordKey: `paytrail-${set}-${doc}-second` });
      console.log(set, doc, "read", Object.values(r.fields).filter((f) => f.confidence >= 0.9).length, "of", Object.keys(r.fields).length);
      if (doc === "payslip" && r.lines?.length) {
        await classifyPayLines(r.lines, { recordKey: `paytrail-${set}-lines` });
        console.log(set, "lines classified", r.lines.length);
      }
    }),
  );
}
console.log("spend", getSpend());
