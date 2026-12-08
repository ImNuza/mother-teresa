// Scores the saved responses and writes results/summary.json, results/gate.json and results/details.json.
// No network. Run: pnpm --filter @mt/paytrail-reading-test analyze
import fs from "node:fs";
import path from "node:path";
import { MODELS } from "@mt/llm";
import { loadWorkers, type SampleDocTruth } from "@mt/sample-docs";
import { DOC_FIELDS, DOC_STYLES, type DocType, type FieldKind, type FieldValue } from "@mt/schemas";
import { EXP_DIR, readingTestDocs, responseFile, type ModelKey, type SavedResponse } from "./run.ts";
import {
  accepted,
  chooseThreshold,
  gateStats,
  recommend,
  reliability,
  scoreField,
  valuesEqual,
  wilson,
  type FieldStatus,
  type GateItem,
  type GateMethod,
} from "./score.ts";
import { computeMonth, substitute, trueMonthInput, USED_FIELDS } from "./month.ts";

const RESULTS = path.join(EXP_DIR, "results");
const TYPES: DocType[] = ["ipa", "payslip", "timecard", "bank"];
// The reader's prompt (READ_SYSTEM in @mt/llm) tells the model to give 0.5 or less when a value is unclear.
// So a gate never accepts 0.5 or less. Fixed before the data was seen; without it the rule picks t = 0 here.
export const THRESHOLD_FLOOR = 0.5;
const UNDERPAY_CASES = ["overtime_underpaid", "payslip_hours_below_timecard", "banned_deduction"];

interface Row {
  docId: string;
  docType: DocType;
  style: string;
  ink: string;
  split: string;
  field: string;
  kind: FieldKind;
  critical: boolean;
  truth: FieldValue;
  v1: FieldValue;
  c1: number;
  v2: FieldValue | undefined;
  c2: number | undefined;
  status: FieldStatus;
}

function load(modelKey: ModelKey, docId: string, r: number): SavedResponse | null {
  const f = responseFile(modelKey, docId, r);
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as SavedResponse) : null;
}

function rowsFor(modelKey: ModelKey, docs: SampleDocTruth[]): { rows: Row[]; missing: string[] } {
  const rows: Row[] = [];
  const missing: string[] = [];
  for (const d of docs) {
    const r1 = load(modelKey, d.id, 1);
    const r2 = load(modelKey, d.id, 2);
    if (!r1) {
      missing.push(d.id);
      continue;
    }
    for (const spec of DOC_FIELDS[d.docType]) {
      const truth = d.fields[spec.name] ?? null;
      const f1 = r1.fields[spec.name] ?? { value: null, confidence: 0 };
      const f2 = r2?.fields[spec.name];
      rows.push({
        docId: d.id,
        docType: d.docType,
        style: d.style,
        ink: d.meta.ink,
        split: d.split ?? "",
        field: spec.name,
        kind: spec.kind,
        critical: spec.critical,
        truth,
        v1: f1.value,
        c1: f1.confidence,
        v2: r2 ? (f2?.value ?? null) : undefined,
        c2: r2 ? (f2?.confidence ?? 0) : undefined,
        status: scoreField(spec.kind, truth, f1.value),
      });
    }
  }
  return { rows, missing };
}

interface Share {
  correct: number;
  wrong: number;
  notRead: number;
  n: number;
  accuracy: number;
  ciLow: number;
  ciHigh: number;
}

function share(rows: Row[]): Share {
  const correct = rows.filter((r) => r.status === "correct").length;
  const wrong = rows.filter((r) => r.status === "wrong").length;
  const notRead = rows.filter((r) => r.status === "not_read").length;
  const w = wilson(correct, rows.length);
  return { correct, wrong, notRead, n: rows.length, accuracy: w.p, ciLow: w.low, ciHigh: w.high };
}

const docCount = (rows: Row[]) => new Set(rows.map((r) => r.docId)).size;
const toItems = (rows: Row[]): GateItem[] =>
  rows.map((r) => ({ docId: r.docId, kind: r.kind, truth: r.truth, v1: r.v1, c1: r.c1, v2: r.v2, c2: r.c2 }));

function accuracyTables(rows: Row[]) {
  const crit = rows.filter((r) => r.critical);
  return {
    allFields: share(rows),
    criticalFields: share(crit),
    textFields: share(rows.filter((r) => r.kind === "text")),
    docs: docCount(rows),
    byType: TYPES.map((t) => ({ docType: t, docs: docCount(crit.filter((r) => r.docType === t)), ...share(crit.filter((r) => r.docType === t)) })),
    byStyle: DOC_STYLES.map((s) => ({ style: s, docs: docCount(crit.filter((r) => r.style === s)), ...share(crit.filter((r) => r.style === s)) })),
    byInk: ["typed", "hand"].map((k) => ({ ink: k, docs: docCount(crit.filter((r) => r.ink === k)), ...share(crit.filter((r) => r.ink === k)) })),
  };
}

function gateAnalysis(rows: Row[]) {
  const cal = toItems(rows.filter((r) => r.critical && r.split === "calibration"));
  const test = toItems(rows.filter((r) => r.critical && r.split === "test"));
  const hasSecond = rows.some((r) => r.v2 !== undefined);
  const methods: GateMethod[] = hasSecond ? ["confidence", "agreement", "both"] : ["confidence"];
  const out = methods.map((method) => {
    const choice = method === "agreement" ? { threshold: 0, reachedTarget: gateStats(cal, method, 0).acceptedAccuracy! >= 0.99, stats: gateStats(cal, method, 0) } : chooseThreshold(cal, method, 0.99, THRESHOLD_FLOOR);
    const unfloored = method === "agreement" ? null : chooseThreshold(cal, method, 0.99).threshold;
    const t = choice.threshold;
    return { method, threshold: t, thresholdWithoutFloor: unfloored, reachedTargetOnCalibration: choice.reachedTarget, calibration: gateStats(cal, method, t), test: gateStats(test, method, t) };
  });
  const noGate = { calibration: gateStats(cal, "confidence", 0), test: gateStats(test, "confidence", 0) };
  // Descriptive only (not used to choose): what other confidence thresholds would do.
  const sweep = [0.5, 0.7, 0.8, 0.85, 0.9, 0.95, 0.97, 0.99, 1].map((t) => ({
    threshold: t,
    calibration: gateStats(cal, "confidence", t),
    test: gateStats(test, "confidence", t),
  }));
  return { methods: out, noGate, sweep };
}

/** Step 2 of the safety metric: substitute one reading into a truly underpaid worker-month. */
function verdictFlips(modelKey: ModelKey, docs: SampleDocTruth[], gates: { method: GateMethod; threshold: number }[]) {
  const wf = loadWorkers();
  const cases: { workerId: string; month: string; caseType: string }[] = [];
  const engineMismatch: Record<string, Record<string, number>> = {};
  for (const w of wf.workers) {
    for (const m of w.months) {
      const input = trueMonthInput(w, m);
      if (!input) continue;
      const v = computeMonth(input).verdict;
      (engineMismatch[m.caseType] ??= {})[v] = (engineMismatch[m.caseType]![v] ?? 0) + 1;
      if (UNDERPAY_CASES.includes(m.caseType) && v === "underpaid") cases.push({ workerId: w.id, month: m.month, caseType: m.caseType });
    }
  }
  const trials: {
    docId: string;
    workerId: string;
    month: string;
    caseType: string;
    wrongUsedFields: string[];
    verdictNoGate: string;
    verdictByGate: Record<string, string>;
  }[] = [];
  for (const d of docs) {
    const r1 = load(modelKey, d.id, 1);
    const r2 = load(modelKey, d.id, 2);
    if (!r1) continue;
    for (const c of cases) {
      if (c.workerId !== d.workerId) continue;
      if (d.docType !== "ipa" && d.month !== c.month) continue;
      const w = wf.workers.find((x) => x.id === c.workerId)!;
      const m = w.months.find((x) => x.month === c.month)!;
      if (d.docType === "payslip" && !m.payslip) continue;
      if (d.docType === "bank" && !m.bank) continue;
      const input = trueMonthInput(w, m)!;
      const values: Record<string, FieldValue> = {};
      for (const f of USED_FIELDS[d.docType]) values[f] = r1.fields[f]?.value ?? null;
      const kindOf = (f: string) => DOC_FIELDS[d.docType].find((s) => s.name === f)!.kind;
      const wrongUsed = USED_FIELDS[d.docType].filter((f) => scoreField(kindOf(f), d.fields[f] ?? null, values[f] ?? null) === "wrong");
      const verdictNoGate = computeMonth(substitute(input, d.docType, values, () => true)).verdict;
      const verdictByGate: Record<string, string> = {};
      for (const g of gates) {
        const use = (f: string) =>
          accepted(
            { docId: d.id, kind: kindOf(f), truth: d.fields[f] ?? null, v1: values[f] ?? null, c1: r1.fields[f]?.confidence ?? 0, v2: r2 ? (r2.fields[f]?.value ?? null) : undefined, c2: r2?.fields[f]?.confidence },
            g.method,
            g.threshold,
          );
        verdictByGate[g.method] = computeMonth(substitute(input, d.docType, values, use)).verdict;
      }
      trials.push({ docId: d.id, workerId: c.workerId, month: c.month, caseType: c.caseType, wrongUsedFields: wrongUsed, verdictNoGate, verdictByGate });
    }
  }
  const count = (f: (t: (typeof trials)[number]) => boolean) => trials.filter(f).length;
  return {
    definition:
      "Worker-months whose case type is overtime_underpaid, payslip_hours_below_timecard or banned_deduction and where computeMonth on the true input says underpaid. For each test-split document of that worker (IPA) or worker-month (other types), the model's reading 1 replaces the true values of the fields computeMonth uses; everything else stays true. A null reading, or a value the gate does not accept, goes into lowConfidenceFields (verdict needs_check).",
    underpaidMonths: cases.length,
    trials: trials.length,
    trialsWithWrongUsedField: count((t) => t.wrongUsedFields.length > 0),
    falsePaidInFullNoGate: count((t) => t.verdictNoGate === "paid_in_full"),
    falsePaidInFullByGate: Object.fromEntries(gates.map((g) => [g.method, count((t) => t.verdictByGate[g.method] === "paid_in_full")])),
    verdictChangedNoGate: count((t) => t.verdictNoGate !== "underpaid"),
    needsCheckByGate: Object.fromEntries(gates.map((g) => [g.method, count((t) => t.verdictByGate[g.method] === "needs_check")])),
    engineVerdictOnTruthByCaseType: engineMismatch,
    trialList: trials,
  };
}

function worstErrors(rows: Row[], n = 10) {
  return rows
    .filter((r) => r.status === "wrong")
    .sort((a, b) => Number(b.critical) - Number(a.critical) || b.c1 - a.c1)
    .slice(0, n)
    .map((r) => ({
      critical: r.critical,
      docId: r.docId,
      split: r.split,
      style: r.style,
      ink: r.ink,
      field: r.field,
      truth: r.truth,
      reading: r.v1,
      confidence: r.c1,
      reading2: r.v2 ?? null,
      readingsAgree: r.v2 !== undefined && r.v2 !== null && r.v1 !== null && valuesEqual(r.kind, r.v1, r.v2),
    }));
}

function costOf(modelKey: ModelKey, docs: SampleDocTruth[]) {
  let calls = 0;
  let cost = 0;
  let inTok = 0;
  let outTok = 0;
  const modes = new Set<string>();
  for (const d of docs)
    for (const r of [1, 2]) {
      const s = load(modelKey, d.id, r);
      if (!s) continue;
      calls++;
      cost += s.costUsd;
      inTok += s.usage.inputTokens;
      outTok += s.usage.outputTokens;
      modes.add(s.mode);
    }
  return { calls, costUsd: cost, inputTokens: inTok, outputTokens: outTok, modes: [...modes] };
}

const r3 = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 1000);

function main() {
  fs.mkdirSync(RESULTS, { recursive: true });
  const docs = readingTestDocs();
  const testDocs = docs.filter((d) => d.split === "test");
  const models: Record<string, unknown> = {};
  const perModel: Record<string, ReturnType<typeof analyseModel>> = {};

  function analyseModel(key: ModelKey) {
    const { rows, missing } = rowsFor(key, docs);
    const testRows = rows.filter((r) => r.split === "test");
    const gate = gateAnalysis(rows);
    const relRows = rows.filter((r) => r.critical);
    const rel = reliability(relRows.map((r) => ({ confidence: r.c1, correct: r.status === "correct" })));
    const relTest = reliability(testRows.filter((r) => r.critical).map((r) => ({ confidence: r.c1, correct: r.status === "correct" })));
    const secondReadingAccuracy = share(
      rows.filter((r) => r.critical && r.v2 !== undefined).map((r) => ({ ...r, status: scoreField(r.kind, r.truth, r.v2 ?? null) })),
    );
    const agreeRate = (() => {
      const both = rows.filter((r) => r.critical && r.v2 !== undefined);
      const agree = both.filter((r) => r.v1 !== null && r.v2 !== null && valuesEqual(r.kind, r.v1, r.v2!));
      return both.length ? agree.length / both.length : null;
    })();
    return {
      model: MODELS[key],
      missingReading1: missing,
      test: accuracyTables(testRows),
      all80: accuracyTables(rows),
      secondReadingCriticalAccuracyAll80: secondReadingAccuracy,
      criticalAgreementRateAll80: agreeRate,
      gate,
      reliabilityAll80Critical: rel,
      reliabilityTestCritical: relTest,
      worstErrors: worstErrors(rows),
      cost: costOf(key, docs),
      verdictFlips: verdictFlips(
        key,
        testDocs,
        gate.methods.map((m) => ({ method: m.method, threshold: m.threshold })),
      ),
      verdictFlipsAll80: verdictFlips(
        key,
        docs,
        gate.methods.map((m) => ({ method: m.method, threshold: m.threshold })),
      ),
    };
  }

  for (const key of ["mid", "small"] as ModelKey[]) {
    const any = docs.some((d) => fs.existsSync(responseFile(key, d.id, 1)));
    if (!any) continue;
    perModel[key] = analyseModel(key);
  }
  const mid = perModel.mid;
  if (!mid) throw new Error("no responses for the mid model; run the reading first");

  // Gate for the app: confidence or agreement only (the apps accept these two), fewest dangerous documents on calibration.
  const choices = mid.gate.methods
    .filter((m) => m.method === "confidence" || m.method === "agreement")
    .map((m) => ({ method: m.method, threshold: m.threshold, dangerous: m.calibration.dangerousAfter, acceptedShare: m.calibration.acceptedShare }));
  const rec = recommend(choices);
  const recGate = mid.gate.methods.find((m) => m.method === rec.method)!;

  for (const [k, v] of Object.entries(perModel)) {
    models[k] = {
      id: v.model,
      calls: v.cost.calls,
      costUsd: r3(v.cost.costUsd),
      criticalAccuracyTest: r3(v.test.criticalFields.accuracy),
      criticalCiTest: [r3(v.test.criticalFields.ciLow), r3(v.test.criticalFields.ciHigh)],
      criticalAccuracyAll80: r3(v.all80.criticalFields.accuracy),
      nCriticalTest: v.test.criticalFields.n,
      readingsPerDoc: v.cost.calls / docs.length,
    };
  }

  const c = mid.test.criticalFields;
  const totalCalls = Object.values(perModel).reduce((s, v) => s + v.cost.calls, 0);
  const totalCost = Object.values(perModel).reduce((s, v) => s + v.cost.costUsd, 0);
  const modes = [...new Set(Object.values(perModel).flatMap((v) => v.cost.modes))];
  const gateOut = (m: (typeof mid.gate.methods)[number]) => ({
    method: m.method,
    threshold: m.threshold,
    acceptedShare: r3(m.test.acceptedShare),
    acceptedAccuracy: r3(m.test.acceptedAccuracy),
    sentToPersonShare: r3(m.test.sentToPersonShare),
    dangerousBefore: m.test.dangerousBefore,
    dangerousAfter: m.test.dangerousAfter,
    n: m.test.n,
    docs: m.test.docs,
    acceptedWrongFields: m.test.acceptedWrong,
    reachedTargetOnCalibration: m.reachedTargetOnCalibration,
    calibration: {
      acceptedShare: r3(m.calibration.acceptedShare),
      acceptedAccuracy: r3(m.calibration.acceptedAccuracy),
      dangerousBefore: m.calibration.dangerousBefore,
      dangerousAfter: m.calibration.dangerousAfter,
      n: m.calibration.n,
    },
  });

  const chartPath = "experiments/paytrail-reading-test/results/chart-accuracy-by-style.png";
  const summary = {
    headline: {
      text: `On ${mid.test.docs} synthetic test documents, ${MODELS.mid} read ${c.correct} of ${c.n} critical fields correctly (${(c.accuracy * 100).toFixed(1)}%, 95% CI ${(c.ciLow * 100).toFixed(1)} to ${(c.ciHigh * 100).toFixed(1)}%). With the ${recGate.method} gate, ${recGate.test.dangerousAfter} of ${recGate.test.docs} test documents still had a wrong critical value accepted (${recGate.test.dangerousBefore} before the gate), and ${(recGate.test.sentToPersonShare * 100).toFixed(0)}% of critical fields went to a person.`,
      criticalAccuracy: r3(c.accuracy),
      ciLow: r3(c.ciLow),
      ciHigh: r3(c.ciHigh),
      n: c.n,
      docs: mid.test.docs,
      split: "test",
      model: MODELS.mid,
    },
    byStyle: mid.test.byStyle.map((s) => ({ style: s.style, accuracy: r3(s.accuracy), ciLow: r3(s.ciLow), ciHigh: r3(s.ciHigh), n: s.n, docs: s.docs, wrong: s.wrong, notRead: s.notRead })),
    byType: mid.test.byType.map((s) => ({ docType: s.docType, accuracy: r3(s.accuracy), ciLow: r3(s.ciLow), ciHigh: r3(s.ciHigh), n: s.n, docs: s.docs, wrong: s.wrong, notRead: s.notRead })),
    byInk: mid.test.byInk.map((s) => ({ ink: s.ink, accuracy: r3(s.accuracy), ciLow: r3(s.ciLow), ciHigh: r3(s.ciHigh), n: s.n, docs: s.docs, wrong: s.wrong, notRead: s.notRead })),
    fieldAccuracy: {
      split: "test",
      all: { accuracy: r3(mid.test.allFields.accuracy), ciLow: r3(mid.test.allFields.ciLow), ciHigh: r3(mid.test.allFields.ciHigh), n: mid.test.allFields.n, wrong: mid.test.allFields.wrong, notRead: mid.test.allFields.notRead },
      critical: { accuracy: r3(c.accuracy), ciLow: r3(c.ciLow), ciHigh: r3(c.ciHigh), n: c.n, wrong: c.wrong, notRead: c.notRead },
      text: { accuracy: r3(mid.test.textFields.accuracy), ciLow: r3(mid.test.textFields.ciLow), ciHigh: r3(mid.test.textFields.ciHigh), n: mid.test.textFields.n, wrong: mid.test.textFields.wrong, notRead: mid.test.textFields.notRead },
    },
    gate: {
      ...gateOut(recGate),
      why: `Fewest documents with a wrong critical value accepted on the calibration split (${choices.map((x) => `${x.method} ${x.dangerous}`).join(", ")}); a tie goes to the larger accepted share.`,
      noGate: { dangerous: mid.gate.noGate.test.dangerousBefore, docs: mid.gate.noGate.test.docs },
      compared: mid.gate.methods.map(gateOut),
      confidenceSweep: mid.gate.sweep.map((w) => ({
        threshold: w.threshold,
        calibration: { acceptedShare: r3(w.calibration.acceptedShare), acceptedAccuracy: r3(w.calibration.acceptedAccuracy), dangerousAfter: w.calibration.dangerousAfter },
        test: { acceptedShare: r3(w.test.acceptedShare), acceptedAccuracy: r3(w.test.acceptedAccuracy), dangerousAfter: w.test.dangerousAfter, n: w.test.n },
      })),
    },
    safety: {
      documentLevelDefinition:
        "A document is dangerous when at least one critical field has a wrong (non-null) value that would be used. Before the gate every non-null value is used. After the gate only accepted values are used. A null value is never used: it goes to a person.",
      verdictFlips: (() => {
        const v = mid.verdictFlips;
        const { trialList, ...rest } = v;
        return rest;
      })(),
      verdictFlipsOtherRuns: Object.fromEntries(
        Object.entries(perModel).flatMap(([k, v]) => {
          const strip = (x: typeof v.verdictFlips) => {
            const { trialList, engineVerdictOnTruthByCaseType, definition, ...rest } = x;
            return rest;
          };
          const out: [string, unknown][] = [[`${k}-all80-docs`, strip(v.verdictFlipsAll80)]];
          if (k !== "mid") out.push([`${k}-test-docs`, strip(v.verdictFlips)]);
          return out;
        }),
      ),
    },
    reliability: {
      note: "Model confidence (reading 1) against actual accuracy, critical fields, all 80 documents of the mid model.",
      bins: mid.reliabilityAll80Critical.map((b) => ({ ...b, meanConfidence: r3(b.meanConfidence), accuracy: r3(b.accuracy) })),
    },
    worstErrors: [
      ...mid.worstErrors.map((e) => ({ model: MODELS.mid, ...e })),
      ...(perModel.small?.worstErrors ?? []).filter((e) => e.critical).map((e) => ({ model: MODELS.small, ...e })),
    ].slice(0, Math.max(10, mid.worstErrors.length)),
    worstErrorsNote: "All 80 documents, reading 1. Mid model errors first (critical fields first, then text), sorted by the model's own confidence; then small model critical errors.",
    models,
    calls: totalCalls,
    costUsd: r3(totalCost),
    mode: modes.join(","),
    date: new Date().toISOString().slice(0, 10),
    limits: [
      "The documents are synthetic: rendered in a browser, then given photo effects. No real paper, folds, stains, glare or real phone cameras.",
      "Handwriting is a system handwriting font (Bradley Hand, Noteworthy, Marker Felt), which is far easier than real handwriting. The numbers are an upper limit for real documents.",
      `Small sample: ${mid.test.docs} test documents, 8 for each style, so the by-style intervals are wide.`,
      "One model family (Anthropic). Two models, one prompt (the app's readDocument), no prompt tuning.",
      "Published reference for contrast (source A10 in the PayTrail attack note): the best general model read 79% to 81% of fields on real handwritten records, and 95% to 97% after fine-tuning.",
      "The second reading uses the same prompt at the default temperature, so the two readings are not fully independent; agreement can hide a shared mistake.",
      "The verdict-flip step substitutes one document at a time and takes the line classification as perfect.",
      "The calibration split had no wrong critical value for the mid model, so the threshold rule had little to learn from. Thresholds must be above 0.5 (the reader's prompt calls 0.5 or less unclear); without that floor the rule picks t = 0.",
    ],
    chartPath,
    charts: [chartPath, "experiments/paytrail-reading-test/results/chart-gate.png"],
  };

  fs.writeFileSync(path.join(RESULTS, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  fs.writeFileSync(path.join(RESULTS, "gate.json"), JSON.stringify({ method: rec.method, threshold: rec.threshold }, null, 2) + "\n");
  fs.writeFileSync(path.join(RESULTS, "details.json"), JSON.stringify(perModel, null, 2) + "\n");
  console.log(summary.headline.text);
  console.log(`gate.json: ${JSON.stringify({ method: rec.method, threshold: rec.threshold })}`);
  console.log(`calls ${totalCalls}, cost US$${totalCost.toFixed(4)}, mode ${summary.mode}`);
}

main();
