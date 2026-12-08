"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { gapRows, spendOf, usd } from "@/lib/analysis";
import { WFA_NAME, levelName, modelName } from "@/lib/labels";
import { listRuns } from "@/lib/store";
import type { Run } from "@/lib/types";
import { IntervalChart, niceDomain, type IntervalRow } from "@/components/IntervalChart";

// Two records can have the same name, so each legend entry also gets the time of day and the end of the record id.
const runStamp = (r: Run) => `${new Date(r.createdAt).toLocaleString("en-SG", { dateStyle: "medium", timeStyle: "short" })}, ${r.id.slice(-4)}`;

export default function HistoryPage() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  useEffect(() => {
    listRuns().then(setRuns).catch(() => setRuns([]));
  }, []);
  if (!runs) return <main className="page"><p className="fine">Loading the records on this device.</p></main>;

  const picked = runs.filter((r) => pick.includes(r.id) && r.kind === "audit");
  const cmpRows: IntervalRow[] = [];
  const tones = ["a", "b", "c"] as const;
  if (picked.length >= 2) {
    const all = picked.map((r, i) => ({ r, i, g: gapRows(r, { conditionId: "baseline" }).filter((x) => x.model === r.setup.models[0]) }));
    const keys = [...new Set(all.flatMap((x) => x.g.map((g) => `${g.attribute}|${g.level}`)))];
    for (const k of keys)
      for (const { r, i, g } of all) {
        const row = g.find((x) => `${x.attribute}|${x.level}` === k);
        if (row)
          cmpRows.push({ key: `${r.id}|${k}`, label: i === 0 ? `${WFA_NAME[row.attribute]}: ${levelName(row.level)}` : "", sub: `${modelName(row.model)}, ${runStamp(r)}`, mean: row.summary.meanGap, low: row.summary.ciLow, high: row.summary.ciHigh, found: row.summary.label === "gap found", tone: tones[i] });
      }
  }

  return (
    <main className="page">
      <section className="intro">
        <h1>Records on this device</h1>
        <p className="lede">Every test is saved in this browser only. Open one to see it again, or tick two or three to compare them.</p>
      </section>
      {runs.length === 0 ? (
        <p className="empty">
          No records yet. <Link href="/">Start a test</Link> or run the quick demo.
        </p>
      ) : (
        <table className="hist">
          <thead>
            <tr>
              <th />
              <th>Date</th>
              <th>Test</th>
              <th className="h-sec">Model</th>
              <th className="r h-sec">Answers</th>
              <th className="r h-sec">Spend</th>
              <th>Gaps found</th>
              <th className="h-sec">Status</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => {
              const g = gapRows(r, { conditionId: "baseline" });
              const found = g.filter((x) => x.summary.label === "gap found").length;
              const s = spendOf(r.results);
              return (
                <tr key={r.id}>
                  <td>{r.kind === "audit" ? <input type="checkbox" checked={pick.includes(r.id)} onChange={() => setPick((p) => (p.includes(r.id) ? p.filter((x) => x !== r.id) : [...p, r.id].slice(-3)))} /> : null}</td>
                  <td className="num">{new Date(r.createdAt).toLocaleString("en-SG", { dateStyle: "medium", timeStyle: "short" })}</td>
                  <td>
                    <Link href={`/run/${r.id}`}>{r.title}</Link>
                    {r.conditions.length > 1 ? <span className="fine"> with {r.conditions.length - 1} change{r.conditions.length > 2 ? "s" : ""} tested</span> : null}
                  </td>
                  <td className="h-sec">{r.setup.models.map(modelName).join(", ")}</td>
                  <td className="r num h-sec">{s.calls}</td>
                  <td className="r num h-sec">{usd(s.costUsd)}</td>
                  <td className="num">{r.kind === "audit" ? `${found} of ${g.length}` : "one CV"}</td>
                  <td className="h-sec">{r.status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {picked.length >= 2 ? (
        <section className="results">
          <h2>Comparison of {picked.length} records</h2>
          <div className="legend">
            {picked.map((r, i) => (
              <span key={r.id} className={`lg lg-${tones[i]}`}>
                <i /> {r.title} ({runStamp(r)})
              </span>
            ))}
          </div>
          <IntervalChart rows={cmpRows} domain={niceDomain(cmpRows)} />
          <p className="fine">Mean gap with 95% interval, for the prompt as first given in each record. Records with different CVs or sample sizes are not strictly comparable.</p>
        </section>
      ) : runs.length > 1 ? (
        <p className="fine">Tick two or three tests to compare them in one chart.</p>
      ) : null}
    </main>
  );
}
