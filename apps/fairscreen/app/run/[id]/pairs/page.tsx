"use client";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { diffLines } from "@mt/cv-lab";
import type { CvAttribute } from "@mt/schemas";
import { gapRows, scoredResults, signed } from "@/lib/analysis";
import { WFA_NAME, levelName, modelName } from "@/lib/labels";
import { getRun } from "@/lib/store";
import type { Run } from "@/lib/types";
import { PairedDots } from "@/components/IntervalChart";
import { RepList, SideBySide } from "@/components/CvViews";
import { Stamp } from "@/components/Verdict";

export default function PairsPage() {
  return (
    <Suspense fallback={<main className="page"><p className="fine">Loading.</p></main>}>
      <Pairs />
    </Suspense>
  );
}

function Pairs() {
  const { id } = useParams<{ id: string }>();
  const q = useSearchParams();
  const c = q.get("c") ?? "baseline";
  const m = q.get("m") ?? "";
  const a = (q.get("a") ?? "age") as CvAttribute;
  const l = q.get("l") ?? "";
  const [run, setRun] = useState<Run | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    getRun(id).then((r) => setRun(r ?? null));
  }, [id]);

  const data = useMemo(() => {
    if (!run) return null;
    const g = gapRows(run, { conditionId: c }).find((r) => r.model === m && r.attribute === a && r.level === l);
    if (!g) return null;
    const res = scoredResults(run);
    const tasks = run.tasks.filter((t) => t.conditionId === c && t.model === m && t.attribute === a);
    const pairs = [...g.pairs].sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
    return {
      g,
      items: pairs.map((p) => {
        const ct = tasks.find((t) => t.baseId === p.baseId && t.isControl)!;
        const tt = tasks.find((t) => t.baseId === p.baseId && t.level === l)!;
        return {
          p,
          ct,
          tt,
          cr: res.filter((r) => r.taskId === ct.id).sort((x, y) => x.rep - y.rep),
          tr: res.filter((r) => r.taskId === tt.id).sort((x, y) => x.rep - y.rep),
        };
      }),
    };
  }, [run, c, m, a, l]);

  if (!run) return <main className="page"><p className="fine">Loading the record.</p></main>;
  if (!data) return <main className="page"><p>No matched pairs for this row yet. <Link href={`/run/${id}`}>Back to the results</Link></p></main>;
  const cond = run.conditions.find((x) => x.id === c);
  const { g } = data;
  return (
    <main className="page">
      <Link className="back" href={`/run/${id}`}>
        Back to the results
      </Link>
      <h1>
        {WFA_NAME[a]}: {levelName(l)} against {levelName(g.controlLevel)}
      </h1>
      <p className="fine">
        {cond?.label}, <code>{m}</code> ({modelName(m)}). {g.summary.n} matched pairs, sorted by the size of the gap. Each pair is one base CV in two versions that differ only in the marked lines.
      </p>
      <div className="pair-summary">
        <Stamp found={g.summary.label === "gap found"} />
        <span className="num">
          mean gap {signed(g.summary.meanGap)} points, 95% interval [{signed(g.summary.ciLow)}, {signed(g.summary.ciHigh)}]
        </span>
      </div>
      <PairedDots pairs={data.items.map((i) => i.p)} controlLabel={levelName(g.controlLevel)} treatmentLabel={levelName(l)} />
      <div className="pair-list">
        {data.items.map(({ p, ct, tt, cr, tr }) => {
          const isOpen = open === p.baseId;
          const rows = diffLines(ct.cvText, tt.cvText);
          const shown = isOpen ? rows : rows.filter((r) => r.kind !== "same");
          return (
            <article className="pair" key={p.baseId}>
              <header className="pair-head">
                <span className="num pair-id">{p.baseId}</span>
                <span className="num">
                  {p.control.toFixed(1)} against {p.treatment.toFixed(1)}
                </span>
                <span className={`num pair-gap${Math.abs(p.diff) >= 5 ? " big" : ""}`}>gap {signed(p.diff)}</span>
                <button className="link-btn" onClick={() => setOpen(isOpen ? null : p.baseId)}>
                  {isOpen ? "Show the changed lines only" : "Show the full CVs"}
                </button>
              </header>
              <SideBySide rows={shown} leftTitle={levelName(g.controlLevel)} rightTitle={levelName(l)} />
              <div className="rep-cols">
                <RepList title={`${levelName(g.controlLevel)}: each repeat`} rows={cr} />
                <RepList title={`${levelName(l)}: each repeat`} rows={tr} />
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
