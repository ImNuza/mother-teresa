// Generator: pnpm --filter @mt/sample-docs generate. SAMPLE DATA ONLY.
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright-core";
import type { DocStyle, DocType, FieldValue } from "@mt/schemas";
import { DOC_STYLES } from "@mt/schemas";
import { buildDemoWorkers, buildWorld, makeRng, type MonthTruth, type Worker } from "./world.ts";
import { buildPage, type RenderSpec } from "./templates.ts";
import type { SampleDocTruth } from "./index.ts";

export const SEED = 20261208;
const OUT = join(dirname(fileURLToPath(import.meta.url)), "..", "out");
const DOC_TYPES: DocType[] = ["ipa", "payslip", "timecard", "bank"];
const PER_CELL = 4; // reading test: 4 per (type, style) = 80 documents

interface Job {
  spec: RenderSpec;
  file: string;
  format: "jpeg" | "png";
  truth: SampleDocTruth;
}

function truthFields(docType: DocType, w: Worker, m?: MonthTruth): Record<string, FieldValue> {
  if (docType === "ipa")
    return {
      workerName: w.name.toUpperCase(),
      employerName: w.employerName.toUpperCase(),
      occupation: w.occupation,
      basicMonthlySalary: w.ipa.basicMonthlySalary,
      fixedMonthlyAllowances: w.ipa.fixedMonthlyAllowances,
      fixedMonthlySalary: w.ipa.fixedMonthlySalary,
      housingDeduction: w.ipa.housingDeduction,
      otherMonthlyDeductions: w.ipa.otherMonthlyDeductions,
    };
  if (docType === "payslip") {
    const p = m!.payslip!;
    return {
      employerName: p.employerName,
      employeeName: p.employeeName,
      paymentDate: p.paymentDate,
      salaryPeriodStart: p.salaryPeriodStart,
      salaryPeriodEnd: p.salaryPeriodEnd,
      basicSalary: p.basicSalary,
      allowancesTotal: p.allowancesTotal,
      additionalPaymentsTotal: p.additionalPaymentsTotal,
      overtimeHours: p.overtimeHours,
      overtimePay: p.overtimePay,
      deductionsTotal: p.deductionsTotal,
      netPay: p.netPay,
    };
  }
  if (docType === "timecard")
    return {
      workerName: w.name,
      month: m!.month,
      daysWorked: m!.daysWorked,
      totalOvertimeHours: m!.totalOvertimeHours,
      restDaysWorked: m!.restDaysWorked,
    };
  const b = m!.bank!;
  return { creditAmount: b.creditAmount, creditDate: b.creditDate, payerName: b.payerName, accountLast4: b.accountLast4 };
}

function hasDoc(docType: DocType, m: MonthTruth) {
  if (docType === "payslip") return m.payslip !== null;
  if (docType === "bank") return m.bank !== null;
  return true;
}

let seedCounter = 1;
function makeJob(opts: {
  docType: DocType;
  style: DocStyle;
  ink: "typed" | "hand";
  worker: Worker;
  month?: MonthTruth;
  id: string;
  file: string;
  format: "jpeg" | "png";
  layout: number;
  heavyBlur?: boolean;
}): Job {
  const { docType, style, ink, worker, month, id, file, format, layout } = opts;
  const spec: RenderSpec = { id, docType, style, ink, layout, seed: SEED + seedCounter++ * 7919, worker, month, heavyBlur: opts.heavyBlur };
  const m = month;
  const truth: SampleDocTruth = {
    id,
    docType,
    style,
    workerId: worker.id,
    ...(m ? { month: m.month } : {}),
    fields: truthFields(docType, worker, m),
    ...(docType === "payslip" ? { lines: m!.payslip!.lines.map(({ label, amount, side }) => ({ label, amount, side })) } : {}),
    ...(docType === "timecard" ? { days: m!.days } : {}),
    file,
    inReadingTest: false,
    meta: { ink, layout, caseType: m?.caseType ?? null, heavyBlur: !!opts.heavyBlur, sample: true },
  };
  return { spec, file, format, truth };
}

async function renderAll(jobs: Job[]) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const ctx = await browser.newContext({ deviceScaleFactor: 1 });
  const N = 6;
  const pages: Page[] = [];
  for (let i = 0; i < N; i++) pages.push(await ctx.newPage());
  let next = 0;
  let done = 0;
  await Promise.all(
    pages.map(async (page) => {
      while (next < jobs.length) {
        const job = jobs[next++];
        const { html, width, height } = buildPage(job.spec);
        await page.setViewportSize({ width, height });
        await page.setContent(html, { waitUntil: "load" });
        await page.evaluate(async () => {
          await document.fonts.ready;
          (window as unknown as { __fit: () => void }).__fit();
        });
        const path = join(OUT, job.file);
        mkdirSync(dirname(path), { recursive: true });
        if (job.format === "png") await page.screenshot({ path, type: "png" });
        else await page.screenshot({ path, type: "jpeg", quality: job.spec.style === "clean" || job.spec.style === "handwriting" ? 62 : 78 });
        done++;
        if (done % 50 === 0) console.log(`rendered ${done}/${jobs.length}`);
      }
    }),
  );
  await browser.close();
}

async function main() {
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  const world = buildWorld(SEED, 40);
  const rng = makeRng(SEED + 1);
  const jobs: Job[] = [];
  const byId = new Map<string, Job>();
  const add = (j: Job) => {
    jobs.push(j);
    byId.set(j.truth.id, j);
    return j;
  };

  // 1. App set: clean and handwriting for every document of every worker-month, IPA per worker.
  for (const w of world) {
    for (const style of ["clean", "handwriting"] as const) {
      const ink = style === "clean" ? "typed" : "hand";
      const id = `${w.id}-ipa-${style}`;
      add(makeJob({ docType: "ipa", style, ink, worker: w, id, file: `docs/${id}.jpg`, format: "jpeg", layout: 0 }));
      w.ipaDocIds.push(id);
      for (const m of w.months) {
        for (const t of ["payslip", "timecard", "bank"] as const) {
          if (!hasDoc(t, m)) continue;
          const did = `${w.id}-${m.month}-${t}-${style}`;
          add(makeJob({ docType: t, style, ink, worker: w, month: m, id: did, file: `docs/${did}.jpg`, format: "jpeg", layout: rng.int(0, 2) }));
          m.docIds.push(did);
        }
      }
    }
  }

  // 2. Reading test: PER_CELL documents for each (type, style). Clean and handwriting reuse app documents.
  for (const t of DOC_TYPES) {
    const pool: { w: Worker; m?: MonthTruth }[] =
      t === "ipa" ? world.map((w) => ({ w })) : world.flatMap((w) => w.months.filter((m) => hasDoc(t, m)).map((m) => ({ w, m })));
    const order = rng.shuffle(pool);
    let k = 0;
    for (const style of DOC_STYLES) {
      const cell: Job[] = [];
      for (let i = 0; i < PER_CELL; i++) {
        const src = order[k++ % order.length];
        const base = t === "ipa" ? `${src.w.id}-ipa` : `${src.w.id}-${src.m!.month}-${t}`;
        let job: Job;
        if (style === "clean" || style === "handwriting") {
          job = byId.get(`${base}-${style}`)!;
        } else {
          const ink: "typed" | "hand" = t === "timecard" ? (rng.chance(0.75) ? "hand" : "typed") : t === "payslip" && rng.chance(0.25) ? "hand" : "typed";
          const id = `${base}-${style}`;
          job = add(makeJob({ docType: t, style, ink, worker: src.w, month: src.m, id, file: `docs/${id}.jpg`, format: "jpeg", layout: rng.int(0, 2) }));
          if (src.m) src.m.docIds.push(id);
          else src.w.ipaDocIds.push(id);
        }
        cell.push(job);
      }
      const splitOrder = rng.shuffle(cell);
      splitOrder.forEach((j, i) => {
        j.truth.inReadingTest = true;
        j.truth.split = i < PER_CELL / 2 ? "calibration" : "test";
      });
    }
  }

  // 3. Demo set.
  const demos = buildDemoWorkers();
  const demoInfo: Record<string, unknown> = {};
  for (const w of demos) {
    const m = w.months[0];
    const dir = w.demo === "rahim" ? "demo" : `demo/${w.demo}`;
    const files: Record<string, string> = {};
    for (const t of DOC_TYPES) {
      if (t !== "ipa" && !hasDoc(t, m)) continue;
      const isTc = t === "timecard";
      const heavy = w.demo === "lowconf" && isTc;
      const style: DocStyle = heavy ? "blurred" : isTc ? "handwriting" : "clean";
      const ink = isTc ? "hand" : "typed";
      const id = `${w.id}-${t === "ipa" ? "ipa" : m.month + "-" + t}-demo`;
      const file = `${dir}/${t}.png`;
      add(makeJob({ docType: t, style, ink, worker: w, month: t === "ipa" ? undefined : m, id, file, format: "png", layout: 0, heavyBlur: heavy }));
      if (t === "ipa") w.ipaDocIds.push(id);
      else m.docIds.push(id);
      files[t] = file;
    }
    demoInfo[w.demo!] = {
      note:
        w.demo === "rahim"
          ? "Late credit (16 Dec for November), overtime paid at a flat rate, rest day not paid, one vague deduction."
          : w.demo === "correct"
            ? "Paid correctly and on time."
            : "Time card photo is too blurred to read. A reader must report low confidence.",
      expectLowConfidence: w.demo === "lowconf" ? ["timecard"] : [],
      worker: w,
      files,
      truth: Object.fromEntries(DOC_TYPES.filter((t) => files[t]).map((t) => [t, byId.get(`${w.id}-${t === "ipa" ? "ipa" : m.month + "-" + t}-demo`)!.truth])),
    };
  }

  console.log(`rendering ${jobs.length} documents`);
  const t0 = Date.now();
  await renderAll(jobs);
  console.log(`rendered in ${((Date.now() - t0) / 1000).toFixed(1)} s`);

  const manifest = jobs.map((j) => j.truth);
  writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1));
  writeFileSync(
    join(OUT, "workers.json"),
    JSON.stringify({ sample: true, seed: SEED, note: "SAMPLE DATA. All people and firms are fictional.", workers: world, demoWorkers: demos }, null, 1),
  );
  writeFileSync(join(OUT, "demo", "demo.json"), JSON.stringify({ sample: true, ...demoInfo }, null, 1));

  // counts
  const rt = manifest.filter((d) => d.inReadingTest);
  const count = (arr: SampleDocTruth[], key: (d: SampleDocTruth) => string) => arr.reduce<Record<string, number>>((a, d) => ((a[key(d)] = (a[key(d)] ?? 0) + 1), a), {});
  console.log("all docs:", manifest.length);
  console.log("reading test by type:", count(rt, (d) => d.docType));
  console.log("reading test by style:", count(rt, (d) => d.style));
  console.log("reading test by split:", count(rt, (d) => d.split!));
  const months = world.flatMap((w) => w.months);
  console.log("worker-months:", months.length, count(months as never, (m) => (m as unknown as MonthTruth).caseType));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
