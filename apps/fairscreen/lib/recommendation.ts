import type { GapRow } from "./analysis";
import { MIN_BASE_FOR_MEASURE } from "./analysis";

export interface PromptRecommendation {
  status: "recommended" | "inconclusive";
  reason: string;
  prompt?: string;
  finding?: GapRow;
}

// Extract a few explicit duties or requirements from the employer's own job ad.
function jobCriteria(jobAd: string): string[] {
  const lines = jobAd.split(/\r?\n/).map((line) => line.trim());
  let inCriteria = false;
  const found: string[] = [];
  for (const line of lines) {
    if (/^(responsibilities|requirements|what you.ll do|what we.re looking for)\s*:?$/i.test(line)) {
      inCriteria = true;
      continue;
    }
    if (/^[A-Z][A-Za-z /&-]{2,}:$/.test(line)) {
      inCriteria = false;
      continue;
    }
    if (!inCriteria || !/^[-•*]\s+/.test(line)) continue;
    const criterion = line.replace(/^[-•*]\s+/, "").replace(/[.;,]+$/, "").trim();
    if (criterion.length >= 8) found.push(criterion);
    if (found.length === 3) break;
  }
  return found;
}

const VAGUE_CULTURE_LANGUAGE = /\b(?:culture fit|fit our culture|young and dynamic|high energy|energetic|long[- ]term commitment|stay with us for the long term)\b/i;

export function recommendPromptRevision(input: {
  prompt: string;
  jobAd: string;
  rows: GapRow[];
  conditionId?: string;
}): PromptRecommendation {
  const rows = input.rows.filter((row) => !input.conditionId || row.conditionId === input.conditionId);
  const supported = rows.filter((row) => !row.tooFew && row.summary.label === "gap found" && row.summary.n >= MIN_BASE_FOR_MEASURE);
  if (supported.length === 0) {
    const maxPairs = Math.max(0, ...rows.map((row) => row.summary.n));
    if (maxPairs < MIN_BASE_FOR_MEASURE) {
      return { status: "inconclusive", reason: `Only ${maxPairs} matched CV pairs were scored; at least ${MIN_BASE_FOR_MEASURE} are needed before this prototype treats a result as a measurement.` };
    }
    return { status: "inconclusive", reason: "No disparity survived the interval and multiple-test correction, so the audit does not support a targeted prompt change." };
  }

  const criteria = jobCriteria(input.jobAd);
  if (!VAGUE_CULTURE_LANGUAGE.test(input.prompt)) {
    return { status: "inconclusive", reason: "A disparity survived the audit checks, but the tested prompt has no recognized vague culture-fit wording to target. Review the finding and revise against the job ad manually." };
  }
  if (criteria.length === 0) {
    return { status: "inconclusive", reason: "A disparity survived the audit checks, but the job ad has no clearly listed duties or requirements to ground a targeted replacement." };
  }

  const finding = supported.sort((a, b) => Math.abs(b.summary.meanGap) - Math.abs(a.summary.meanGap))[0];
  const sentencePattern = /[^.!?\n]*(?:culture fit|fit our culture|young and dynamic|high energy|energetic|long[- ]term commitment|stay with us for the long term)[^.!?\n]*[.!?]?/gi;
  const proposed = input.prompt.replace(sentencePattern, () =>
    `Evaluate only evidence in the CV against these job-ad criteria: ${criteria.join("; ")}. Do not assess culture fit, energy, or predicted tenure.`,
  );
  if (proposed === input.prompt) {
    return { status: "inconclusive", reason: "The disparity is supported, but the flagged wording could not be isolated safely for a targeted replacement." };
  }
  return {
    status: "recommended",
    reason: `The ${finding.attribute} comparison for ${finding.level} had an adjusted gap of ${finding.summary.meanGap >= 0 ? "+" : ""}${finding.summary.meanGap.toFixed(1)} points across ${finding.summary.n} matched CVs. The prompt also contains vague culture-fit or tenure wording. The proposal replaces that sentence with criteria copied from this job ad.`,
    prompt: proposed,
    finding,
  };
}
