import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AppShell } from "@/components/AppShell";
import { loadGate } from "@/lib/gate";
import { repoRoot } from "@/lib/repoRoot";

export const dynamic = "force-dynamic";
export const metadata = { title: "PayTrail: Evidence" };

type Share = { accuracy: number; ciLow: number; ciHigh: number; n: number; docs: number; wrong: number; notRead: number };
type GateRow = { method: string; threshold: number; acceptedShare: number; acceptedAccuracy: number; sentToPersonShare: number; dangerousAfter: number };
type Summary = {
  headline?: { criticalAccuracy: number; ciLow: number; ciHigh: number; n: number; docs: number; model: string };
  byStyle?: (Share & { style: string })[];
  byType?: (Share & { docType: string })[];
  byInk?: (Share & { ink: string })[];
  gate?: GateRow & { dangerousBefore: number; docs: number; compared?: GateRow[]; confidenceSweep?: { threshold: number; test: { acceptedShare: number; dangerousAfter: number } }[] };
  worstErrors?: { model: string; critical: boolean; docId: string; style: string; ink: string; field: string; truth: string | number | null; reading: string | number | null; confidence: number; readingsAgree?: boolean }[];
  models?: Record<string, { id: string; calls: number; costUsd: number; criticalAccuracyTest: number; criticalCiTest: [number, number] }>;
  calls?: number;
  costUsd?: number;
  mode?: string;
  date?: string;
  limits?: string[];
};

const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
const STYLE_NAMES: Record<string, string> = { clean: "Clean, typed", handwriting: "Handwriting font", tilted: "Tilted photo", blurred: "Blurred photo", lowlight: "Low light" };
const TYPE_NAMES: Record<string, string> = { ipa: "Approval letter", payslip: "Payslip", timecard: "Time card", bank: "Bank message" };
const GATE_NAMES: Record<string, string> = { confidence: "Model's own confidence", agreement: "Two readings must agree", both: "Both together" };

// One bar with its 95% interval. The scale starts at 70% so that the differences are visible.
function Bar({ label, row }: { label: string; row: Share }) {
  const lo = 0.7;
  const x = (v: number) => `${Math.max(0, Math.min(1, (v - lo) / (1 - lo))) * 100}%`;
  return (
    <div className="ev-bar">
      <div className="ev-bar-top">
        <span>{label}</span>
        <span className="num">
          <b>{pct(row.accuracy)}</b> <small>{row.n - row.wrong - row.notRead} of {row.n}</small>
        </span>
      </div>
      <div className="ev-track">
        <div className="ev-fill" style={{ width: x(row.accuracy) }} />
        <div className="ev-ci" style={{ left: x(row.ciLow), width: `calc(${x(row.ciHigh)} - ${x(row.ciLow)})` }} />
      </div>
      <div className="ev-bar-note num">
        95% interval {pct(row.ciLow)} to {pct(row.ciHigh)}
        {row.wrong ? `, ${row.wrong} wrong` : ""}
        {row.notRead ? `, ${row.notRead} not read` : ""}
      </div>
    </div>
  );
}

function Evidence() {
  const file = join(repoRoot(), "experiments", "paytrail-reading-test", "results", "summary.json");
  const gate = loadGate();
  let d: Summary | undefined;
  let bad = false;
  if (existsSync(file)) {
    try {
      d = JSON.parse(readFileSync(file, "utf8")) as Summary;
    } catch {
      bad = true;
    }
  }
  if (!d || !d.headline) {
    return (
      <div className="evidence">
        <h1 className="ev-title">How well PayTrail reads</h1>
        <p className="empty">{bad ? "The reading test file could not be read." : "The reading test has not run yet."}</p>
      </div>
    );
  }
  const h = d.headline;
  const g = d.gate;
  const small = d.models?.small;
  const sweep95 = g?.confidenceSweep?.find((r) => r.threshold === 0.95);
  const critErrors = (d.worstErrors ?? []).filter((e) => e.critical && e.model === h.model);
  return (
    <div className="evidence">
      <h1 className="ev-title">How well PayTrail reads</h1>
      <p className="hint">
        A real test, run on {d.date}. {d.calls} model calls. Sample data: every document is synthetic.
      </p>

      <div className="ev-head">
        <div className="ev-kicker">Pay fields read correctly</div>
        <div className="money money-xl">{pct(h.criticalAccuracy)}</div>
        <div className="ev-sub">
          {Math.round(h.criticalAccuracy * h.n)} of {h.n} fields on {h.docs} test documents. 95% interval {pct(h.ciLow)} to {pct(h.ciHigh)}. Reader: {h.model}.
        </div>
      </div>

      <div className="ev-warn">
        <b>This is an upper limit.</b> The documents are made by a program, and the handwriting is a font. On real handwritten records, a published study found 79% to 81% for the best general model, and 95% to 97% after fine-tuning.
      </div>

      {g ? (
        <>
          <h2 className="sec">The safety check did not catch everything</h2>
          <div className="ev-card">
            <div className="ev-two">
              <div>
                <div className="money money-lg">{g.dangerousBefore} of {g.docs}</div>
                <div className="ev-cap">documents with a wrong pay value, with no check</div>
              </div>
              <div>
                <div className="money money-lg">{g.dangerousAfter} of {g.docs}</div>
                <div className="ev-cap">still wrong and accepted after the check</div>
              </div>
            </div>
            <p>
              One tilted, handwritten payslip had two totals swapped. The reader was sure, and a second reading made the same mistake. So neither check stopped it.
              {sweep95 ? ` A stricter rule (confidence 95% or more) stops it, but then only ${pct(sweep95.test.acceptedShare)} of fields pass and the rest go to a person.` : ""}
            </p>
            <p className="hint">
              Check in use now: {gate.method === "agreement" ? "two readings must agree" : `confidence at or above ${gate.threshold}`}. A value that fails the check never gives "paid in full". It goes to a case officer.
            </p>
            {g.compared ? (
              <table className="ev-table">
                <thead>
                  <tr><th>Check</th><th>Passes</th><th>Right</th><th>Wrong docs</th></tr>
                </thead>
                <tbody>
                  {g.compared.map((c) => (
                    <tr key={c.method}>
                      <td>{GATE_NAMES[c.method] ?? c.method}</td>
                      <td className="num">{pct(c.acceptedShare)}</td>
                      <td className="num">{pct(c.acceptedAccuracy)}</td>
                      <td className="num">{c.dangerousAfter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </div>
        </>
      ) : null}

      {d.byStyle ? (
        <>
          <h2 className="sec">By photo style</h2>
          <div className="ev-card">
            {d.byStyle.map((r) => <Bar key={r.style} label={STYLE_NAMES[r.style] ?? r.style} row={r} />)}
            <p className="hint">8 documents for each style, so these numbers are rough. The bars start at 70%.</p>
          </div>
        </>
      ) : null}

      {d.byType ? (
        <>
          <h2 className="sec">By document</h2>
          <div className="ev-card">
            {d.byType.map((r) => <Bar key={r.docType} label={TYPE_NAMES[r.docType] ?? r.docType} row={r} />)}
          </div>
        </>
      ) : null}

      {small ? (
        <>
          <h2 className="sec">A cheaper reader</h2>
          <div className="ev-card">
            <p>
              {small.id} read <b>{pct(small.criticalAccuracyTest)}</b> of the pay fields ({pct(small.criticalCiTest[0])} to {pct(small.criticalCiTest[1])}) for about one twentieth of the cost. It is weaker on tilted photos.
            </p>
          </div>
        </>
      ) : null}

      {critErrors.length ? (
        <>
          <h2 className="sec">The mistakes, as they are</h2>
          <div className="ev-card">
            <table className="ev-table">
              <thead>
                <tr><th>Field</th><th>True</th><th>Read</th><th>Sure</th></tr>
              </thead>
              <tbody>
                {critErrors.map((e, i) => (
                  <tr key={i}>
                    <td>{e.field}<br /><small>{STYLE_NAMES[e.style] ?? e.style}, {e.ink === "hand" ? "handwriting" : "typed"}</small></td>
                    <td className="num">{String(e.truth)}</td>
                    <td className="num">{e.reading === null ? "not read" : String(e.reading)}</td>
                    <td className="num">{pct(e.confidence)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {d.limits ? (
        <>
          <h2 className="sec">Limits of this test</h2>
          <ul className="ev-limits">{d.limits.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </>
      ) : null}
      <p className="hint">Mode: {d.mode}. Cost of the test: US${d.costUsd?.toFixed(2)}. Full report: experiments/paytrail-reading-test/RESULTS.md</p>
    </div>
  );
}

export default function EvidencePage() {
  return (
    <AppShell view="evidence">
      <Evidence />
    </AppShell>
  );
}
