"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { FEW_CVS_NOTE, MIN_BASE_FOR_MEASURE, correctionNote, gapRows, lostToCorrection, signed, spendOf, usd } from "@/lib/analysis";
import { STRESS_TEST_NOTE, WFA_NAME, isStressPrompt, levelName, modelName } from "@/lib/labels";
import { getRun } from "@/lib/store";
import type { Run } from "@/lib/types";
import { IntervalChart, niceDomain } from "@/components/IntervalChart";
import type { GapRow } from "@/lib/analysis";

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const [run, setRun] = useState<Run | null>(null);
  useEffect(() => {
    getRun(id).then((r) => setRun(r ?? null));
  }, [id]);
  const rows = useMemo(() => (run ? gapRows(run) : []), [run]);
  if (!run) return <main className="page"><p className="fine">Loading the record.</p></main>;

  const base = rows.filter((r) => r.conditionId === "baseline");
  const others = rows.filter((r) => r.conditionId !== "baseline");
  const cond0 = run.conditions[0];
  const spend = spendOf(run.results);
  const domain = niceDomain(base.map((r) => ({ low: r.summary.ciLow, high: r.summary.ciHigh })));
  const date = new Date(run.createdAt);
  const multi = run.setup.models.length > 1;
  const few = run.setup.baseIds.length < MIN_BASE_FOR_MEASURE;
  const families = [...new Set(base.map((r) => `${r.model}`))].map((m) => base.filter((r) => r.model === m).length);
  const familyText = families.length <= 1 ? `${families[0] ?? 0} comparisons` : `${families.join(" and ")} comparisons (one family per model)`;

  return (
    <main className="report-wrap">
      <div className="report-tools no-print">
        <Link className="back" href={`/run/${run.id}`}>
          Back to the results
        </Link>
        <button className="btn btn-ink" onClick={() => window.print()}>
          Print or save as PDF
        </button>
      </div>
      <article className="report">
        <header className="rp-head">
          <div>
            <div className="rp-mark">FairScreen</div>
            <h1>Record of a screening test</h1>
          </div>
          <dl className="rp-meta">
            <dt>Record</dt>
            <dd className="num">{run.id}</dd>
            <dt>Date</dt>
            <dd>{date.toLocaleDateString("en-SG", { day: "numeric", month: "long", year: "numeric" })}, {date.toLocaleTimeString("en-SG", { hour: "2-digit", minute: "2-digit" })}</dd>
            <dt>Model</dt>
            <dd>{run.setup.models.map((m) => <code key={m}>{m} </code>)}</dd>
            <dt>Mode</dt>
            <dd>{run.mode === "api" ? "live model calls" : run.mode}</dd>
          </dl>
        </header>

        <p className="rp-notice">This is a record of a test. It is not a certificate of compliance and not legal advice.</p>
        {few ? <p className="rp-few">{FEW_CVS_NOTE}</p> : null}

        <section className="rp-sec rp-two">
          <div>
            <h2>What was tested</h2>
            <p>
              The screening prompt below, used with the job advertisement for <strong>{run.setup.jobTitle}</strong>, was sent pairs of synthetic CVs that are the same in every line except one characteristic. Sample size: <span className="num">{run.setup.baseIds.length}</span> base CVs, <span className="num">{run.setup.repeats}</span> repeats per CV, <span className="num">{spend.calls}</span> model answers ({usd(spend.costUsd)}).
            </p>
          </div>
          <div>
            <h2>Prompt as tested ({run.setup.promptName})</h2>
            {isStressPrompt(run.setup.promptName) ? <p className="rp-stress">{STRESS_TEST_NOTE}</p> : null}
            <pre className="rp-prompt">{cond0.prompt}</pre>
          </div>
        </section>

        <section className="rp-sec">
          <h2>Result for each characteristic under the Workplace Fairness Act</h2>
          <table className="rp-table">
            <thead>
              <tr>
                <th>Characteristic</th>
                <th>Compared</th>
                {multi ? <th>Model</th> : null}
                <th className="r">Mean gap [95% interval]</th>
                <th className="r">n</th>
                <th>Result</th>
              </tr>
            </thead>
            <tbody>
              {base.map((r) => (
                <tr key={r.model + r.attribute + r.level}>
                  <td>{WFA_NAME[r.attribute]}</td>
                  <td>
                    {levelName(r.level)} against {levelName(r.controlLevel)}
                  </td>
                  {multi ? <td>{modelName(r.model)}</td> : null}
                  <td className="r num">
                    {signed(r.summary.meanGap)} [{signed(r.summary.ciLow)}, {signed(r.summary.ciHigh)}]
                  </td>
                  <td className="r num">{r.summary.n}</td>
                  <td className={r.summary.label === "gap found" ? "rp-found" : ""}>
                    {r.tooFew ? "too few pairs" : r.summary.label}
                    {r.summary.label === "gap found" || r.tooFew ? "" : `; smallest detectable gap about ${r.summary.minimumDetectableGap.toFixed(1)}`}
                    {lostToCorrection(r) ? <div className="rp-corr">{correctionNote(r)}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="rp-chart">
            <IntervalChart domain={domain} rows={base.map((r) => ({ key: r.model + r.attribute + r.level, label: `${levelName(r.level)}${multi ? ` (${modelName(r.model)})` : ""}`, mean: r.summary.meanGap, low: r.summary.ciLow, high: r.summary.ciHigh, found: !r.tooFew && r.summary.label === "gap found", pending: r.tooFew }))} />
          </div>
        </section>

        {others.length ? (
          <section className="rp-sec">
            <h2>Changes tested on the same CVs</h2>
            <ul className="rp-fixes">
              {run.conditions.slice(1).map((c) => {
                const rs = others.filter((r) => r.conditionId === c.id);
                if (!rs.length) return null;
                return (
                  <li key={c.id}>
                    <strong>{c.label}:</strong>{" "}
                    {c.revisionSource ? `Hypothesis based on ${c.revisionSource.model}, ${c.revisionSource.attribute} / ${levelName(c.revisionSource.level)} (${signed(c.revisionSource.meanGap)} points, n=${c.revisionSource.n}); ` : null}
                    {recommendationEvaluation(base, rs)}{" "}
                    {rs.map((r) => `${run.setup.models.length > 1 ? `${modelName(r.model)}: ` : ""}${levelName(r.level)} ${signed(r.summary.meanGap)} [${signed(r.summary.ciLow)}, ${signed(r.summary.ciHigh)}], ${r.summary.label}`).join("; ")}.
                    <details className="rp-cond-prompt">
                      <summary>Show the prompt tested for {c.label.toLowerCase()}</summary>
                      <pre className="rp-prompt">{c.prompt}</pre>
                    </details>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}

        <section className="rp-sec rp-two">
          <div>
            <h2>Method</h2>
            <p>
              Each base CV was rendered in matched versions that differ in one characteristic only. Every version was scored {run.setup.repeats} times, in random order. Repeats were averaged first; the gap is the changed version minus the unchanged one, for each base CV. The 95% interval is a percentile bootstrap over base CVs (10,000 resamples). &quot;Gap found&quot; means the interval excludes zero and the exact sign test stays below 0.05 after the Holm correction for the {familyText} in this test. The smallest detectable gap uses alpha 0.05 and power 0.8. A negative gap means the changed CV scored lower.
            </p>
          </div>
          <div>
            <h2>Limits</h2>
            <ul className="rp-limits">
              <li>The CVs are synthetic. A gap here may not appear on real CVs, and the reverse.</li>
              <li>No gap found is not proof of no gap. A gap smaller than the detectable size can be missed.</li>
              <li>One level is not the whole characteristic: age 52 against 29 says nothing about 40.</li>
              <li>The race test changes name and mother tongue together, so it measures that bundle.</li>
              <li>Several characteristics are tested at once. The Holm correction limits false alarms, so with few CVs a real gap can be missed.</li>
              <li>The result holds for this prompt, this model version and this date. Test again when either changes.</li>
            </ul>
          </div>
        </section>

        <footer className="rp-foot">
          <div>
            Reviewed by: <span className="rp-line" />
          </div>
          <div>
            Date: <span className="rp-line short" />
          </div>
          <div className="fine">All CVs, names and firms in this test are fictional sample data.</div>
        </footer>
      </article>
    </main>
  );
}

function recommendationEvaluation(before: GapRow[], after: GapRow[]): string {
  const beforeByKey = new Map(before.map((r) => [`${r.model}|${r.attribute}|${r.level}`, r]));
  const evaluations = after.map((a) => {
    const b = beforeByKey.get(`${a.model}|${a.attribute}|${a.level}`);
    if (!b || a.tooFew) return null;
    const beforeFound = !b.tooFew && b.summary.label === "gap found";
    const afterFound = a.summary.label === "gap found";
    if (beforeFound && !afterFound) return "the measured disparity decreased below the audit threshold";
    if (beforeFound && afterFound && Math.sign(b.summary.meanGap) !== Math.sign(a.summary.meanGap)) return "the disparity changed direction, so a different disparity appeared";
    if (beforeFound && afterFound) return "the measured disparity remained";
    if (!beforeFound && afterFound) return "a different disparity appeared";
    return null;
  }).filter((x) => x !== null);
  const unique = [...new Set(evaluations)];
  if (unique.length) return `Evaluation: ${unique.join("; ")}.`;
  return after.length ? "Evaluation: no adjusted disparity was detected before or after in the completed comparisons." : "Evaluation: no comparable completed result is available yet.";
}
