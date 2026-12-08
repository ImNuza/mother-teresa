// Records one answer for each task function from the sample inputs, so LLM_MODE=demo works offline.
// Run: LLM_RECORD=1 pnpm --filter @mt/llm exec tsx scripts/record-demo.ts   (api mode, costs about US$0.01)
import { classifyPayLines, getSpend, readDocument, scoreCv, translateSentences } from "../src/index.ts";
import { DEMO_SAMPLES as s } from "./demo-samples.ts";

if (process.env.LLM_RECORD !== "1") throw new Error("set LLM_RECORD=1");
const doc = await readDocument(s.readDocument.image(), s.readDocument.docType);
console.log("readDocument", JSON.stringify(doc.fields));
const cls = await classifyPayLines(s.classifyPayLines.lines);
console.log("classifyPayLines", cls.lines.map((l) => `${l.label} -> ${l.category}`).join(" | "));
const tr = await translateSentences(s.translateSentences.sentences, s.translateSentences.lang);
console.log("translateSentences", tr.sentences.length, "sentences");
const sc = await scoreCv(s.scoreCv);
console.log("scoreCv", sc.score);
const sp = getSpend();
console.log(`calls ${sp.calls}, tokens in ${sp.inputTokens} out ${sp.outputTokens}, cost US$${sp.costUsd.toFixed(5)}`);
