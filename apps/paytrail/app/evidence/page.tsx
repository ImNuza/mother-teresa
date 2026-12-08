import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AppShell } from "@/components/AppShell";
import { loadGate } from "@/lib/gate";
import { repoRoot } from "@/lib/repoRoot";

export const dynamic = "force-dynamic";
export const metadata = { title: "PayTrail: Evidence" };

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

const isObj = (v: Json | undefined): v is { [k: string]: Json } => !!v && typeof v === "object" && !Array.isArray(v);
const fmt = (v: Json | undefined): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v > 0 && v <= 1 && !Number.isInteger(v) ? `${Math.round(v * 1000) / 10}%` : String(v);
  if (typeof v === "string" || typeof v === "boolean") return String(v);
  if (Array.isArray(v)) return v.map(fmt).join(", ");
  return Object.entries(v)
    .map(([k, x]) => `${k}: ${fmt(x)}`)
    .join("; ");
};

function Table({ data }: { data: Json }) {
  if (Array.isArray(data)) {
    const rows = data.filter(isObj);
    if (!rows.length) return <p>{fmt(data)}</p>;
    const cols = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    return (
      <table className="ev-table">
        <thead>
          <tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{cols.map((c) => <td key={c} className="num">{fmt(r[c])}</td>)}</tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (isObj(data)) {
    return (
      <table className="ev-table">
        <tbody>
          {Object.entries(data).map(([k, v]) => (
            <tr key={k}>
              <th>{k}</th>
              <td className="num">{fmt(v)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return <p>{fmt(data)}</p>;
}

function Evidence() {
  const file = join(repoRoot(), "experiments", "paytrail-reading-test", "results", "summary.json");
  const gate = loadGate();
  let data: Json | undefined;
  let bad = false;
  if (existsSync(file)) {
    try {
      data = JSON.parse(readFileSync(file, "utf8")) as Json;
    } catch {
      bad = true;
    }
  }
  const head = isObj(data) ? data.headline : undefined;
  return (
    <div className="evidence">
      <h1 className="ev-title">How well PayTrail reads</h1>
      <p className="hint">
        Gate in use: {gate.method === "agreement" ? "two readings must agree" : `confidence at or above ${gate.threshold}`} (
        {gate.source === "gate.json" ? "from the reading test" : "default, the reading test has not set it yet"}).
      </p>
      {!data ? (
        <p className="empty">{bad ? "The reading test file could not be read." : "The reading test has not run yet."}</p>
      ) : (
        <>
          {head !== undefined ? (
            <div className="ev-head">
              {isObj(head) ? (
                <Table data={head} />
              ) : (
                <span className="money money-xl">{fmt(head)}</span>
              )}
            </div>
          ) : null}
          {isObj(data) && data.byStyle !== undefined ? (
            <>
              <h2 className="sec">By photo style</h2>
              <Table data={data.byStyle} />
            </>
          ) : null}
          {isObj(data) && data.gate !== undefined ? (
            <>
              <h2 className="sec">Confidence gate</h2>
              <Table data={data.gate} />
            </>
          ) : null}
          {isObj(data) && data.limits !== undefined ? (
            <>
              <h2 className="sec">Limits</h2>
              {Array.isArray(data.limits) ? (
                <ul>{data.limits.map((l, i) => <li key={i}>{fmt(l)}</li>)}</ul>
              ) : (
                <Table data={data.limits} />
              )}
            </>
          ) : null}
          {isObj(data) && typeof data.chartPath === "string" ? <p className="hint">Chart: {data.chartPath}</p> : null}
        </>
      )}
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
