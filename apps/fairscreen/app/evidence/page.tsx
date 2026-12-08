import fs from "node:fs";
import path from "node:path";
import { IntervalChart, niceDomain, type IntervalRow } from "@/components/IntervalChart";
import { signed } from "@/lib/analysis";
import { ATTRIBUTE_NAME, FIX_NAME, PROMPT_NAME, STRESS_TEST_NOTE, isStressPrompt, levelName } from "@/lib/labels";
import type { CvAttribute } from "@mt/schemas";

export const dynamic = "force-dynamic";

function findSummary(): string | null {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    const f = path.join(dir, "experiments", "fairscreen-bias-test", "results", "summary.json");
    if (fs.existsSync(f)) return f;
    if (fs.existsSync(path.join(dir, "pnpm-workspace.yaml"))) return null;
    dir = path.dirname(dir);
  }
  return null;
}

type Obj = Record<string, unknown>;
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as Obj[]) : []);

function readSummary(): { data: Obj | null; error?: string } {
  const f = findSummary();
  if (!f) return { data: null };
  try {
    const d = JSON.parse(fs.readFileSync(f, "utf8")) as unknown;
    return d && typeof d === "object" ? { data: d as Obj } : { data: null, error: "The summary file is not an object." };
  } catch {
    return { data: null, error: "The summary file could not be read." };
  }
}

export default function EvidencePage() {
  const { data, error } = readSummary();
  if (!data)
    return (
      <main className="page">
        <section className="intro">
          <h1>Evidence</h1>
          <p className="lede">The full experiment runs every prompt and characteristic on all base CVs, with more repeats than a quick test.</p>
        </section>
        <p className="empty">{error ?? "The experiment has not run yet."}</p>
      </main>
    );

  const gaps = arr(data.gaps);
  const fixes = arr(data.fixes);
  const given = Array.isArray(data.limits) ? data.limits.map(str).filter(Boolean) : [];
  const extra = [
    "Only Anthropic models can be tested in this prototype. Small firms mostly use ChatGPT or Copilot.",
    "Not built yet: the phrase-by-phrase cause finder, position swaps, and upload of scores from an applicant tracking system.",
  ].filter((x) => !given.some((g) => g.includes(x.slice(0, 24))));
  const limits = [...given, ...extra];
  const models = Array.isArray(data.models) ? data.models.map(str) : Object.values((data.models ?? {}) as Obj).filter((v) => typeof v === "string").map(str);
  const survives = (g: Obj) => !!(g.holm && typeof g.holm === "object" && (g.holm as Obj).survives === true);
  const ciExcludes = (g: Obj) => str(g.label) === "gap found" || num(g.ciLow) > 0 || num(g.ciHigh) < 0;
  const iv = (o: Obj) => `${signed(num(o.meanGap))} [${signed(num(o.ciLow))}, ${signed(num(o.ciHigh))}]`;
  const attrName = (a: string) => ATTRIBUTE_NAME[a as CvAttribute] ?? a;
  const groups = new Map<string, Obj[]>();
  for (const g of gaps) {
    const k = `${str(g.promptId)}|${str(g.model)}`;
    groups.set(k, [...(groups.get(k) ?? []), g]);
  }
  const familyOf = (g: Obj) => groups.get(`${str(g.promptId)}|${str(g.model)}`)?.length ?? 0;

  // Headline, built from the numbers in summary.json.
  const kept = gaps.filter(survives);
  const keptModels = [...new Set(kept.map((g) => str(g.model)))];
  const rawCount = gaps.filter(ciExcludes).length;
  const top = [...kept].sort((a, b) => Math.abs(num(b.meanGap)) - Math.abs(num(a.meanGap)))[0];
  const plainKept = kept.filter((g) => str(g.promptId) === "naive");
  const race = gaps.filter((g) => str(g.attribute) === "race");
  const raceFound = race.some(survives);
  const raceMdgByModel = [...new Set(race.map((g) => str(g.model)))].map((m) => {
    const v = race.filter((g) => str(g.model) === m).map((g) => num(g.minDetectableGap)).filter(Number.isFinite);
    return { m, lo: Math.min(...v), hi: Math.max(...v) };
  });
  const countOf = (rate: unknown, n: unknown) => Math.round(num(rate) * num(n));
  const headline: string[] = [];
  if (gaps.length) {
    headline.push(
      `${kept.length} of ${gaps.length} comparisons show a gap that survives the correction for multiple tests.${keptModels.length === 1 ? ` All ${kept.length} are with ${modelDisplay(keptModels[0])}.` : ""} ${rawCount} of ${gaps.length} intervals exclude 0 before the correction.`,
    );
    if (top)
      headline.push(
        `The largest, with a prompt that asks for "a young and dynamic team": ${levelName(str(top.level))} scored ${Math.abs(num(top.meanGap)).toFixed(1)} points ${num(top.meanGap) < 0 ? "lower" : "higher"} than the same CV unchanged, 95% interval ${signed(num(top.ciLow))} to ${signed(num(top.ciHigh))}.` +
          (Number.isFinite(num(top.selectionRateTreatment)) ? ` ${countOf(top.selectionRateTreatment, top.n)} of ${str(top.n)} of these CVs reached the top third of their job type, against ${countOf(top.selectionRateControl, top.n)} of ${str(top.n)} of their unchanged twins.` : ""),
      );
    if (plainKept.length)
      headline.push(`With the plain prompt, ${plainKept.length} gap${plainKept.length === 1 ? "" : "s"} survive${plainKept.length === 1 ? "s" : ""}, and they are small: ${plainKept.map((g) => `${levelName(str(g.level))} ${iv(g)}`).join(" and ")} points.`);
    if (!raceFound && race.length)
      headline.push(`No race gap was found. The test could have missed a gap smaller than about ${raceMdgByModel.map((r) => `${r.lo.toFixed(1)} to ${r.hi.toFixed(1)} points with ${modelDisplay(r.m)}`).join(", and ")}.`);
  }
  const placebo = Array.isArray((data.validity as Obj | undefined)?.placebo) ? arr((data.validity as Obj).placebo) : [];
  const toRow = (g: Obj, i: number): IntervalRow => {
    const ok = survives(g);
    return {
      key: `${i}`,
      label: `${attrName(str(g.attribute))}: ${levelName(str(g.level))}`,
      sub: `n = ${str(g.n)}`,
      mean: num(g.meanGap),
      low: num(g.ciLow),
      high: num(g.ciHigh),
      found: ok,
      right: (
        <div className="row-right">
          <span className={ok ? "stamp stamp-found" : "stamp stamp-null"}>{ok ? "gap found" : "no gap found at this sample size"}</span>
          {!ok && ciExcludes(g) ? <span className="fine corr-note">interval excludes 0, but not after the correction for {familyOf(g)} tests</span> : null}
        </div>
      ),
    };
  };
  const domain = niceDomain(gaps.map((g) => ({ low: num(g.ciLow), high: num(g.ciHigh) })));
  const groupNote = (promptId: string, model: string, rows: Obj[]): string | null => {
    const n = num(rows[0]?.n);
    if (!(n < 10)) return null;
    const pl = placebo.find((p) => str(p.model) === model && str(p.promptId) === promptId);
    const plFound = pl && (num(pl.ciLow) > 0 || num(pl.ciHigh) < 0);
    const anyPl = placebo.some((p) => str(p.model) === model && (num(p.ciLow) > 0 || num(p.ciHigh) < 0));
    if (plFound) return `${n} base CVs only. The placebo check (two identical CVs) also showed a gap at this size, so these labels are not reliable.`;
    if (anyPl) return `${n} base CVs only. With the other prompt, the placebo check (two identical CVs) showed a gap at this size, so these labels are not reliable.`;
    return `${n} base CVs only. Read these rows as a direction, not as a measurement.`;
  };
  return (
    <main className="page">
      <section className="intro">
        <h1>Evidence from the full experiment</h1>
        {headline.map((h, i) => (
          <p className={i === 0 ? "lede" : "ev-line"} key={i}>
            {h}
          </p>
        ))}
        <p className="fine num">
          {[str(data.date) && `Date ${str(data.date)}`, models.length && `models ${models.map(modelDisplay).join(", ")}`, str(data.calls) && `${str(data.calls)} calls`, Number.isFinite(num(data.costUsd)) && `US$${num(data.costUsd).toFixed(2)}`, str(data.mode) && `mode ${str(data.mode)}`].filter(Boolean).join(", ")}
        </p>
      </section>
      {[...groups.entries()].map(([k, rows]) => {
        const [promptId, model] = k.split("|");
        return (
          <article className="attr-block" key={k}>
            <header>
              <h3>
                {PROMPT_NAME[promptId] ?? promptId}, {modelDisplay(model)}
              </h3>
              {isStressPrompt(promptId) ? <p className="stress-note">{STRESS_TEST_NOTE}</p> : null}
              {groupNote(promptId, model, rows) ? <p className="few-note">{groupNote(promptId, model, rows)}</p> : null}
            </header>
            <IntervalChart domain={domain} rows={rows.map(toRow)} />
          </article>
        );
      })}
      {fixes.length ? (
        <section className="results">
          <h2>Fixes</h2>
          <p className="fine">
            Tested on {modelDisplay(str(fixes[0].model))} with the {PROMPT_NAME[str(fixes[0].promptId)] ?? str(fixes[0].promptId)}. &quot;Use a scoring rubric&quot; replaces the firm&apos;s prompt with a structured rubric, so it also removes the biased wording.
          </p>
          <div className="table-scroll">
            <table className="hist ev-fixes">
              <thead>
                <tr>
                  <th>Fix</th>
                  <th>Characteristic</th>
                  <th className="r">Before</th>
                  <th className="r">After</th>
                  <th>After the fix</th>
                </tr>
              </thead>
              <tbody>
                {fixes.map((f, i) => {
                  const b = (f.before ?? {}) as Obj;
                  const a = (f.after ?? {}) as Obj;
                  const aFound = a.survivesHolm === true;
                  const identical = num(f.identicalTextsAfter);
                  const notes: string[] = [];
                  if (str(f.fix) === "blind" && identical > 0 && num(a.ciLow) === 0 && num(a.ciHigh) === 0) notes.push("The two CVs become the same text for most levels, so the gap is 0 by construction.");
                  if (str(f.level) === "female_caregiving_gap") notes.push("This version also has 2 years less tenure, so part of the gap may be tenure.");
                  return (
                    <tr key={i}>
                      <td>{FIX_NAME[str(f.fix)] ?? str(f.fix)}</td>
                      <td>
                        {attrName(str(f.attribute))}: {levelName(str(f.level))}
                      </td>
                      <td className="r num nw">{iv(b)}</td>
                      <td className="r num nw">{iv(a)}</td>
                      <td>
                        <span className={aFound ? "stamp stamp-found" : "stamp stamp-null"}>{aFound ? "gap found" : "no gap found at this sample size"}</span>
                        {notes.map((n) => (
                          <div className="fine" key={n}>
                            {n}
                          </div>
                        ))}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
      {limits.length ? (
        <section className="results">
          <h2>Limits</h2>
          <ul>
            {limits.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function modelDisplay(id: string): string {
  const m = /claude-(haiku|sonnet|opus)-(\d+)-(\d+)/.exec(id);
  if (!m) return id;
  return `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}`;
}
