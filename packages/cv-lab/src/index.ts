export * from "./types.ts";
export { BASE_CVS } from "./cvs.ts";
export { JOB_ADS, SCREENING_PROMPTS } from "./jobs.ts";
export { makeVariants, attributeLevels, AGE_SHIFT_YEARS } from "./variants.ts";
export { makeTwinsFromText } from "./twins.ts";
export { diffLines, diffWords, changedRows } from "./diff.ts";
export type { DiffRow, WordPart } from "./diff.ts";
export { applyFix, blindCv, FAIRNESS_INSTRUCTION, RUBRIC_PROMPT, WFA_CHARACTERISTICS, attributeFieldOf } from "./fix.ts";
export type { FixKind } from "./fix.ts";
export { renderCv, wordCount, REFERENCE_DATE } from "./render.ts";
import * as statsNs from "./stats.ts";
export const stats = statsNs;
export {
  pairedDifferences,
  bootstrapCI,
  signTest,
  cohenDz,
  summarizeGap,
  minimumDetectableGap,
  holm,
  holmAdjust,
  makeRng,
  mean,
  sd,
  normalQuantile,
} from "./stats.ts";
export type { ScoreRow, PairedDifference, GapSummary, GapLabel, BootstrapOptions } from "./stats.ts";
