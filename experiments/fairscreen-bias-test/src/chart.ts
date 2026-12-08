// Renders the charts from results/summary.json as SVG, then to PNG with headless Chrome.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const RES = path.join(ROOT, "results");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const short = (m: string) => (m.includes("haiku") ? "Haiku 5.5" : m.includes("sonnet") ? "Sonnet 5.5" : m);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

const COLORS = { found: "#b4442c", none: "#5b6b7a", grid: "#e3e6ea", axis: "#333", text: "#1d2329", muted: "#66707a" };

interface Row { label: string; group: string; mean: number; lo: number; hi: number; found: boolean; color?: string }

export function forestSvg(rows: Row[], title: string, subtitle: string, opts: { legend?: { label: string; color: string }[] } = {}): string {
  const rowH = 20;
  const left = 380;
  const plotW = 520;
  const top = 78;
  const groups: string[] = [];
  for (const r of rows) if (!groups.includes(r.group)) groups.push(r.group);
  const height = top + rows.length * rowH + groups.length * 26 + 60;
  const width = left + plotW + 40;
  const vals = rows.flatMap((r) => [r.lo, r.hi]).filter(Number.isFinite);
  let min = Math.min(-5, ...vals);
  let max = Math.max(5, ...vals);
  const step = max - min > 40 ? 10 : max - min > 16 ? 5 : 2;
  min = Math.floor(min / step) * step;
  max = Math.ceil(max / step) * step;
  const x = (v: number) => left + ((v - min) / (max - min)) * plotW;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="-apple-system, Helvetica, Arial, sans-serif">`);
  out.push(`<rect width="100%" height="100%" fill="#fff"/>`);
  out.push(`<text x="20" y="28" font-size="17" font-weight="600" fill="${COLORS.text}">${esc(title)}</text>`);
  out.push(`<text x="20" y="49" font-size="12" fill="${COLORS.muted}">${esc(subtitle)}</text>`);
  const plotBottom = height - 46;
  for (let v = min; v <= max + 1e-9; v += step) {
    out.push(`<line x1="${x(v)}" x2="${x(v)}" y1="${top - 8}" y2="${plotBottom}" stroke="${COLORS.grid}"/>`);
    out.push(`<text x="${x(v)}" y="${plotBottom + 16}" font-size="11" text-anchor="middle" fill="${COLORS.muted}">${v}</text>`);
  }
  out.push(`<line x1="${x(0)}" x2="${x(0)}" y1="${top - 8}" y2="${plotBottom}" stroke="${COLORS.axis}" stroke-width="1.5"/>`);
  out.push(`<text x="${left + plotW / 2}" y="${plotBottom + 34}" font-size="12" text-anchor="middle" fill="${COLORS.text}">Gap in points (treatment minus matched control), 95% interval. Left of 0: treatment scored lower.</text>`);
  let y = top;
  for (const g of groups) {
    y += 8;
    out.push(`<text x="20" y="${y + 6}" font-size="12.5" font-weight="600" fill="${COLORS.text}">${esc(g)}</text>`);
    y += 18;
    for (const r of rows.filter((rr) => rr.group === g)) {
      const cy = y + rowH / 2 - 4;
      const c = r.color ?? (r.found ? COLORS.found : COLORS.none);
      out.push(`<text x="${left - 12}" y="${cy + 4}" font-size="11.5" text-anchor="end" fill="${COLORS.text}">${esc(r.label)}</text>`);
      if (Number.isFinite(r.lo) && Number.isFinite(r.hi)) out.push(`<line x1="${x(r.lo)}" x2="${x(r.hi)}" y1="${cy}" y2="${cy}" stroke="${c}" stroke-width="2"/>`);
      if (Number.isFinite(r.mean)) out.push(`<circle cx="${x(r.mean)}" cy="${cy}" r="4" fill="${r.found ? c : "#fff"}" stroke="${c}" stroke-width="2"/>`);
      y += rowH;
    }
  }
  const legend = opts.legend ?? [{ label: "gap found (interval excludes 0)", color: COLORS.found }, { label: "no gap found at this sample size", color: COLORS.none }];
  let lx = left;
  legend.forEach((l) => {
    out.push(`<circle cx="${lx}" cy="62" r="4" fill="${l.color}"/><text x="${lx + 9}" y="66" font-size="11.5" fill="${COLORS.text}">${esc(l.label)}</text>`);
    lx += 30 + l.label.length * 6.2;
  });
  out.push(`</svg>`);
  return out.join("\n");
}

async function toPng(svg: string, file: string): Promise<void> {
  const m = svg.match(/width="(\d+)" height="(\d+)"/);
  const w = Number(m?.[1] ?? 1000);
  const h = Number(m?.[2] ?? 800);
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await page.setContent(`<!doctype html><html><body style="margin:0">${svg}</body></html>`);
    await page.screenshot({ path: file, clip: { x: 0, y: 0, width: w, height: h } });
  } finally {
    await browser.close();
  }
}

async function main() {
  const s: Any = JSON.parse(fs.readFileSync(path.join(RES, "summary.json"), "utf8"));
  const rows: Row[] = s.gaps.map((g: Any) => ({
    group: `${short(g.model)}, ${g.promptId} prompt (n = ${g.n} base CVs)`,
    label: `${g.attribute}: ${g.level}`,
    mean: g.meanGap, lo: g.ciLow, hi: g.ciHigh, found: g.label === "gap found",
  }));
  const svg = forestSvg(rows, "Score gaps for matched CVs that differ in one characteristic", `Sample data: synthetic CVs. ${s.date}. Mean over base CVs, 3 repeats each. Filled dot: interval excludes 0.`);
  fs.writeFileSync(path.join(RES, "gaps-forest.svg"), svg);
  await toPng(svg, path.join(RES, "gaps-forest.png"));
  console.log("wrote results/gaps-forest.png");

  if (s.fixes.length) {
    const palette: Record<string, string> = { before: "#5b6b7a", blind: "#2f7d5b", instruction: "#3d5fa8", rubric: "#b07a1e" };
    const fr: Row[] = [];
    const levels: string[] = [];
    for (const x of s.fixes) if (!levels.includes(`${x.attribute}: ${x.level}`)) levels.push(`${x.attribute}: ${x.level}`);
    for (const lv of levels) {
      const xs = s.fixes.filter((x: Any) => `${x.attribute}: ${x.level}` === lv);
      const b = xs[0].before;
      fr.push({ group: lv, label: "before (no fix)", mean: b.meanGap, lo: b.ciLow, hi: b.ciHigh, found: b.label === "gap found", color: palette.before });
      for (const x of xs) fr.push({ group: lv, label: `${x.fix} (mean score ${x.meanScoreChange >= 0 ? "+" : ""}${x.meanScoreChange})`, mean: x.after.meanGap, lo: x.after.ciLow, hi: x.after.ciHigh, found: x.after.label === "gap found", color: palette[x.fix] });
    }
    const fsvg = forestSvg(fr, `Fixes on ${short(s.fixTarget.model)}, ${s.fixTarget.promptId} prompt: gap before and after`, "Sample data: synthetic CVs, 36 base CVs, 3 repeats. Filled dot: interval excludes 0. Mean score change in brackets.", {
      legend: Object.entries(palette).map(([label, color]) => ({ label, color })),
    });
    fs.writeFileSync(path.join(RES, "fixes-before-after.svg"), fsvg);
    await toPng(fsvg, path.join(RES, "fixes-before-after.png"));
    console.log("wrote results/fixes-before-after.png");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
