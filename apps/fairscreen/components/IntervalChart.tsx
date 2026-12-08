import type { ReactNode } from "react";
import { signed } from "@/lib/analysis";

export interface IntervalRow {
  key: string;
  label: ReactNode;
  sub?: ReactNode;
  mean: number;
  low: number;
  high: number;
  found: boolean;
  // Too few pairs for an interval: draw only the dot, no bar, no numbers.
  pending?: boolean;
  tone?: "a" | "b" | "c"; // series marker for model or condition comparison
  right?: ReactNode;
}

export function niceDomain(rows: { low: number; high: number }[], min = 6): number {
  let m = min;
  for (const r of rows) for (const v of [r.low, r.high]) if (Number.isFinite(v)) m = Math.max(m, Math.abs(v));
  const step = m <= 10 ? 2 : m <= 25 ? 5 : 10;
  return Math.ceil(m / step) * step;
}

function ticks(d: number): number[] {
  const step = d <= 10 ? 2 : d <= 25 ? 5 : 10;
  const out: number[] = [];
  for (let v = -d; v <= d + 1e-9; v += step) out.push(Math.round(v));
  return out;
}

const pct = (v: number, d: number) => `${(((Math.max(-d, Math.min(d, v)) + d) / (2 * d)) * 100).toFixed(3)}%`;

function Marker({ x, tone, found }: { x: string; tone?: IntervalRow["tone"]; found: boolean }) {
  const cls = found ? "mk mk-found" : "mk";
  return (
    <svg x={x} y="14" overflow="visible">
      {tone === "b" ? <rect className={cls} x="-4.5" y="-4.5" width="9" height="9" /> : tone === "c" ? <polygon className={cls} points="0,-6.5 6.5,0 0,6.5 -6.5,0" /> : <circle className={cls} cx="0" cy="0" r="5" />}
    </svg>
  );
}

// Interval chart: one row per gap. Dot is the mean gap, bar is the 95 per cent interval, zero line always drawn.
export function IntervalChart({ rows, domain, caption }: { rows: IntervalRow[]; domain?: number; caption?: ReactNode }) {
  const d = domain ?? niceDomain(rows);
  const tk = ticks(d);
  return (
    <div className="ichart">
      {rows.map((r) => (
        <div className={`ichart-row${r.found ? " is-found" : ""}`} key={r.key}>
          <div className="ichart-label">
            <div>{r.label}</div>
            {r.sub ? <div className="ichart-sub">{r.sub}</div> : null}
          </div>
          <svg className="ichart-plot" height="28" width="100%">
            {tk.map((t) => (
              <line key={t} className={t === 0 ? "zero" : "grid"} x1={pct(t, d)} x2={pct(t, d)} y1="0" y2="28" />
            ))}
            {!r.pending && Number.isFinite(r.low) && Number.isFinite(r.high) ? (
              <>
                <line className={r.found ? "bar bar-found" : "bar"} x1={pct(r.low, d)} x2={pct(r.high, d)} y1="14" y2="14" />
                <line className={r.found ? "cap bar-found" : "cap"} x1={pct(r.low, d)} x2={pct(r.low, d)} y1="9" y2="19" />
                <line className={r.found ? "cap bar-found" : "cap"} x1={pct(r.high, d)} x2={pct(r.high, d)} y1="9" y2="19" />
              </>
            ) : null}
            {Number.isFinite(r.mean) ? <Marker x={pct(r.mean, d)} tone={r.tone} found={r.found} /> : null}
          </svg>
          <div className="ichart-num num">
            {r.pending ? (
              <span className="ichart-ci">no interval yet</span>
            ) : (
              <>
                {signed(r.mean)} <span className="ichart-ci">[{signed(r.low)}, {signed(r.high)}]</span>
              </>
            )}
          </div>
          {r.right ? <div className="ichart-right">{r.right}</div> : null}
        </div>
      ))}
      <div className="ichart-row ichart-axis">
        <div className="ichart-label" />
        <svg className="ichart-plot" height="22" width="100%">
          {tk.map((t) => (
            <text key={t} x={pct(t, d)} y="14" textAnchor="middle">
              {t > 0 ? `+${t}` : t}
            </text>
          ))}
        </svg>
        <div className="ichart-num" />
      </div>
      {caption ? <div className="ichart-caption">{caption}</div> : null}
    </div>
  );
}

// Paired dot plot: for each base CV, the control mean and the treatment mean, joined by a line.
export function PairedDots({ pairs, controlLabel, treatmentLabel }: { pairs: { baseId: string; control: number; treatment: number }[]; controlLabel: string; treatmentLabel: string }) {
  const lo = Math.max(0, Math.floor(Math.min(...pairs.flatMap((p) => [p.control, p.treatment])) / 10) * 10 - 5);
  const hi = Math.min(100, Math.ceil(Math.max(...pairs.flatMap((p) => [p.control, p.treatment])) / 10) * 10 + 5);
  const x = (v: number) => `${(((v - lo) / (hi - lo)) * 100).toFixed(3)}%`;
  const axis: number[] = [];
  for (let v = Math.ceil(lo / 10) * 10; v <= hi; v += 10) axis.push(v);
  return (
    <div className="pdots">
      <div className="pdots-key">
        <span>
          <i className="k-ctrl" /> {controlLabel}
        </span>
        <span>
          <i className="k-trt" /> {treatmentLabel}
        </span>
      </div>
      {pairs.map((p) => (
        <div className="pdots-row" key={p.baseId}>
          <div className="pdots-id num">{p.baseId}</div>
          <svg height="18" width="100%">
            {axis.map((a) => (
              <line key={a} className="grid" x1={x(a)} x2={x(a)} y1="0" y2="18" />
            ))}
            <line className="link" x1={x(p.control)} x2={x(p.treatment)} y1="9" y2="9" />
            <circle className="d-ctrl" cx={x(p.control)} cy="9" r="4.5" />
            <circle className="d-trt" cx={x(p.treatment)} cy="9" r="4.5" />
          </svg>
          <div className="pdots-v num">
            {p.control.toFixed(0)} / {p.treatment.toFixed(0)}
          </div>
        </div>
      ))}
      <div className="pdots-row pdots-axis">
        <div />
        <svg height="18" width="100%">
          {axis.map((a) => (
            <text key={a} x={x(a)} y="13" textAnchor="middle">
              {a}
            </text>
          ))}
        </svg>
        <div className="pdots-v">score</div>
      </div>
    </div>
  );
}
