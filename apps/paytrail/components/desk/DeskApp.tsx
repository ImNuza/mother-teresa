"use client";

import { useMemo, useRef, useState } from "react";
import {
  buildRows,
  honestPanel,
  sortRows,
  STATUS_TEXT,
  toCsv,
  totals as sumRows,
  type CaseRow,
  type Edits,
  type SortKey,
  type Status,
} from "@/lib/desk/compute";
import { gateText, type Gate } from "@/lib/desk/gate-logic";
import type { CallSum, DocResult, RunData, RunEvent } from "@/lib/desk/types";
import { UploadTray, type UploadDoc } from "./UploadTray";
import { WorkerPanel } from "./WorkerPanel";

const sgd = (n: number) => `S$${n.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const usd = (n: number) => `US$${n.toFixed(n < 0.1 ? 4 : 2)}`;
const pct = (n: number | null) => (n === null ? "n/a" : `${Math.round(n * 100)}%`);
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-SG", { month: "short", year: "numeric", timeZone: "UTC" });

interface Live {
  docsDone: number;
  docsTotal: number;
  totals: CallSum;
  docs: DocResult[];
  workers: number;
  running: boolean;
  error?: string;
}

export function DeskApp({ gate }: { gate: Gate }) {
  const [run, setRun] = useState<RunData | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [edits, setEdits] = useState<Edits>({});
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "status", dir: 1 });
  const [filter, setFilter] = useState<Status | "all">("all");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [workers, setWorkers] = useState(5);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const docs = run?.docs ?? live?.docs ?? [];
  const today = (run?.date ?? new Date().toISOString()).slice(0, 10);
  const rows = useMemo(() => buildRows(docs, gate, edits, { today, truth: run?.truth }), [docs, gate, edits, today, run?.truth]);
  const t = useMemo(() => sumRows(rows), [rows]);
  const honest = useMemo(() => (run?.kind === "recorded" ? honestPanel(buildRows(run.docs, gate, {}, { today, truth: run.truth })) : null), [run, gate, today]);
  const shown = useMemo(() => {
    const q = query.trim().toUpperCase();
    return sortRows(rows.filter((r) => (filter === "all" || r.status === filter) && (!q || r.key.includes(q))), sort.key, sort.dir);
  }, [rows, filter, query, sort]);
  const openRow = rows.find((r) => r.key === open) ?? null;

  async function loadRecorded() {
    setLoading(true);
    setMessage(null);
    try {
      const res = await fetch("/api/desk/recorded");
      if (!res.ok) throw new Error((await res.json()).error ?? "Could not load the recorded run.");
      setRun((await res.json()) as RunData);
      setLive(null);
      setEdits({});
      setOpen(null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not load the recorded run.");
    } finally {
      setLoading(false);
    }
  }

  async function startLive(body: { source: "sample"; workers: number } | { source: "upload"; docs: UploadDoc[] }) {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setRun(null);
    setEdits({});
    setOpen(null);
    setMessage(null);
    setLive({ docsDone: 0, docsTotal: 0, totals: { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 }, docs: [], workers: 0, running: true });
    try {
      const res = await fetch("/api/desk/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ac.signal });
      if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? `Run failed (${res.status})`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as RunEvent;
          if (ev.type === "start") setLive((l) => l && { ...l, docsTotal: ev.docsTotal, workers: ev.workers });
          if (ev.type === "doc") setLive((l) => l && { ...l, docs: [...l.docs, ev.doc] });
          if (ev.type === "progress") setLive((l) => l && { ...l, docsDone: ev.docsDone, totals: ev.totals });
          if (ev.type === "done") {
            setRun(ev.run);
            setLive((l) => l && { ...l, running: false });
          }
          if (ev.type === "error") setLive((l) => l && { ...l, running: false, error: ev.message });
        }
      }
    } catch (e) {
      const stopped = e instanceof DOMException && e.name === "AbortError";
      setLive((l) => l && { ...l, running: false, error: stopped ? "Stopped. The documents read so far are in the table." : e instanceof Error ? e.message : "Run failed" });
    } finally {
      setLive((l) => l && { ...l, running: false });
    }
  }

  function exportCsv() {
    const csv = toCsv(shown, { source: sourceText(run, live), model: modelText(run), date: run?.date ?? new Date().toISOString() });
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `paytrail-desk-${today}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const setSortKey = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === "workerId" || key === "status" ? 1 : -1 }));
  const arrow = (key: SortKey) => (sort.key === key ? (sort.dir === 1 ? " ▴" : " ▾") : "");
  const isSample = run ? run.sample : true;
  const total = t.confirmedOwed + t.pendingOwed;

  return (
    <main className="d-shell">
      <header className="d-top">
        <a className="d-mark" href="/">
          Pay<span>Trail</span> desk
        </a>
        <p className="d-lede">Load the pay documents of many workers. Get what each one is owed, and what a person must still check.</p>
        <nav className="d-nav">
          <a href="/desk" className="on">Case desk</a>
          <a href="/project">Project view</a>
        </nav>
      </header>

      <section className="d-load no-print">
        <div className="d-load-block">
          <h2>Recorded run</h2>
          <p>The saved result of one real run over all 40 sample workers. No model calls, no cost.</p>
          <button className="d-btn" onClick={loadRecorded} disabled={loading || live?.running}>
            {loading ? "Loading" : "Load recorded run"}
          </button>
          <span className="d-tag">Sample data</span>
        </div>
        <div className="d-load-block">
          <h2>Live run</h2>
          <p>Load the sample case and read it now with real model calls. About US$0.025 a worker.</p>
          <div className="d-row">
            <label className="d-field">
              Workers
              <input type="number" min={1} max={10} value={workers} onChange={(e) => setWorkers(Math.max(1, Math.min(10, Number(e.target.value) || 1)))} />
            </label>
            {live?.running ? (
              <span className="d-stop-wrap">
                <button className="d-btn d-btn-stop" onClick={() => abort.current?.abort()}>
                  Stop
                </button>
                <small className="d-stop-note">Calls that are already on the way are still paid.</small>
              </span>
            ) : (
              <button className="d-btn d-btn-ghost" onClick={() => startLive({ source: "sample", workers })}>
                Load sample case and read
              </button>
            )}
          </div>
          <span className="d-tag">Sample data</span>
        </div>
        <UploadTray disabled={Boolean(live?.running)} onRead={(docs) => startLive({ source: "upload", docs })} />
      </section>

      {message && <p className="d-msg">{message}</p>}

      {live && (live.running || live.error) && (
        <section className="d-progress no-print">
          <div className="d-bar">
            <div style={{ width: `${live.docsTotal ? (100 * live.docsDone) / live.docsTotal : 0}%` }} />
          </div>
          <p className="num-row">
            <span>
              <b>{live.docsDone}</b> of {live.docsTotal} documents read
            </span>
            <span>
              <b>{live.totals.calls}</b> model calls
            </span>
            <span>
              <b>{usd(live.totals.costUsd)}</b> so far
            </span>
            {live.running && <span className="d-pulse">Reading</span>}
          </p>
          {live.error && <p className="d-msg">{live.error}</p>}
        </section>
      )}

      {rows.length === 0 ? (
        <section className="d-empty">
          <p>No documents yet. Load the recorded run to see 40 sample workers, or start a live run.</p>
        </section>
      ) : (
        <>
          <section className="d-sum">
            <div className="d-owed">
              <p className="d-owed-label">Owed to {t.workers} workers</p>
              <p className="d-owed-num num">
                {sgd(t.confirmedOwed)}
                {t.pendingOwed > 0 && <span className="d-owed-upto"> to {sgd(total)}</span>}
              </p>
              <div className="d-range">
                <div className="d-range-conf" style={{ width: `${total ? (100 * t.confirmedOwed) / total : 0}%` }} />
                <div className="d-range-pend" style={{ width: `${total ? (100 * t.pendingOwed) / total : 0}%` }} />
              </div>
              <p className="d-range-key">
                <span className="k-conf" /> {sgd(t.confirmedOwed)} confirmed ({t.byStatus.underpaid} worker-months)
                <span className="k-pend" /> {sgd(t.pendingOwed)} waits for a human check ({t.byStatus.needs_check})
              </p>
            </div>
            <dl className="d-counts">
              <div>
                <dt>Underpaid</dt>
                <dd className="num">{t.byStatus.underpaid}</dd>
              </div>
              <div>
                <dt>Needs a human check</dt>
                <dd className="num">{t.byStatus.needs_check}</dd>
              </div>
              <div>
                <dt>Paid in full</dt>
                <dd className="num">{t.byStatus.paid_in_full}</dd>
              </div>
              <div>
                <dt>Paid late</dt>
                <dd className="num">{t.late}</dd>
              </div>
            </dl>
            {honest && (
              <div className="d-honest">
                <p className="d-honest-title">How the reader did on this sample</p>
                <p>
                  On this sample: <b className="num">{honest.within}</b> of <b className="num">{honest.total}</b> worker-months computed within S$1 of the true owed amount; <b className="num">{honest.sentToCheck}</b> sent to a human check; <b className="num">{honest.wrongNotFlagged}</b> wrong and not flagged.
                </p>
                <p className="d-fine">
                  True owed amount = the same rules engine applied to the true document values. {honest.wrongFlagged} wrong results were caught by the check. Measured from the recorded run without officer edits{honest.wrongRows.length ? `. Wrong and not flagged: ${honest.wrongRows.join(", ")}` : ""}.
                </p>
                <p className="d-fine">
                  Not an independent test: two rules that match payslip lines to the approval letter were written after a first look at this same sample. Before those rules the numbers were 24 within S$1, 21 sent to a check, 1 wrong and not flagged.
                </p>
              </div>
            )}
          </section>

          <section className="d-meta">
            <p>
              Source: <b>{sourceText(run, live)}</b>. {run && <>Run {new Date(run.date).toLocaleString("en-SG")}. Models: {modelText(run)}. {run.totals.calls} calls, {usd(run.totals.costUsd)}. {run.workersCovered} of {run.workersRequested} workers fully read{run.stoppedEarly ? ` (stopped early: ${run.stopReason})` : ""}.</>}
            </p>
            <p>{gateText(gate)} A worker-month with a critical field below the gate is never shown as paid in full.</p>
          </section>

          <section className="d-tools no-print">
            <div className="d-filters">
              {(["all", "underpaid", "needs_check", "paid_in_full"] as const).map((f) => (
                <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>
                  {f === "all" ? `All ${rows.length}` : `${STATUS_TEXT[f]} ${t.byStatus[f]}`}
                </button>
              ))}
            </div>
            <input className="d-search" placeholder="Find worker" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button className="d-btn d-btn-ghost" onClick={exportCsv}>
              Export CSV
            </button>
            <button className="d-btn d-btn-ghost" onClick={() => window.print()}>
              Print summary
            </button>
          </section>

          <div className="d-tablewrap">
            <table className="d-table">
              <thead>
                <tr>
                  <th onClick={() => setSortKey("workerId")}>Worker{arrow("workerId")}</th>
                  <th>Month</th>
                  <th className="r" onClick={() => setSortKey("requiredNet")}>Required{arrow("requiredNet")}</th>
                  <th className="r" onClick={() => setSortKey("paid")}>Paid{arrow("paid")}</th>
                  <th className="r" onClick={() => setSortKey("owed")}>Owed{arrow("owed")}</th>
                  <th className="r" onClick={() => setSortKey("lateDays")}>Late days{arrow("lateDays")}</th>
                  <th className="r" onClick={() => setSortKey("minConfidence")}>Confidence{arrow("minConfidence")}</th>
                  <th onClick={() => setSortKey("status")}>Status{arrow("status")}</th>
                  <th>What needs a human check</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <Row key={r.key} r={r} threshold={gate.threshold} onOpen={() => setOpen(r.key)} />
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Total, {shown.length} rows</td>
                  <td className="r num">{sgd(sumRows(shown).required)}</td>
                  <td className="r num">{sgd(sumRows(shown).paid)}</td>
                  <td className="r num">
                    {sgd(sumRows(shown).confirmedOwed)}
                    {sumRows(shown).pendingOwed > 0 && <div className="d-sub">+ {sgd(sumRows(shown).pendingOwed)} to check</div>}
                  </td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>

          <section className="d-limits">
            <h2>Limits</h2>
            <ul>
              <li>Readings come from a language model and can be wrong. The gate sends doubtful fields to a person; it does not make them right.</li>
              <li>Hours come from the time card totals. Unpaid absence is counted from time card rows with no time in. Public holidays are not read.</li>
              <li>With no bank message, the worker-month waits for a check: cash pay is not on any document.</li>
              <li>Some pay rules are not verified against MOM pages (public holiday, daily rate, absence cut). See the rule notes in each worker.</li>
              {isSample && <li>All workers, employers and documents here are fictional sample data.</li>}
            </ul>
          </section>
        </>
      )}

      {openRow && (
        <WorkerPanel
          row={openRow}
          gate={gate}
          edits={edits}
          sample={isSample}
          onEdit={(k, v) => setEdits((e) => ({ ...e, [k]: v }))}
          onReset={() =>
            setEdits((e) => {
              const ids = new Set(openRow.fields.map((f) => f.docId));
              return Object.fromEntries(Object.entries(e).filter(([k]) => !ids.has(k.split("|")[0])));
            })
          }
          onClose={() => setOpen(null)}
        />
      )}
    </main>
  );
}

function Row({ r, threshold, onOpen }: { r: CaseRow; threshold: number; onOpen: () => void }) {
  const edited = r.fields.some((f) => f.edited) || r.lines.some((l) => l.edited);
  return (
    <tr className={`st-${r.status}`} onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen()}>
      <td className="w">
        {r.workerId}
        {edited && <span className="d-edited">edited</span>}
      </td>
      <td>{monthLabel(r.month)}</td>
      <td className="r num">{sgd(r.requiredNet)}</td>
      <td className="r num">{sgd(r.paid)}</td>
      <td className="r num owed">{r.owed > 0 ? sgd(r.owed) : "0.00"}</td>
      <td className="r num">{r.lateDays || ""}</td>
      <td className={`r num ${r.minConfidence !== null && r.minConfidence < threshold ? "lowc" : ""}`}>{pct(r.minConfidence)}</td>
      <td>
        <span className={`d-status s-${r.status}`}>{STATUS_TEXT[r.status]}</span>
      </td>
      <td className="checks">{r.status === "needs_check" ? r.checks.slice(0, 2).join("; ") + (r.checks.length > 2 ? `; +${r.checks.length - 2} more` : "") : ""}</td>
    </tr>
  );
}

function sourceText(run: RunData | null, live: Live | null): string {
  if (run) return `${run.kind === "recorded" ? "Recorded run" : "Live run"}${run.sample ? ", sample data" : ", uploaded documents"}`;
  if (live) return "Live run, in progress";
  return "none";
}

function modelText(run: RunData | null): string {
  if (!run) return "n/a";
  const m = run.models;
  return `${m.primary} (typed documents), ${m.timecard} (time card), second reading ${m.second}, line classifier ${m.classify}`;
}
