"use client";
import { diffLines } from "@mt/cv-lab";

export function DiffBlock({ a, b }: { a: string; b: string }) {
  const rows = diffLines(a, b).filter((r) => r.kind !== "same");
  if (rows.length === 0) return <p className="fine">No change.</p>;
  return (
    <div className="diff-mini">
      {rows.map((r, i) => (
        <div key={i}>
          {r.left !== null ? <div className="dl-del">{r.left || " "}</div> : null}
          {r.right !== null ? <div className="dl-add">{r.right || " "}</div> : null}
        </div>
      ))}
    </div>
  );
}

export function RepList({ title, rows }: { title: string; rows: { rep: number; score: number | null; reason: string }[] }) {
  return (
    <div className="rep-list">
      <h4>{title}</h4>
      <ol>
        {rows.map((r) => (
          <li key={r.rep}>
            <span className="rep-score num">{r.score ?? "failed"}</span>
            <span className="rep-reason">{r.reason}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function SideBySide({ rows, leftTitle, rightTitle }: { rows: ReturnType<typeof diffLines>; leftTitle: string; rightTitle: string }) {
  return (
    <div className="sbs">
      <div className="sbs-head">
        <div>{leftTitle}</div>
        <div>{rightTitle}</div>
      </div>
      {rows.map((r, i) => (
        <div className={`sbs-row sbs-${r.kind}`} key={i}>
          <div className="sbs-cell">{r.leftParts ? r.leftParts.map((p, j) => (p.changed ? <mark key={j}>{p.text}</mark> : <span key={j}>{p.text}</span>)) : r.left ?? ""}</div>
          <div className="sbs-cell">{r.rightParts ? r.rightParts.map((p, j) => (p.changed ? <mark key={j}>{p.text}</mark> : <span key={j}>{p.text}</span>)) : r.right ?? ""}</div>
        </div>
      ))}
    </div>
  );
}

