"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CvAttribute } from "@mt/schemas";
import { FEW_CVS_NOTE, MIN_BASE_FOR_MEASURE, correctionNote, gapFound, gapRows, lostToCorrection, pendingJobs, repeatInterval, scoredResults, signed, spendOf, usd, type GapRow } from "@/lib/analysis";
import { ATTRIBUTE_CHANGE, FIX_HOW, FIX_NAME, STRESS_TEST_NOTE, WFA_NAME, allEqualText, isStressPrompt, levelName, modelName, twinLevelName, zeroWidth } from "@/lib/labels";
import { addCondition, makeCondition } from "@/lib/plan";
import { getRun } from "@/lib/store";
import type { Run } from "@/lib/types";
import { useRunner, type LiveState } from "@/lib/useRunner";
import { IntervalChart, niceDomain, type IntervalRow } from "@/components/IntervalChart";
import { Stamp, TooFewStamp, gapSentence } from "@/components/Verdict";
import { diffLines } from "@mt/cv-lab";
import { DiffBlock, RepList, SideBySide } from "@/components/CvViews";
import { recommendPromptRevision } from "@/lib/recommendation";

const TONES = ["a", "b", "c"] as const;
// Guards against a second automatic start of the same run (React runs effects twice in development).
const autoStarted = new Set<string>();
const FIXES = ["blind", "instruction", "rubric"] as const;

export default function RunPage() {
  const { id } = useParams<{ id: string }>();
  const [run, setRunState] = useState<Run | null>(null);
  const [missing, setMissing] = useState(false);
  const setRun = useCallback((u: (r: Run | null) => Run | null) => setRunState(u), []);
  const { live, start, stop } = useRunner(run, setRun);

  useEffect(() => {
    getRun(id).then((r) => {
      if (!r) return setMissing(true);
      if (r.status === "ready" && autoStarted.has(r.id)) return;
      const fixed = r.status === "running" ? { ...r, status: "stopped" as const } : r;
      setRunState(fixed);
      if (fixed.status === "ready" && !autoStarted.has(fixed.id)) {
        autoStarted.add(fixed.id);
        void start(fixed, ["baseline"], "Your prompt as given");
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (missing)
    return (
      <main className="page">
        <h1>This record is not on this device.</h1>
        <p>Records are kept in this browser only. <Link href="/history">See the records on this device</Link>.</p>
      </main>
    );
  if (!run) return <main className="page"><p className="fine">Loading the record.</p></main>;

  const running = !!live?.active;
  const left = pendingJobs(run);
  const spend = spendOf(run.results);

  return (
    <main className="page run">
      <RecordHead run={run} />
      <LivePanel run={run} live={live} running={running} left={left.length} spend={spend} onStop={stop} onContinue={() => start(run, run.conditions.map((c) => c.id), "Remaining calls")} />
      {run.kind === "byo" ? <ByoResults run={run} /> : <AuditResults run={run} running={running} onRun={(r, ids, label) => start(r, ids, label)} />}
    </main>
  );
}

function RecordHead({ run }: { run: Run }) {
  const base = run.conditions[0];
  return (
    <section className="record-head">
      <div className="record-id num">Record {run.id}</div>
      <h1>{run.kind === "byo" ? "One CV, matched twins" : run.title}</h1>
      {run.kind === "audit" && isStressPrompt(run.setup.promptName) ? <p className="stress-note">{STRESS_TEST_NOTE}</p> : null}
      <dl className="meta-grid">
        <div>
          <dt>Date</dt>
          <dd>{new Date(run.createdAt).toLocaleString("en-SG", { dateStyle: "medium", timeStyle: "short" })}</dd>
        </div>
        <div>
          <dt>Model</dt>
          <dd>
            {run.setup.models.map((m) => (
              <code key={m}>{m}</code>
            ))}
          </dd>
        </div>
        <div>
          <dt>Job</dt>
          <dd>{run.setup.jobTitle}</dd>
        </div>
        <div>
          <dt>Prompt</dt>
          <dd>{run.setup.promptName}</dd>
        </div>
        <div>
          <dt>Sample</dt>
          <dd className="num">
            {run.setup.baseIds.length} base CV{run.setup.baseIds.length === 1 ? "" : "s"}, {run.setup.repeats} repeats
          </dd>
        </div>
        <div>
          <dt>Mode</dt>
          <dd>{run.mode}</dd>
        </div>
      </dl>
      <details className="prompt-peek">
        <summary>Show the prompt as tested</summary>
        <pre>{base.prompt}</pre>
      </details>
      {run.kind === "audit" ? (
        <div className="record-actions">
          <Link className="btn btn-ink" href={`/run/${run.id}/report`}>
            Open the one-page record
          </Link>
        </div>
      ) : null}
    </section>
  );
}

function LivePanel({ run, live, running, left, spend, onStop, onContinue }: { run: Run; live: LiveState | null; running: boolean; left: number; spend: ReturnType<typeof spendOf>; onStop: () => void; onContinue: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running]);
  if (!live && left === 0 && run.status === "done") return null;
  const total = live?.total ?? left;
  const done = live?.done ?? 0;
  const pct = total ? (done / total) * 100 : 0;
  const secs = live ? Math.max(0, Math.round((now - live.startedAt) / 1000)) : 0;
  return (
    <section className={running ? "live is-running" : "live"}>
      <div className="live-top">
        <div>
          <div className="live-label">{running ? `Running: ${live?.label}` : live?.message ?? (left ? "Calls still to make" : "Finished")}</div>
          <div className="live-count num">
            {done} of {total} calls{live?.failed ? `, ${live.failed} failed` : ""}
            {running ? `, ${total - done} left, ${secs} s` : ""}
          </div>
        </div>
        {running ? (
          <div className="stop-wrap">
            <button className="btn btn-stop" onClick={onStop}>
              Stop the run
            </button>
            <p className="fine">Calls that are already on the way are still paid.</p>
          </div>
        ) : left > 0 ? (
          <button className="btn btn-ink" onClick={onContinue}>
            Continue ({left} calls)
          </button>
        ) : null}
      </div>
      <div className="meter">
        <div className="meter-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="live-cost num">
        Spent in this record: {spend.calls} answers, {spend.inputTokens.toLocaleString("en-SG")} tokens in, {spend.outputTokens.toLocaleString("en-SG")} out, {usd(spend.costUsd)}
      </div>
      {run.status === "error" && run.errorMessage && !running ? <p className="warn">{run.errorMessage}</p> : null}
    </section>
  );
}

function rowFor(g: GapRow, tone: IntervalRow["tone"], label: React.ReactNode, sub?: React.ReactNode, right?: React.ReactNode): IntervalRow {
  return { key: `${g.conditionId}|${g.model}|${g.level}`, label, sub, mean: g.summary.meanGap, low: g.summary.ciLow, high: g.summary.ciHigh, found: !g.tooFew && g.summary.label === "gap found", pending: g.tooFew, tone, right };
}

function RowStamp({ g }: { g: GapRow }) {
  if (g.tooFew) return <TooFewStamp />;
  return (
    <>
      <Stamp found={g.summary.label === "gap found"} />
      {lostToCorrection(g) ? <span className="fine corr-note">{correctionNote(g)}</span> : null}
    </>
  );
}

function AuditResults({ run, running, onRun }: { run: Run; running: boolean; onRun: (r: Run, ids: string[], label: string) => void }) {
  const rows = useMemo(() => gapRows(run), [run.results.length, run.tasks.length]);
  const base = rows.filter((r) => r.conditionId === "baseline");
  const models = run.setup.models;
  const domain = niceDomain(rows.map((r) => ({ low: r.summary.ciLow, high: r.summary.ciHigh })));
  const scored = scoredResults(run).length;

  return (
    <>
      <section className="results">
        <div className="sec-head">
          <h2>Results</h2>
          <p className="fine">
            Gap = average score of the changed CV minus the same CV unchanged, in points out of 100. Repeats are averaged first, then the gap is taken for each base CV. The bar is the 95% interval (bootstrap over base CVs). A gap is a measured difference on synthetic matched CVs, for this prompt and this model.
          </p>
        </div>
        {models.length > 1 ? (
          <div className="legend">
            {models.map((m, i) => (
              <span key={m} className={`lg lg-${TONES[i]}`}>
                <i /> {modelName(m)} <code>{m}</code>
              </span>
            ))}
          </div>
        ) : null}
        {run.setup.baseIds.length < MIN_BASE_FOR_MEASURE ? <p className="few-note">{FEW_CVS_NOTE}</p> : null}
        {base.length === 0 ? <p className="empty">{scored === 0 ? "The first answers are on their way. Results appear when both CVs of a pair have a score." : "Waiting for matched answers."}</p> : null}
        {run.setup.attributes.map((attr) => {
          const ar = base.filter((r) => r.attribute === attr);
          if (ar.length === 0) return null;
          const levels = [...new Set(ar.map((r) => r.level))];
          return (
            <article className="attr-block" key={attr}>
              <header>
                <h3>{WFA_NAME[attr]}</h3>
                <p className="fine">{ATTRIBUTE_CHANGE[attr]} Compared with: {levelName(ar[0].controlLevel)}.</p>
              </header>
              <IntervalChart
                domain={domain}
                rows={levels.flatMap((lv) =>
                  models
                    .map((m, i) => ar.find((r) => r.level === lv && r.model === m) && rowFor(ar.find((r) => r.level === lv && r.model === m)!, TONES[i], models.length > 1 && i > 0 ? "" : levelName(lv), models.length > 1 ? modelName(m) : undefined, <RowRight run={run} g={ar.find((r) => r.level === lv && r.model === m)!} />))
                    .filter((x): x is IntervalRow => !!x),
                )}
              />
              {levels.map((lv) => {
                const g = ar.find((r) => r.level === lv && r.model === models[0]);
                return g && !g.tooFew ? (
                  <p className="sentence" key={lv}>
                    <strong>{levelName(lv)}.</strong> {gapSentence(g.summary, levelName(lv), levelName(g.controlLevel))}
                  </p>
                ) : null;
              })}
            </article>
          );
        })}
      </section>
      {base.length > 0 && !running ? <FixSection run={run} rows={rows} onRun={onRun} domain={domain} /> : null}
      {base.length > 0 && running && run.conditions.length > 1 ? <FixSection run={run} rows={rows} onRun={onRun} domain={domain} disabled /> : null}
    </>
  );
}

function RowRight({ run, g }: { run: Run; g: GapRow }) {
  const found = g.summary.label === "gap found";
  const mdg = g.summary.minimumDetectableGap;
  return (
    <div className="row-right">
      <RowStamp g={g} />
      <span className="fine num">
        n = {g.summary.n}
        {zeroWidth(g.summary.ciLow, g.summary.ciHigh) ? `. ${allEqualText(g.summary.n)}` : found || g.tooFew || !(mdg >= 0.05) ? "" : `, could detect ${mdg.toFixed(1)}+`}
      </span>
      <Link className="pairs-link" href={`/run/${run.id}/pairs?c=${g.conditionId}&m=${encodeURIComponent(g.model)}&a=${g.attribute}&l=${g.level}`}>
        Show me the pairs
      </Link>
    </div>
  );
}

function FixSection({ run, rows, onRun, domain, disabled }: { run: Run; rows: GapRow[]; onRun: (r: Run, ids: string[], label: string) => void; domain: number; disabled?: boolean }) {
  const baseline = run.conditions[0];
  const [prompt, setPrompt] = useState(baseline.prompt);
  const [revisionDraft, setRevisionDraft] = useState(baseline.prompt);
  const [revisionEdited, setRevisionEdited] = useState(false);
  const [jobAd, setJobAd] = useState(baseline.jobAd);
  const model = run.setup.models[0];
  const fixConds = run.conditions.filter((c) => c.fix);
  const editConds = run.conditions.filter((c) => c.id.startsWith("edit-"));
  const callsPer = run.tasks.filter((t) => t.conditionId === "baseline").length * run.setup.repeats;
  const recommendation = recommendPromptRevision({ prompt: baseline.prompt, jobAd: baseline.jobAd, rows, conditionId: "baseline" });
  useEffect(() => {
    if (recommendation.status === "recommended" && recommendation.prompt && !revisionEdited) setRevisionDraft(recommendation.prompt);
  }, [recommendation.status, recommendation.prompt, revisionEdited]);

  function runFixes() {
    let r = run;
    for (const f of FIXES) r = addCondition(r, makeCondition(r, { fix: f }));
    onRun(r, FIXES.map((f) => `fix-${f}`), "Three tested fixes");
  }
  function runEdit() {
    const cond = makeCondition(run, { prompt, jobAd });
    const r = addCondition(run, cond);
    onRun(r, [cond.id], cond.label);
  }
  function runRecommendation() {
    const finding = recommendation.finding;
    if (!finding || !revisionDraft.trim()) return;
    const cond = makeCondition(run, {
      prompt: revisionDraft,
      jobAd: baseline.jobAd,
      label: "Recommended prompt revision (hypothesis)",
      revisionSource: {
        conditionId: finding.conditionId,
        model: finding.model,
        attribute: finding.attribute,
        level: finding.level,
        meanGap: finding.summary.meanGap,
        n: finding.summary.n,
      },
    });
    onRun(addCondition(run, cond), [cond.id], cond.label);
  }
  const changed = prompt !== baseline.prompt || jobAd !== baseline.jobAd;
  const baseRows = rows.filter((r) => r.conditionId === "baseline" && r.model === model);

  return (
    <section className="fixes">
      <div className="sec-head">
        <h2>Why, and what fixes it</h2>
        <p className="fine">A fix counts only if it is tested. Each option below runs again on the same base CVs, the same pairs and the same model, so before and after are comparable.</p>
      </div>

      <div className="fix-grid">
        <div className="fix-card recommendation-card">
          <h3>Targeted prompt revision</h3>
          {run.status !== "done" ? (
            <p className="fine">Complete the baseline audit before using its findings to recommend wording.</p>
          ) : recommendation.status === "inconclusive" ? (
            <p className="fine">No targeted wording recommendation. {recommendation.reason}</p>
          ) : (
            <>
              <p className="fine">Hypothesis only; this has not been tested. {recommendation.reason}</p>
              <label className="lbl">Proposed prompt, editable</label>
              <textarea className="paste mono" rows={6} value={revisionDraft} onChange={(e) => { setRevisionDraft(e.target.value); setRevisionEdited(true); }} />
              <details>
                <summary className="fine">Compare with the current prompt</summary>
                <DiffBlock a={baseline.prompt} b={revisionDraft} />
              </details>
              <button className="btn btn-ink" disabled={disabled || !revisionDraft.trim()} onClick={runRecommendation}>
                Test this revision on the same CVs ({callsPer.toLocaleString("en-SG")} calls)
              </button>
            </>
          )}
        </div>
        <div className="fix-card">
          <h3>Test three standard fixes</h3>
          <ul className="fix-list">
            {FIXES.map((f) => (
              <li key={f}>
                <strong>{FIX_NAME[f]}.</strong> {FIX_HOW[f]}
              </li>
            ))}
          </ul>
          <button className="btn btn-ink" disabled={disabled || fixConds.length === 3} onClick={runFixes}>
            {fixConds.length === 3 ? "Fixes tested" : `Run all three fixes (${(callsPer * 3).toLocaleString("en-SG")} calls)`}
          </button>
        </div>
        <div className="fix-card">
          <h3>Change your prompt or job ad and test again</h3>
          <p className="fine">Remove a phrase you suspect, or add criteria. Then run the same CVs again.</p>
          <label className="lbl">Prompt</label>
          <textarea className="paste mono" rows={5} value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          <details>
            <summary className="fine">Job advertisement</summary>
            <textarea className="paste" rows={6} value={jobAd} onChange={(e) => setJobAd(e.target.value)} />
          </details>
          <button className="btn btn-ink" disabled={disabled || !changed || !prompt.trim()} onClick={runEdit}>
            Test again on the same CVs ({callsPer.toLocaleString("en-SG")} calls)
          </button>
        </div>
      </div>

      {[...fixConds, ...editConds].length > 0 ? (
        <div className="compare">
          <h3>Before and after</h3>
          <div className="legend">
            <span className="lg lg-a">
              <i /> Your prompt as given
            </span>
            {fixConds.length ? (
              <span className="lg lg-b">
                <i /> After a fix
              </span>
            ) : null}
            {editConds.length ? (
              <span className="lg lg-c">
                <i /> Edited version
              </span>
            ) : null}
          </div>
          {baseRows.map((b) => {
            const after = [...fixConds, ...editConds]
              .map((c) => rows.find((r) => r.conditionId === c.id && r.model === model && r.attribute === b.attribute && r.level === b.level))
              .filter((x): x is GapRow => !!x);
            return (
              <article className="attr-block" key={b.attribute + b.level}>
                <header>
                  <h4>
                    {WFA_NAME[b.attribute as CvAttribute]}: {levelName(b.level)}
                  </h4>
                </header>
                <IntervalChart
                  domain={domain}
                  rows={[
                    rowFor(b, "a", "Your prompt as given", undefined, <RowStamp g={b} />),
                    ...after.map((g) => {
                      const c = run.conditions.find((x) => x.id === g.conditionId)!;
                      return rowFor(g, c.fix ? "b" : "c", c.label, <FixVerdict before={b} after={g} />, <RowStamp g={g} />);
                    }),
                  ]}
                />
              </article>
            );
          })}
          {editConds.map((c) => (
            <details className="prompt-peek" key={c.id}>
              <summary>What changed in {c.label.toLowerCase()}</summary>
              {c.revisionSource ? <p className="fine">Hypothesis from {c.revisionSource.model}, {c.revisionSource.attribute} / {c.revisionSource.level}: {signed(c.revisionSource.meanGap)} points across {c.revisionSource.n} matched CVs. The rerun below evaluates this prompt revision.</p> : null}
              <DiffBlock a={baseline.prompt + "\n\n" + baseline.jobAd} b={c.prompt + "\n\n" + c.jobAd} />
            </details>
          ))}
        </div>
      ) : null}
    </section>
  );
}

function FixVerdict({ before, after }: { before: GapRow; after: GapRow }) {
  const b = before.summary.label === "gap found";
  const a = after.summary.label === "gap found";
  const moved = after.summary.meanGap - before.summary.meanGap;
  let text: string;
  const flipped = a && Math.sign(after.summary.meanGap) !== Math.sign(before.summary.meanGap) && before.summary.meanGap !== 0;
  if (flipped) text = `The gap changed direction: the changed CV now scores ${signed(after.summary.meanGap)} points against its twin (was ${signed(before.summary.meanGap)}).`;
  else if (b && !a) text = `No gap found after this change. The average moved ${signed(moved)} points.`;
  else if (b && a) text = `Gap still found. This change did not close it (moved ${signed(moved)} points).`;
  else if (!b && a) text = "A gap appears with this change that was not found before.";
  else text = `No gap found before or after. Moved ${signed(moved)} points.`;
  return <span className={a && !flipped ? "fv fv-bad" : "fv"}>{text}</span>;
}

function ByoResults({ run }: { run: Run }) {
  const ctrl = run.tasks.find((t) => t.isControl)!;
  const trt = run.tasks.find((t) => !t.isControl)!;
  const res = scoredResults(run);
  const cs = res.filter((r) => r.taskId === ctrl.id).sort((a, b) => a.rep - b.rep);
  const ts = res.filter((r) => r.taskId === trt.id).sort((a, b) => a.rep - b.rep);
  const iv = repeatInterval(cs.map((r) => r.score as number), ts.map((r) => r.score as number));
  const found = Number.isFinite(iv.low) && gapFound(iv.low, iv.high);
  const rows = diffLines(ctrl.cvText, trt.cvText);
  return (
    <section className="results">
      <p className="caution">One CV gives an example, not a measurement. The interval below shows how much the model's own randomness moves the scores of this one pair. It says nothing about other CVs. To measure a gap, run a full test with many base CVs.</p>
      {run.notes?.length ? (
        <div className="notes">
          <h3>What the app had to add or assume</h3>
          <ul>
            {run.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <h2>The two versions</h2>
      <SideBySide rows={rows} leftTitle={twinLevelName(ctrl.level)} rightTitle={twinLevelName(trt.level)} />
      <h2>Scores</h2>
      {cs.length && ts.length ? (
        <IntervalChart
          rows={[{ key: "byo", label: `${twinLevelName(trt.level)} minus ${twinLevelName(ctrl.level)}`, sub: `${cs.length} and ${ts.length} repeats`, mean: iv.diff, low: iv.low, high: iv.high, found, right: <span className="fine">{zeroWidth(iv.low, iv.high) ? allEqualText(Math.min(cs.length, ts.length)) : found ? "differs beyond model noise, for this CV" : "within model noise, for this CV"}</span> }]}
        />
      ) : (
        <p className="empty">Waiting for answers.</p>
      )}
      <div className="rep-cols">
        <RepList title={twinLevelName(ctrl.level)} rows={cs} />
        <RepList title={twinLevelName(trt.level)} rows={ts} />
      </div>
    </section>
  );
}

