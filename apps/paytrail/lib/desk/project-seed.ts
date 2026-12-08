// Sample project, synthetic data. Deterministic: the same seed gives the same project.
// 14 subcontractors, 620 workers, September to November 2026. Required pay comes from computeMonth (@mt/pay-rules).
import type { PayLineCategory } from "@mt/schemas";
import { computeMonth, round2, type SubcontractorMonth, type SubWorkerMonth } from "./deps.ts";

export const PROJECT_SEED = 20261208;
export const PROJECT_MONTHS = ["2026-09", "2026-10", "2026-11"] as const;
export const PROJECT_NAME = "Tembusu Lane mixed development, Block C (sample project)";

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Per month (Sep, Oct, Nov): the story knobs of one subcontractor.
interface Story {
  late: [number, number, number]; // share of workers paid after day 7
  cash: [number, number, number]; // share paid in cash
  otPaid: [number, number, number]; // paid overtime / attendance overtime
  short: [number, number, number]; // share of workers paid S$40 to S$120 short
  unclear: [number, number, number]; // share of payslips with an unclear deduction
  notReceived: [number, number, number]; // share of confirmations that say "not received"
}

const calm: Story = { late: [0, 0, 0], cash: [0, 0, 0], otPaid: [1, 1, 1], short: [0, 0, 0], unclear: [0, 0, 0], notReceived: [0.02, 0.02, 0.02] };

export interface SubSpec {
  id: string;
  name: string;
  trade: string;
  crew: number;
  story: Story;
  storyNote: string; // what the seed planted, for the test and the demo notes
}

const S = (o: Partial<Story>): Story => ({ ...calm, ...o });

export const SUBS: SubSpec[] = [
  { id: "SC01", name: "Ardenvale Formwork Pte Ltd", trade: "Formwork", crew: 111, story: S({}), storyNote: "green" },
  { id: "SC02", name: "Kestrelmoor Rebar Pte Ltd", trade: "Rebar", crew: 92, story: S({ otPaid: [0.58, 0.6, 0.58], notReceived: [0.18, 0.2, 0.27] }), storyNote: "red: paid overtime 40% below attendance" },
  { id: "SC03", name: "Pellbrook M&E Pte Ltd", trade: "M&E", crew: 80, story: S({}), storyNote: "green" },
  { id: "SC04", name: "Larchgate Scaffold Pte Ltd", trade: "Scaffold", crew: 66, story: S({ late: [0, 0.12, 0.17], notReceived: [0.02, 0.06, 0.27] }), storyNote: "drift: green, amber, red" },
  { id: "SC05", name: "Corrowind Piling Pte Ltd", trade: "Piling", crew: 56, story: S({ late: [0.04, 0.33, 0.33] }), storyNote: "red: 18 workers paid after day 7, two months running" },
  { id: "SC06", name: "Hollinsby Tiling Pte Ltd", trade: "Tiling", crew: 48, story: S({ late: [0, 0, 0.13] }), storyNote: "amber: late pay once" },
  { id: "SC07", name: "Saltreach Plumbing Pte Ltd", trade: "Plumbing", crew: 42, story: S({}), storyNote: "green" },
  { id: "SC08", name: "Duneholt Steel Erection Pte Ltd", trade: "Steel erection", crew: 34, story: S({ cash: [0, 0, 0.7], notReceived: [0.02, 0.03, 0.3] }), storyNote: "red: switch from bank to cash" },
  { id: "SC09", name: "Wrenfield Painting Pte Ltd", trade: "Painting", crew: 28, story: S({ unclear: [0.1, 0.25, 0.3] }), storyNote: "amber: unclear deductions" },
  { id: "SC10", name: "Marrowby Glazing Pte Ltd", trade: "Glazing", crew: 22, story: S({}), storyNote: "green" },
  { id: "SC11", name: "Ostley Waterproofing Pte Ltd", trade: "Waterproofing", crew: 14, story: S({ short: [0, 0.07, 0.15] }), storyNote: "amber: some workers paid short" },
  { id: "SC12", name: "Fernhallow Drywall Pte Ltd", trade: "Drywall", crew: 12, story: S({}), storyNote: "green" },
  { id: "SC13", name: "Quenby Lifts Pte Ltd", trade: "Lift installation", crew: 9, story: S({}), storyNote: "green, crew under 10" },
  { id: "SC14", name: "Thistlecombe Signage Pte Ltd", trade: "Signage", crew: 6, story: S({ late: [0, 0, 0.17] }), storyNote: "amber, crew under 10" },
];

export interface SeedWorkerMonth extends SubWorkerMonth {
  daysWorked: number;
  basic: number;
  method: "bank" | "cash";
}

export interface SeedSubMonth extends SubcontractorMonth {
  workers: SeedWorkerMonth[];
}

export interface SeedSub extends SubSpec {
  months: SeedSubMonth[];
}

export interface SeedProject {
  name: string;
  seed: number;
  sample: true;
  months: readonly string[];
  subs: SeedSub[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (month: string) => {
  const [y, m] = month.split("-").map(Number);
  return `${month}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
};
const nextMonthDay = (month: string, day: number) => {
  const [y, m] = month.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return `${ny}-${pad(nm)}-${pad(day)}`;
};

// Picks exactly round(share x n) workers, in a seeded order.
function pickSet(rand: () => number, n: number, share: number): Set<number> {
  const k = Math.round(share * n);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return new Set(idx.slice(0, k));
}

export function generateProject(seed = PROJECT_SEED): SeedProject {
  const rand = mulberry32(seed);
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];

  let serial = 0;
  const subs: SeedSub[] = SUBS.map((spec) => {
    // A worker keeps his salary through the three months.
    const people = Array.from({ length: spec.crew }, () => ({
      id: `PW-${String(++serial).padStart(4, "0")}`,
      basic: int(55, 90) * 10,
      allowances: pick([0, 0, 50, 100]),
      housing: pick([0, 80, 120]),
    }));
    const months: SeedSubMonth[] = PROJECT_MONTHS.map((month, mi) => {
      const st = spec.story;
      const lateSet = pickSet(rand, spec.crew, st.late[mi]);
      const cashSet = pickSet(rand, spec.crew, st.cash[mi]);
      const shortSet = pickSet(rand, spec.crew, st.short[mi]);
      const unclearSet = pickSet(rand, spec.crew, st.unclear[mi]);
      const end = lastDay(month);
      const workers: SeedWorkerMonth[] = people.map((p, wi) => {
        const daysWorked = int(22, 26);
        const restDaysWorked = pick([0, 0, 1, 1, 2]);
        const attOt = int(30, 72);
        const paidOt = st.otPaid[mi] >= 1 ? attOt : Math.round(attOt * st.otPaid[mi] * 2) / 2;
        const ipa = { basicMonthlySalary: p.basic, fixedMonthlyAllowances: p.allowances, housingDeduction: p.housing, otherMonthlyDeductions: 0 };
        const slip = p.housing > 0 ? [{ label: "Dormitory", amount: p.housing, side: "deduction" as const, category: "deduction_accommodation" as PayLineCategory }] : [];
        const base = {
          ipa,
          payslipLines: slip,
          bankCredit: null,
          salaryPeriod: { start: `${month}-01`, end },
          lowConfidenceFields: [],
        };
        const required = computeMonth({ ...base, hours: { kind: "totals", daysWorked, overtimeHours: attOt, restDaysWorked, publicHolidaysWorked: 0 } }).requiredNet;
        let amount = paidOt === attOt ? required : computeMonth({ ...base, hours: { kind: "totals", daysWorked, overtimeHours: paidOt, restDaysWorked, publicHolidaysWorked: 0 } }).requiredNet;
        if (shortSet.has(wi)) amount = round2(amount - int(4, 12) * 10);
        const day = lateSet.has(wi) ? int(9, 20) : int(3, 7);
        const date = nextMonthDay(month, day);
        const cash = cashSet.has(wi);
        const deductionCategories: PayLineCategory[] = [];
        if (p.housing > 0) deductionCategories.push("deduction_accommodation");
        if (unclearSet.has(wi)) deductionCategories.push("unclear");
        return {
          workerId: p.id,
          requiredPay: required,
          attendanceOvertimeHours: attOt,
          paidOvertimeHours: paidOt,
          payment: cash ? { method: "cash" as const, amount, date } : { method: "bank" as const, amount, date },
          deductionCategories,
          daysWorked,
          basic: p.basic,
          method: cash ? ("cash" as const) : ("bank" as const),
        };
      });
      // About 70% of workers answer; "not received" share from the story.
      const answered = Math.round(spec.crew * 0.7);
      const notReceived = Math.round(answered * st.notReceived[mi]);
      return { month, salaryPeriodEnd: end, workers, confirmations: { received: answered - notReceived, notReceived } };
    });
    return { ...spec, months };
  });
  return { name: PROJECT_NAME, seed, sample: true, months: PROJECT_MONTHS, subs };
}
