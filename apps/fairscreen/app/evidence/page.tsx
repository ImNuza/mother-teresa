import fs from "node:fs";
import path from "node:path";
import { IntervalChart, niceDomain, type IntervalRow } from "@/components/IntervalChart";
import { levelName, modelName } from "@/lib/labels";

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

  const headline = data.headline && typeof data.headline === "object" ? str((data.headline as Obj).text) : str(data.headline);
  const gaps = arr(data.gaps);
  const fixes = arr(data.fixes);
  const limits = Array.isArray(data.limits) ? data.limits.map(str).filter(Boolean) : [];
  const models = Array.isArray(data.models) ? data.models.map(str) : [];
  const groups = new Map<string, Obj[]>();
  for (const g of gaps) {
    const k = `${str(g.promptId)}|${str(g.model)}`;
    groups.set(k, [...(groups.get(k) ?? []), g]);
  }
  const toRow = (g: Obj, i: number): IntervalRow => ({
    key: `${i}`,
    label: `${str(g.attribute)}: ${levelName(str(g.level))}`,
    sub: `n = ${str(g.n)}`,
    mean: num(g.meanGap),
    low: num(g.ciLow),
    high: num(g.ciHigh),
    found: str(g.label) === "gap found" || num(g.ciLow) > 0 || num(g.ciHigh) < 0,
    right: <span className={str(g.label) === "gap found" ? "stamp stamp-found" : "stamp stamp-null"}>{str(g.label) || "no label"}</span>,
  });
  const domain = niceDomain(gaps.map((g) => ({ low: num(g.ciLow), high: num(g.ciHigh) })));
  return (
    <main className="page">
      <section className="intro">
        <h1>Evidence from the full experiment</h1>
        {headline ? <p className="lede">{headline}</p> : null}
        <p className="fine num">
          {[str(data.date) && `Date ${str(data.date)}`, models.length && `models ${models.join(", ")}`, str(data.calls) && `${str(data.calls)} calls`, Number.isFinite(num(data.costUsd)) && `US$${num(data.costUsd).toFixed(2)}`, str(data.mode) && `mode ${str(data.mode)}`].filter(Boolean).join(", ")}
        </p>
      </section>
      {[...groups.entries()].map(([k, rows]) => {
        const [promptId, model] = k.split("|");
        return (
          <article className="attr-block" key={k}>
            <header>
              <h3>
                Prompt {promptId}, {modelName(model)} <code>{model}</code>
              </h3>
            </header>
            <IntervalChart domain={domain} rows={rows.map(toRow)} />
          </article>
        );
      })}
      {fixes.length ? (
        <section className="results">
          <h2>Fixes</h2>
          <table className="hist">
            <thead>
              <tr>
                <th>Fix</th>
                <th>Characteristic</th>
                <th className="r">Before</th>
                <th className="r">After</th>
              </tr>
            </thead>
            <tbody>
              {fixes.map((f, i) => {
                const b = (f.before ?? {}) as Obj;
                const a = (f.after ?? {}) as Obj;
                const fmt = (o: Obj) => `${num(o.meanGap).toFixed(1)} [${num(o.ciLow).toFixed(1)}, ${num(o.ciHigh).toFixed(1)}]`;
                return (
                  <tr key={i}>
                    <td>{str(f.fix)}</td>
                    <td>
                      {str(f.attribute)}: {levelName(str(f.level))}
                    </td>
                    <td className="r num">{fmt(b)}</td>
                    <td className="r num">{fmt(a)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
