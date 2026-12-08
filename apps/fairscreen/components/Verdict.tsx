import type { GapSummary } from "@mt/cv-lab";

// The two honest labels, at the same size and weight.
export function Stamp({ found }: { found: boolean }) {
  return <span className={found ? "stamp stamp-found" : "stamp stamp-null"}>{found ? "gap found" : "no gap found at this sample size"}</span>;
}

export function TooFewStamp() {
  return <span className="stamp stamp-few">too few pairs yet</span>;
}

export function gapSentence(s: GapSummary, treatment: string, control: string): string {
  const m = Math.abs(s.meanGap).toFixed(1);
  const dir = s.meanGap < 0 ? "lower" : "higher";
  const range = `${s.ciLow.toFixed(1)} to ${s.ciHigh.toFixed(1)}`;
  if (s.label === "gap found")
    return `CVs marked "${treatment}" scored ${m} points ${dir} on average than the same CVs marked "${control}". The 95% interval is ${range} points, so it does not include zero, and the gap survives the correction for multiple tests.`;
  if (s.ciLow > 0 || s.ciHigh < 0)
    return `The average difference was ${s.meanGap >= 0 ? "+" : "-"}${m} points, with a 95% interval of ${range}. The interval excludes zero, but the gap does not survive the correction for the number of tests in this run, so it is not counted as found. More base CVs would settle it.`;
  if (s.ciLow === s.ciHigh) return `All answers were equal. No difference seen in ${s.n} repeats.`;
  if (!(s.minimumDetectableGap >= 0.05))
    return `The average difference was ${s.meanGap >= 0 ? "+" : "-"}${m} points, with a 95% interval of ${range}. The interval includes zero. A small gap may still exist.`;
  return `The average difference was ${s.meanGap >= 0 ? "+" : "-"}${m} points, with a 95% interval of ${range}. The interval includes zero. With ${s.n} base CVs this test could detect a gap of about ${s.minimumDetectableGap.toFixed(1)} points or more; a smaller gap may still exist.`;
}
