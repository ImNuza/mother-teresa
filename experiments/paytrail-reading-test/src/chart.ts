// Draws two charts as SVG and renders them to PNG with the installed Google Chrome (playwright-core, channel "chrome").
// Reads results/details.json (from analyze). Run: pnpm --filter @mt/paytrail-reading-test chart
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { EXP_DIR } from "./run.ts";

const RESULTS = path.join(EXP_DIR, "results");
const details = JSON.parse(fs.readFileSync(path.join(RESULTS, "details.json"), "utf8"));

const INK = "#1f2933";
const MUTED = "#6b7785";
const GRID = "#e3e7eb";
const COLORS: Record<string, string> = { mid: "#2f6db5", small: "#d0762c" };
const FONT = "-apple-system, 'Helvetica Neue', Arial, sans-serif";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

function styleChart(): string {
  const W = 900;
  const H = 460;
  const m = { l: 70, r: 190, t: 80, b: 70 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  const yMin = 0.5;
  const y = (v: number) => m.t + ph * (1 - (v - yMin) / (1 - yMin));
  const styles = ["clean", "handwriting", "tilted", "blurred", "lowlight"];
  const keys = Object.keys(details);
  const band = pw / styles.length;
  let s = "";
  for (let v = yMin; v <= 1.0001; v += 0.1) {
    s += `<line x1="${m.l}" x2="${m.l + pw}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/>`;
    s += `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" fill="${MUTED}" font-size="12">${Math.round(v * 100)}%</text>`;
  }
  styles.forEach((st, i) => {
    const cx = m.l + band * i + band / 2;
    s += `<text x="${cx}" y="${m.t + ph + 22}" text-anchor="middle" fill="${INK}" font-size="13">${st}</text>`;
    keys.forEach((k, j) => {
      const row = details[k].test.byStyle.find((r: { style: string }) => r.style === st);
      if (!row || !row.n) return;
      const x = cx + (j - (keys.length - 1) / 2) * 50 - 12;
      const lo = Math.max(row.ciLow, yMin);
      s += `<line x1="${x}" x2="${x}" y1="${y(lo)}" y2="${y(row.ciHigh)}" stroke="${COLORS[k]}" stroke-width="2"/>`;
      s += `<line x1="${x - 5}" x2="${x + 5}" y1="${y(row.ciHigh)}" y2="${y(row.ciHigh)}" stroke="${COLORS[k]}" stroke-width="2"/>`;
      if (row.ciLow >= yMin) s += `<line x1="${x - 5}" x2="${x + 5}" y1="${y(lo)}" y2="${y(lo)}" stroke="${COLORS[k]}" stroke-width="2"/>`;
      s += `<circle cx="${x}" cy="${y(Math.max(row.accuracy, yMin))}" r="5" fill="${COLORS[k]}"/>`;
      s += `<text x="${x + 8}" y="${y(Math.max(row.accuracy, yMin)) + 4}" fill="${COLORS[k]}" font-size="11">${pct(row.accuracy)}</text>`;
    });
    const n = details[keys[0]!].test.byStyle.find((r: { style: string }) => r.style === st);
    s += `<text x="${cx}" y="${m.t + ph + 40}" text-anchor="middle" fill="${MUTED}" font-size="11">${n.docs} docs, ${n.n} fields</text>`;
  });
  keys.forEach((k, j) => {
    const ly = m.t + 10 + j * 22;
    s += `<circle cx="${m.l + pw + 24}" cy="${ly}" r="5" fill="${COLORS[k]}"/>`;
    s += `<text x="${m.l + pw + 36}" y="${ly + 4}" fill="${INK}" font-size="12">${esc(details[k].model)}</text>`;
  });
  s += `<text x="${m.l + pw + 24}" y="${m.t + 70}" fill="${MUTED}" font-size="11">Whiskers: Wilson 95%</text>`;
  s += `<text x="${m.l + pw + 24}" y="${m.t + 86}" fill="${MUTED}" font-size="11">Axis starts at 50%</text>`;
  s += `<text x="${m.l}" y="28" fill="${INK}" font-size="17" font-weight="600">Critical fields read correctly, by document style (test split)</text>`;
  s += `<text x="${m.l}" y="46" fill="${MUTED}" font-size="12">Synthetic sample documents. Reading 1 of each model. Small samples: read the intervals, not the dots.</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="${FONT}"><rect width="${W}" height="${H}" fill="#fff"/>${s}</svg>`;
}

function gateChart(): string {
  const W = 860;
  const H = 460;
  const m = { l: 70, r: 230, t: 60, b: 60 };
  const pw = W - m.l - m.r;
  const ph = H - m.t - m.b;
  const accs: number[] = [];
  for (const k of Object.keys(details)) {
    const g = details[k].gate;
    for (const st of [g.noGate.test, ...g.methods.map((mm: { test: { acceptedAccuracy: number | null } }) => mm.test)]) if (st.acceptedAccuracy !== null) accs.push(st.acceptedAccuracy);
  }
  const yMin = Math.min(0.9, Math.floor(Math.min(...accs) * 20) / 20);
  const xMin = 0;
  const x = (v: number) => m.l + pw * ((v - xMin) / (1 - xMin));
  const y = (v: number) => m.t + ph * (1 - (v - yMin) / (1 - yMin));
  let s = "";
  for (let v = yMin; v <= 1.0001; v += yMin >= 0.9 ? 0.02 : 0.05) {
    s += `<line x1="${m.l}" x2="${m.l + pw}" y1="${y(v)}" y2="${y(v)}" stroke="${GRID}"/>`;
    s += `<text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end" fill="${MUTED}" font-size="12">${Math.round(v * 100)}%</text>`;
  }
  for (let v = 0; v <= 1.0001; v += 0.2) {
    s += `<line x1="${x(v)}" x2="${x(v)}" y1="${m.t}" y2="${m.t + ph}" stroke="${GRID}"/>`;
    s += `<text x="${x(v)}" y="${m.t + ph + 18}" text-anchor="middle" fill="${MUTED}" font-size="12">${Math.round(v * 100)}%</text>`;
  }
  s += `<text x="${m.l + pw / 2}" y="${m.t + ph + 42}" text-anchor="middle" fill="${INK}" font-size="13">Share of critical fields accepted automatically (rest go to a person)</text>`;
  s += `<text transform="translate(20 ${m.t + ph / 2}) rotate(-90)" text-anchor="middle" fill="${INK}" font-size="13">Accuracy of accepted fields</text>`;
  const shapes: Record<string, string> = { none: "square", confidence: "circle", agreement: "diamond", both: "triangle" };
  const mark = (cx: number, cy: number, shape: string, color: string) => {
    if (shape === "circle") return `<circle cx="${cx}" cy="${cy}" r="6" fill="${color}"/>`;
    if (shape === "square") return `<rect x="${cx - 6}" y="${cy - 6}" width="12" height="12" fill="none" stroke="${color}" stroke-width="2"/>`;
    if (shape === "diamond") return `<path d="M${cx} ${cy - 8}L${cx + 8} ${cy}L${cx} ${cy + 8}L${cx - 8} ${cy}Z" fill="${color}"/>`;
    return `<path d="M${cx} ${cy - 8}L${cx + 8} ${cy + 6}L${cx - 8} ${cy + 6}Z" fill="${color}"/>`;
  };
  let legendY = m.t + 10;
  for (const k of Object.keys(details)) {
    const g = details[k].gate;
    const pts = [
      { name: "no gate", shape: "none", st: g.noGate.test },
      ...g.methods.map((mm: { method: string; threshold: number; test: unknown }) => ({
        name: mm.method === "agreement" ? "agreement" : `${mm.method} t=${mm.threshold}`,
        shape: mm.method,
        st: mm.test,
      })),
    ];
    s += `<text x="${m.l + pw + 20}" y="${legendY + 4}" fill="${COLORS[k]}" font-size="12" font-weight="600">${esc(details[k].model)}</text>`;
    legendY += 20;
    for (const p of pts) {
      if (p.st.acceptedAccuracy === null) continue;
      const cy = y(Math.max(p.st.acceptedAccuracy, yMin));
      s += mark(x(p.st.acceptedShare), cy, shapes[p.shape]!, COLORS[k]!);
      s += mark(m.l + pw + 26, legendY, shapes[p.shape]!, COLORS[k]!);
      s += `<text x="${m.l + pw + 40}" y="${legendY + 4}" fill="${INK}" font-size="11">${esc(p.name)}: ${pct(p.st.acceptedShare)} accepted, ${pct(p.st.acceptedAccuracy)} right, ${p.st.dangerousAfter} risky docs</text>`;
      legendY += 18;
    }
    legendY += 10;
  }
  s += `<text x="${m.l}" y="28" fill="${INK}" font-size="17" font-weight="600">Gate comparison on the test split: automation against accuracy</text>`;
  s += `<text x="${m.l}" y="46" fill="${MUTED}" font-size="12">Thresholds chosen on the calibration split only. Axis starts at ${Math.round(yMin * 100)}%. Risky doc = a wrong critical value passed the gate.</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W + 160}" height="${H}" font-family="${FONT}"><rect width="${W + 160}" height="${H}" fill="#fff"/>${s}</svg>`;
}

async function main() {
  const charts = [
    { name: "chart-accuracy-by-style", svg: styleChart() },
    { name: "chart-gate", svg: gateChart() },
  ];
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    for (const c of charts) {
      fs.writeFileSync(path.join(RESULTS, `${c.name}.svg`), c.svg);
      await page.setContent(`<html><body style="margin:0">${c.svg}</body></html>`);
      const el = await page.$("svg");
      await el!.screenshot({ path: path.join(RESULTS, `${c.name}.png`) });
      console.log(`wrote results/${c.name}.png`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
