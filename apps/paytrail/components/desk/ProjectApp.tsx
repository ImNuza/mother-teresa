"use client";

import { useMemo, useState } from "react";
import { round2, type Level } from "@/lib/desk/deps";
import { lateDays, signalRows, viewProject, type SubView } from "@/lib/desk/project";
import { generateProject, PROJECT_MONTHS } from "@/lib/desk/project-seed";

const sgd = (n: number) => `S$${n.toLocaleString("en-SG", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const sgd2 = (n: number) => `S$${n.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number | null) => (n === null ? "n/a" : `${Math.round(n * 100)}%`);
const MONTH_NAME: Record<string, string> = { "2026-09": "September", "2026-10": "October", "2026-11": "November" };
const LEVEL_TEXT: Record<Level, string> = { green: "Green", amber: "Amber", red: "Red" };
const rank: Record<Level, number> = { red: 0, amber: 1, green: 2 };

export function ProjectApp() {
  const project = useMemo(() => generateProject(), []);
  const [mi, setMi] = useState(PROJECT_MONTHS.length - 1);
  const [open, setOpen] = useState<string | null>(null);
  const view = useMemo(() => viewProject(project, mi), [project, mi]);
  const subs = useMemo(() => [...view.subs].sort((a, b) => rank[a.assessment.status] - rank[b.assessment.status] || b.sub.crew - a.sub.crew), [view]);
  const sel = view.subs.find((s) => s.sub.id === open) ?? null;
  const conf = view.confirmations;

  return (
    <main className="p-shell">
      <header className="p-top">
        <a className="p-mark" href="/">
          Pay<span>Trail</span> project
        </a>
        <nav className="p-nav">
          <a href="/desk">Case desk</a>
          <a href="/project" className="on">Project view</a>
        </nav>
      </header>

      <section className="p-head">
        <div>
          <p className="p-tag">Sample project, synthetic data</p>
          <h1>{project.name}</h1>
          <p className="p-fine">Main contractor view. Attendance from the site system, salary from each worker's approval letter, bank credits from each subcontractor's payment file.</p>
        </div>
        <div className="p-replay">
          <label htmlFor="month">Month</label>
          <input id="month" type="range" min={0} max={PROJECT_MONTHS.length - 1} step={1} value={mi} onChange={(e) => setMi(Number(e.target.value))} />
          <div className="p-ticks">
            {PROJECT_MONTHS.map((m, i) => (
              <button key={m} className={i === mi ? "on" : ""} onClick={() => setMi(i)}>
                {MONTH_NAME[m].slice(0, 3)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="p-stats">
        <div>
          <p className="p-k">Workers covered</p>
          <p className="p-v num">{view.workers}</p>
          <p className="p-fine">14 subcontractors</p>
        </div>
        <div>
          <p className="p-k">Estimated short pay, {MONTH_NAME[view.month]}</p>
          <p className="p-v num">{sgd(view.shortPayTotal)}</p>
          <p className="p-fine">{view.shortPaidWorkers} workers paid short by more than S$1</p>
        </div>
        <div>
          <p className="p-k">Subcontractors</p>
          <p className="p-v p-levels num">
            <span className="lv-red">{view.byStatus.red}</span> red <span className="lv-amber">{view.byStatus.amber}</span> amber <span className="lv-green">{view.byStatus.green}</span> green
          </p>
          <p className="p-fine">{changedCount(view.subs)} changed status since last month</p>
        </div>
        <div>
          <p className="p-k">Worker confirmations</p>
          <p className="p-v num">
            {conf.received} <small>received</small> {conf.notReceived} <small>not received</small>
          </p>
          <p className="p-fine">Totals only. {conf.hiddenCrews} crews under 10: hidden.</p>
        </div>
      </section>

      <p className="p-safe">No signal about one worker reaches his employer. Worker confirmations appear only as totals, and are hidden for crews under 10.</p>

      <div className="p-tablewrap">
        <table className="p-table">
          <thead>
            <tr>
              <th>Status</th>
              <th>Subcontractor</th>
              <th>Reasons</th>
              <th className="r">Crew</th>
              <th className="r">Short pay</th>
              <th className="r">Paid late</th>
              <th>3 months</th>
            </tr>
          </thead>
          <tbody>
            {subs.map((s) => (
              <tr key={s.sub.id} className={`lv-row-${s.assessment.status} ${open === s.sub.id ? "sel" : ""}`} onClick={() => setOpen(s.sub.id)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && setOpen(s.sub.id)}>
                <td>
                  <span className={`p-dot lv-${s.assessment.status}`} /> {LEVEL_TEXT[s.assessment.status]}
                  {s.statusChanged && s.previous && <div className="p-chg">was {s.previous.status}</div>}
                </td>
                <td className="nm">
                  {s.sub.name}
                  <div className="p-fine">{s.sub.trade}</div>
                </td>
                <td className="rs">
                  {s.assessment.status === "green" ? (
                    <span className="p-fine">No warning signs</span>
                  ) : (
                    <ul>
                      {s.assessment.reasons.map((r) => (
                        <li key={r}>
                          {r}
                          {s.newReasons.includes(r) && <span className="p-new">new</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {s.goneReasons.length > 0 && <div className="p-gone">Cleared: {s.goneReasons.join("; ")}</div>}
                </td>
                <td className="r num">{s.sub.crew}</td>
                <td className="r num">{s.assessment.signals.shortfallTotal > 0 ? sgd(s.assessment.signals.shortfallTotal) : ""}</td>
                <td className="r num">{s.assessment.signals.latePaidShare > 0 ? pct(s.assessment.signals.latePaidShare) : ""}</td>
                <td>
                  <StatusStrip view={s} total={PROJECT_MONTHS.length} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="p-fine p-thr">The amber and red thresholds are untested starting values. No pilot data exists yet. Status = the highest level among the signals.</p>

      {sel && <Detail s={sel} onClose={() => setOpen(null)} />}
    </main>
  );
}

function changedCount(subs: SubView[]) {
  return subs.filter((s) => s.statusChanged).length;
}

const LEVEL_COLOR: Record<Level, string> = { green: "#1f7a4d", amber: "#ffb000", red: "#b8361f" };

function StatusStrip({ view, total }: { view: SubView; total: number }) {
  return (
    <svg width={total * 18} height={14} viewBox={`0 0 ${total * 18} 14`}>
      {Array.from({ length: total }, (_, i) => {
        const t = view.trend[i];
        return <rect key={i} x={i * 18} y={1} width={14} height={12} rx={2} fill={t ? LEVEL_COLOR[t.status] : "none"} stroke={t ? "none" : "#c9d2d8"} strokeDasharray="2 2" />;
      })}
    </svg>
  );
}

function Spark({ label, values, fmt, max }: { label: string; values: (number | null)[]; fmt: (n: number | null) => string; max: number }) {
  const w = 150;
  const h = 44;
  const pts = values.map((v, i) => ({ x: 10 + (i * (w - 20)) / Math.max(1, PROJECT_MONTHS.length - 1), y: v === null ? null : h - 6 - ((h - 12) * v) / (max || 1) }));
  const line = pts.filter((p) => p.y !== null).map((p) => `${p.x},${p.y}`).join(" ");
  return (
    <div className="p-spark">
      <p className="p-k">{label}</p>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <line x1={0} x2={w} y1={h - 6} y2={h - 6} stroke="#dde2e5" />
        <polyline points={line} fill="none" stroke="#10202b" strokeWidth={2} />
        {pts.map((p, i) => (p.y === null ? null : <circle key={i} cx={p.x} cy={p.y} r={3} fill={i === values.length - 1 ? "#ffb000" : "#10202b"} />))}
      </svg>
      <p className="p-fine num">{values.map((v) => fmt(v)).join(", ")}</p>
    </div>
  );
}

function Detail({ s, onClose }: { s: SubView; onClose: () => void }) {
  const a = s.assessment;
  const month = s.sub.months[s.monthIndex];
  const rows = signalRows(a);
  const maxShort = Math.max(1, ...s.trend.map((t) => t.shortfallTotal));
  const workers = [...month.workers].sort((x, y) => (y.requiredPay - (y.payment?.amount ?? 0)) - (x.requiredPay - (x.payment?.amount ?? 0)));
  return (
    <div className="p-scrim" onClick={onClose}>
      <aside className="p-panel" onClick={(e) => e.stopPropagation()}>
        <header className="p-panel-head">
          <div>
            <p className="p-fine">
              {s.sub.trade}, crew {s.sub.crew}, {MONTH_NAME[a.signals.month]} 2026
            </p>
            <h2>
              <span className={`p-dot lv-${a.status}`} /> {s.sub.name}
            </h2>
            <p className="p-panel-status">
              {LEVEL_TEXT[a.status]}
              {s.previous && (s.statusChanged ? `, was ${s.previous.status} last month` : ", same as last month")}
            </p>
          </div>
          <button className="p-btn" onClick={onClose}>
            Close
          </button>
        </header>

        {a.status === "red" && (
          <section className="p-protocol">
            <h3>Pay workers first</h3>
            <ol>
              <li>The main contractor pays the workers of this crew directly, for the amount short this month ({sgd2(a.signals.shortfallTotal)} by this estimate).</li>
              <li>The main contractor recovers the money from the subcontractor (Employment Act section 65).</li>
              <li>The Migrant Workers' Centre is told, so that workers get help with any claim.</li>
            </ol>
            <p className="p-fine">The protocol does not start with ending the subcontract. Direct payment needs a clause in the subcontract: it is not an automatic right.</p>
          </section>
        )}

        <section>
          <h3>Reasons</h3>
          <ul className="p-reasons">
            {a.reasons.map((r) => (
              <li key={r}>
                {r}
                {s.newReasons.includes(r) && <span className="p-new">new this month</span>}
              </li>
            ))}
          </ul>
          {s.goneReasons.length > 0 && <p className="p-gone">Cleared since last month: {s.goneReasons.join("; ")}</p>}
        </section>

        <section>
          <h3>Signals</h3>
          <div className="p-tablewrap">
            <table className="p-sig">
              <thead>
                <tr>
                  <th>Signal</th>
                  <th className="r">This month</th>
                  <th className="r">Amber at</th>
                  <th className="r">Red at</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.name} className={`sig-${r.level}`}>
                    <td>{r.name}</td>
                    <td className="r num">{r.value}</td>
                    <td className="r">{r.amber}</td>
                    <td className="r">{r.red}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="p-fine">Thresholds are untested starting values.</p>
        </section>

        <section>
          <h3>Trend, September to {MONTH_NAME[a.signals.month]}</h3>
          <div className="p-sparks">
            <Spark label="Paid after day 7" values={s.trend.map((t) => t.latePaidShare)} fmt={pct} max={Math.max(0.4, ...s.trend.map((t) => t.latePaidShare))} />
            <Spark label="Overtime gap" values={s.trend.map((t) => t.overtimeGap ?? 0)} fmt={pct} max={Math.max(0.5, ...s.trend.map((t) => t.overtimeGap ?? 0))} />
            <Spark label="Paid in cash" values={s.trend.map((t) => t.cashShare)} fmt={pct} max={1} />
            <Spark label="Short pay" values={s.trend.map((t) => t.shortfallTotal)} fmt={(n) => sgd(n ?? 0)} max={maxShort} />
          </div>
        </section>

        <section>
          <h3>Worker confirmations</h3>
          {a.signals.confirmationsHidden ? (
            <p>hidden: crew under 10</p>
          ) : (
            <p className="num">
              {month.confirmations?.received ?? 0} received, {month.confirmations?.notReceived ?? 0} not received (totals only)
            </p>
          )}
        </section>

        {a.signals.confirmationsHidden ? (
          <section>
            <h3>Workers</h3>
            <p>hidden: crew under 10</p>
          </section>
        ) : (
        <section>
            <h3>Workers ({month.workers.length})</h3>
            <p className="p-fine">Worker ids only. Required pay is computed with the PayTrail rules engine from attendance and the approved salary.</p>
            <div className="p-tablewrap">
              <table className="p-workers">
                <thead>
                  <tr>
                    <th>Worker</th>
                    <th className="r">Required</th>
                    <th className="r">Paid</th>
                    <th className="r">Short</th>
                    <th>Paid by</th>
                    <th className="r">Days late</th>
                    <th className="r">OT hours: attendance / paid</th>
                  </tr>
                </thead>
                <tbody>
                  {workers.map((w) => {
                    const short = round2(w.requiredPay - (w.payment?.amount ?? 0));
                    const late = lateDays(month.salaryPeriodEnd, w.payment?.date);
                    return (
                      <tr key={w.workerId}>
                        <td>{w.workerId}</td>
                        <td className="r num">{sgd2(w.requiredPay)}</td>
                        <td className="r num">{sgd2(w.payment?.amount ?? 0)}</td>
                        <td className={`r num ${short > 1 ? "bad" : ""}`}>{short > 1 ? sgd2(short) : ""}</td>
                        <td>
                          {w.payment?.method ?? "none"} {w.payment?.date ? new Date(`${w.payment.date}T00:00:00Z`).toLocaleDateString("en-SG", { day: "numeric", month: "short", timeZone: "UTC" }) : ""}
                        </td>
                        <td className={`r num ${late ? "bad" : ""}`}>{late || ""}</td>
                        <td className="r num">
                          {w.attendanceOvertimeHours} / {w.paidOvertimeHours ?? "n/a"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </aside>
    </div>
  );
}
