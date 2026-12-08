// Synthetic world of fictional workers. SAMPLE DATA ONLY. All names of people and firms are invented.
import type { PayLine, TimecardDay } from "@mt/schemas";

export type CaseType =
  | "paid_correctly"
  | "overtime_underpaid"
  | "banned_deduction"
  | "vague_deduction"
  | "late_payment"
  | "payslip_hours_below_timecard"
  | "no_payslip"
  | "cash_payment";

export const PROBLEM_CASES: CaseType[] = [
  "overtime_underpaid",
  "banned_deduction",
  "vague_deduction",
  "late_payment",
  "payslip_hours_below_timecard",
  "no_payslip",
  "cash_payment",
];

export type Nationality = "Bangladesh" | "India" | "Myanmar" | "China";

export interface LabelAmount {
  label: string;
  amount: number;
}

export interface IpaValues {
  refNo: string;
  issueDate: string;
  basicMonthlySalary: number;
  allowances: LabelAmount[];
  fixedMonthlyAllowances: number;
  fixedMonthlySalary: number;
  housingDeduction: number;
  otherDeductions: LabelAmount[];
  otherMonthlyDeductions: number;
}

// Group tells which payslip total a line belongs to. Not part of PayLine.
export type LineGroup = "basic" | "allowance" | "additional" | "overtime" | "deduction";

export interface PayslipTruth {
  employerName: string;
  employeeName: string;
  paymentDate: string;
  salaryPeriodStart: string;
  salaryPeriodEnd: string;
  basicSalary: number;
  allowancesTotal: number;
  additionalPaymentsTotal: number;
  overtimeHours: number;
  overtimePay: number;
  deductionsTotal: number;
  netPay: number;
  lines: (PayLine & { group: LineGroup })[];
}

export interface BankTruth {
  creditAmount: number;
  creditDate: string;
  payerName: string;
  accountLast4: string;
  bankName: string;
}

export interface MonthTruth {
  month: string; // YYYY-MM
  caseType: CaseType;
  days: TimecardDay[];
  daysWorked: number;
  totalOvertimeHours: number;
  restDaysWorked: number;
  absentDays: number;
  // What the generator computes as correct pay (its own assumptions, see README). pay-rules is the authority.
  expected: {
    hourlyBasicRate: number;
    overtimeRate: number;
    overtimePay: number;
    restDayPay: number;
    absenceDeduction: number;
    netPay: number;
  };
  payslip: PayslipTruth | null;
  bank: BankTruth | null;
  paidInCash: boolean;
  actualPaymentDate: string;
  docIds: string[];
}

export interface Worker {
  id: string;
  name: string;
  nationality: Nationality;
  employerName: string;
  occupation: string;
  workerRef: string;
  ipa: IpaValues;
  bankName: string;
  accountLast4: string;
  months: MonthTruth[];
  ipaDocIds: string[];
  demo?: "rahim" | "correct" | "lowconf";
  sample: true;
}

// ---------- RNG ----------
export function makeRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng = {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
    range: (lo: number, hi: number) => lo + next() * (hi - lo),
    shuffle: <T>(arr: T[]): T[] => {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
  return rng;
}
export type Rng = ReturnType<typeof makeRng>;

export const round2 = (n: number) => Math.round(n * 100) / 100;

// ---------- Name and firm lists (invented) ----------
const BD_FIRST = ["Abdul", "Rafiq", "Jahid", "Shohel", "Mizan", "Nurul", "Kamal", "Sabbir", "Anwar", "Faruk", "Habib", "Monir"];
const BD_LAST = ["Sarkarpur", "Bhuiyandi", "Talukmia", "Chowdhar", "Mollakhan", "Patwarim", "Shikdaroy", "Munshigan"];
const IN_FIRST = ["Murugan", "Selvam", "Karthik", "Rajesh", "Senthil", "Prakash", "Vijay", "Arun", "Ganesh", "Balaji"];
const IN_LAST = ["Pandiraj", "Velmurugar", "Annamalaiyan", "Kathirvelan", "Sundaravel", "Ilangovar", "Maruthamani"];
const MM_SYL = ["Aung", "Kyaw", "Zaw", "Min", "Htet", "Naing", "Soe", "Thura", "Lin", "Myo", "Win", "Hein", "Thet", "Paing"];
const CN_LAST = ["Liu", "Chen", "Wang", "Huang", "Zhao", "Sun", "Zhou", "Xu"];
const CN_GIVEN = ["Jianhua", "Haoyu", "Weiming", "Guoqiang", "Zhenbo", "Liangyu", "Dexin", "Mingrui", "Shaolin", "Yuntao"];

export const EMPLOYERS = [
  "Quillbrook Construction Pte Ltd",
  "Zentravale Engineering Pte Ltd",
  "Corbelline M&E Services Pte Ltd",
  "Halvorsea Marine Works Pte Ltd",
  "Brindlemoor Builders Pte Ltd",
  "Fenwatch Scaffold Pte Ltd",
  "Oakmere Process Engineering Pte Ltd",
  "Torvanne Steel Works Pte Ltd",
];

const OCCUPATIONS = [
  "Construction worker",
  "Steel rebar worker",
  "Scaffolder",
  "Pipe fitter",
  "Welder",
  "General worker",
  "Formwork carpenter",
  "Marine fitter",
];

const BANKS = ["Lionbay Bank", "Straitsway Bank"];

const ALLOWANCE_LABELS = ["Transport allowance", "Meal allowance", "Site allowance", "Attendance allowance", "Phone allowance"];
const IPA_OTHER_DEDUCTIONS = ["Meals", "Utilities", "Transport"];

export const BANNED_LABELS = ["Levy", "Work permit renewal", "Security bond", "Medical insurance", "Agent fee", "Repatriation fund"];
export const VAGUE_LABELS = ["Deduction for other", "Misc", "Site claim", "Others", "Adjustment", "Sundry"];
const HOUSING_LABELS = ["Accommodation", "Dormitory", "Housing"];
const ADDITIONAL_LABELS = ["Productivity incentive", "Safety bonus"];

function makeName(rng: Rng, nat: Nationality): string {
  switch (nat) {
    case "Bangladesh":
      return `${rng.pick(BD_FIRST)} ${rng.pick(BD_LAST)}`;
    case "India":
      return `${rng.pick(IN_FIRST)} ${rng.pick(IN_LAST)}`;
    case "Myanmar": {
      const s = rng.shuffle(MM_SYL);
      return `${s[0]} ${s[1]} ${s[2]}`;
    }
    case "China":
      return `${rng.pick(CN_LAST)} ${rng.pick(CN_GIVEN)}`;
  }
}

// ---------- Dates ----------
export const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const dow = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
const nextMonth = (y: number, m: number) => (m === 12 ? [y + 1, 1] : [y, m + 1]);

// ---------- IPA ----------
function makeIpa(rng: Rng, idx: number): IpaValues {
  const basic = rng.int(10, 22) * 50 + (rng.chance(0.3) ? 20 : 0); // 500 to 1120, clamp below
  const basicMonthlySalary = Math.min(1100, basic);
  const nAllow = rng.pick([0, 1, 1, 2]);
  const allowances = rng
    .shuffle(ALLOWANCE_LABELS)
    .slice(0, nAllow)
    .map((label) => ({ label, amount: rng.int(2, 15) * 10 }));
  const fixedMonthlyAllowances = round2(allowances.reduce((s, a) => s + a.amount, 0));
  const housingDeduction = rng.chance(0.65) ? rng.int(5, 25) * 10 : 0;
  const nOther = rng.pick([0, 0, 1, 2]);
  const otherDeductions = rng
    .shuffle(IPA_OTHER_DEDUCTIONS)
    .slice(0, nOther)
    .map((label) => ({ label, amount: rng.int(2, 12) * 10 }));
  const otherMonthlyDeductions = round2(otherDeductions.reduce((s, a) => s + a.amount, 0));
  return {
    refNo: `SAMPLE-IPA-${2026}${pad(rng.int(1, 12))}-${String(10000 + idx * 137 + rng.int(0, 99)).padStart(6, "0")}`,
    issueDate: iso(2026, rng.int(1, 7), rng.int(1, 28)),
    basicMonthlySalary,
    allowances,
    fixedMonthlyAllowances,
    fixedMonthlySalary: round2(basicMonthlySalary + fixedMonthlyAllowances),
    housingDeduction,
    otherDeductions,
    otherMonthlyDeductions,
  };
}

// ---------- Time card ----------
function hhmm(totalMin: number) {
  return `${pad(Math.floor(totalMin / 60))}:${pad(totalMin % 60)}`;
}

export interface DayPlan {
  absentDays: number;
  restDaysWorked: number;
  totalOvertime: number;
}

export function makeDays(rng: Rng, y: number, m: number, plan: DayPlan): TimecardDay[] {
  const n = daysInMonth(y, m);
  const days: TimecardDay[] = [];
  const sundays: number[] = [];
  const workdays: number[] = [];
  for (let d = 1; d <= n; d++) (dow(y, m, d) === 0 ? sundays : workdays).push(d);
  const absent = new Set(rng.shuffle(workdays).slice(0, plan.absentDays));
  const restWorked = new Set(rng.shuffle(sundays).slice(0, plan.restDaysWorked));
  const normalWorked = workdays.filter((d) => !absent.has(d));
  // distribute overtime in 0.5 h steps, max 4 h a day
  const ot = new Map<number, number>(normalWorked.map((d) => [d, 0]));
  let left = plan.totalOvertime;
  let guard = 0;
  while (left > 0 && guard++ < 10000) {
    const d = rng.pick(normalWorked);
    const cur = ot.get(d)!;
    const step = left >= 1 && rng.chance(0.7) ? 1 : 0.5;
    if (cur + step <= 4) {
      ot.set(d, cur + step);
      left = round2(left - step);
    }
  }
  for (let d = 1; d <= n; d++) {
    const isSun = dow(y, m, d) === 0;
    if (isSun && !restWorked.has(d)) {
      days.push({ day: d, timeIn: null, timeOut: null, overtimeHours: null, restDay: true });
    } else if (!isSun && absent.has(d)) {
      days.push({ day: d, timeIn: null, timeOut: null, overtimeHours: null });
    } else if (isSun) {
      days.push({ day: d, timeIn: "08:00", timeOut: "17:00", overtimeHours: 0, restDay: true });
    } else {
      const o = ot.get(d)!;
      const inMin = 8 * 60 + rng.pick([0, 0, 0, -5, -10, 5]);
      days.push({ day: d, timeIn: hhmm(inMin), timeOut: hhmm(17 * 60 + o * 60), overtimeHours: o });
    }
  }
  return days;
}

export function summarizeDays(days: TimecardDay[]) {
  const worked = days.filter((d) => d.timeIn !== null);
  return {
    daysWorked: worked.length,
    totalOvertimeHours: round2(worked.reduce((s, d) => s + (d.overtimeHours ?? 0), 0)),
    restDaysWorked: worked.filter((d) => d.restDay).length,
  };
}

// ---------- Pay ----------
export function computeExpected(ipa: IpaValues, y: number, m: number, sum: ReturnType<typeof summarizeDays>, absentDays: number) {
  const basic = ipa.basicMonthlySalary;
  const hourlyBasicRate = round2((12 * basic) / (52 * 44));
  const overtimeRate = round2(hourlyBasicRate * 1.5);
  const overtimePay = round2(overtimeRate * sum.totalOvertimeHours);
  const dailyRate = round2(basic / 26);
  const restDayPay = round2(2 * dailyRate * sum.restDaysWorked);
  let workingDays = 0;
  for (let d = 1; d <= daysInMonth(y, m); d++) if (dow(y, m, d) !== 0) workingDays++;
  const absenceDeduction = round2((basic / workingDays) * absentDays);
  const netPay = round2(
    basic + ipa.fixedMonthlyAllowances + overtimePay + restDayPay - ipa.housingDeduction - ipa.otherMonthlyDeductions - absenceDeduction,
  );
  return { hourlyBasicRate, overtimeRate, overtimePay, restDayPay, absenceDeduction, netPay };
}

export function finishPayslip(p: Omit<PayslipTruth, "basicSalary" | "allowancesTotal" | "additionalPaymentsTotal" | "overtimePay" | "deductionsTotal" | "netPay">): PayslipTruth {
  const sumG = (g: LineGroup) => round2(p.lines.filter((l) => l.group === g).reduce((s, l) => s + l.amount, 0));
  const basicSalary = sumG("basic");
  const allowancesTotal = sumG("allowance");
  const additionalPaymentsTotal = sumG("additional");
  const overtimePay = sumG("overtime");
  const deductionsTotal = sumG("deduction");
  return {
    ...p,
    basicSalary,
    allowancesTotal,
    additionalPaymentsTotal,
    overtimePay,
    deductionsTotal,
    netPay: round2(basicSalary + allowancesTotal + additionalPaymentsTotal + overtimePay - deductionsTotal),
  };
}

export function payerNameFor(rng: Rng, employer: string) {
  const up = employer.toUpperCase();
  return rng.pick([up, up.replace(" PTE LTD", " PTE. LTD."), up.split(" ").slice(0, 2).join(" ")]);
}

interface MonthBuild {
  y: number;
  m: number;
  caseType: CaseType;
}

function buildMonth(rng: Rng, w: Omit<Worker, "months" | "ipaDocIds">, mb: MonthBuild): MonthTruth {
  const { y, m, caseType } = mb;
  const absentDays = rng.pick([0, 0, 0, 0, 1, 2]);
  const restDaysWorked = rng.pick([0, 0, 1, 1, 2]);
  const totalOvertime = rng.int(20, 72);
  const days = makeDays(rng, y, m, { absentDays, restDaysWorked, totalOvertime });
  const sum = summarizeDays(days);
  const expected = computeExpected(w.ipa, y, m, sum, absentDays);
  const [ny, nm] = nextMonth(y, m);
  const onTime = iso(ny, nm, rng.int(1, 7));
  const actualPaymentDate = caseType === "late_payment" ? iso(ny, nm, rng.int(12, 25)) : onTime;
  const periodStart = iso(y, m, 1);
  const periodEnd = iso(y, m, daysInMonth(y, m));

  let payslip: PayslipTruth | null = null;
  const wantPayslip = caseType !== "no_payslip" && !(caseType === "cash_payment" && rng.chance(0.5));
  // bank / cash amount
  let paidAmount = expected.netPay;
  if (wantPayslip) {
    const lines: PayslipTruth["lines"] = [];
    lines.push({ label: rng.pick(["Basic salary", "Basic pay", "Basic"]), amount: w.ipa.basicMonthlySalary, side: "payment", group: "basic" });
    for (const a of w.ipa.allowances) lines.push({ label: a.label, amount: a.amount, side: "payment", group: "allowance" });
    let otHours = sum.totalOvertimeHours;
    let otPay = expected.overtimePay;
    if (caseType === "overtime_underpaid") {
      otPay = rng.chance(0.5) ? round2(expected.hourlyBasicRate * otHours) : round2(3 * otHours);
    } else if (caseType === "payslip_hours_below_timecard") {
      otHours = Math.max(0, otHours - rng.int(8, 20));
      otPay = round2(expected.overtimeRate * otHours);
    }
    lines.push({ label: rng.pick(["Overtime pay", "OT pay", "Overtime"]), amount: otPay, side: "payment", group: "overtime" });
    if (expected.restDayPay > 0)
      lines.push({ label: rng.pick(["Rest day pay", "Sunday work"]), amount: expected.restDayPay, side: "payment", group: "additional" });
    if (rng.chance(0.2))
      lines.push({ label: rng.pick(ADDITIONAL_LABELS), amount: rng.int(2, 10) * 10, side: "payment", group: "additional" });
    if (w.ipa.housingDeduction > 0)
      lines.push({ label: rng.pick(HOUSING_LABELS), amount: w.ipa.housingDeduction, side: "deduction", group: "deduction" });
    for (const d of w.ipa.otherDeductions) lines.push({ label: d.label, amount: d.amount, side: "deduction", group: "deduction" });
    if (expected.absenceDeduction > 0)
      lines.push({ label: `No-pay leave (${absentDays} day${absentDays > 1 ? "s" : ""})`, amount: expected.absenceDeduction, side: "deduction", group: "deduction" });
    if (caseType === "banned_deduction")
      lines.push({ label: rng.pick(BANNED_LABELS), amount: rng.int(3, 20) * 10, side: "deduction", group: "deduction" });
    if (caseType === "vague_deduction")
      lines.push({ label: rng.pick(VAGUE_LABELS), amount: rng.int(2, 12) * 10, side: "deduction", group: "deduction" });
    payslip = finishPayslip({
      employerName: w.employerName,
      employeeName: w.name,
      paymentDate: actualPaymentDate,
      salaryPeriodStart: periodStart,
      salaryPeriodEnd: periodEnd,
      overtimeHours: otHours,
      lines,
    });
    paidAmount = payslip.netPay;
  }
  const paidInCash = caseType === "cash_payment";
  const bank: BankTruth | null = paidInCash
    ? null
    : {
        creditAmount: paidAmount,
        creditDate: actualPaymentDate,
        payerName: payerNameFor(rng, w.employerName),
        accountLast4: w.accountLast4,
        bankName: w.bankName,
      };
  return {
    month: `${y}-${pad(m)}`,
    caseType,
    days,
    ...sum,
    absentDays,
    expected,
    payslip,
    bank,
    paidInCash,
    actualPaymentDate,
    docIds: [],
  };
}

const NATS: Nationality[] = ["Bangladesh", "India", "Myanmar", "China"];
const MONTHS: [number, number][] = [
  [2026, 9],
  [2026, 10],
  [2026, 11],
];

export function buildWorld(seed: number, nWorkers = 40): Worker[] {
  const rng = makeRng(seed);
  const shells = [] as Omit<Worker, "months" | "ipaDocIds">[];
  const used = new Set<string>();
  for (let i = 0; i < nWorkers; i++) {
    const nationality = NATS[i % 4];
    let name = makeName(rng, nationality);
    while (used.has(name)) name = makeName(rng, nationality);
    used.add(name);
    shells.push({
      id: `W${pad(i + 1).padStart(3, "0")}`,
      name,
      nationality,
      employerName: rng.pick(EMPLOYERS),
      occupation: rng.pick(OCCUPATIONS),
      workerRef: `SW-${String(1000 + i * 7).padStart(5, "0")}`,
      ipa: makeIpa(rng, i),
      bankName: rng.pick(BANKS),
      accountLast4: String(rng.int(1000, 9999)),
      sample: true,
    });
  }
  // months per worker: 1 to 3
  const monthCounts = shells.map(() => rng.pick([1, 2, 2, 3]));
  const total = monthCounts.reduce((s, n) => s + n, 0);
  const caseList: CaseType[] = [];
  for (let i = 0; i < total; i++) caseList.push(i % 2 === 0 ? "paid_correctly" : PROBLEM_CASES[(i >> 1) % PROBLEM_CASES.length]);
  const cases = rng.shuffle(caseList);
  let ci = 0;
  return shells.map((s, i) => {
    const ms = MONTHS.slice(3 - monthCounts[i]);
    const months = ms.map(([y, m]) => buildMonth(rng, s, { y, m, caseType: cases[ci++] }));
    return { ...s, months, ipaDocIds: [] };
  });
}

// ---------- Demo workers (fixed values) ----------
export function buildDemoWorkers(): Worker[] {
  const rng = makeRng(777);
  // 1. Rahim: basic 600, Nov 2026, 26 days, 52 OT hours, one rest day, late credit of S$700, vague deduction.
  const rahimIpa: IpaValues = {
    refNo: "SAMPLE-IPA-202603-004417",
    issueDate: "2026-03-12",
    basicMonthlySalary: 600,
    allowances: [],
    fixedMonthlyAllowances: 0,
    fixedMonthlySalary: 600,
    housingDeduction: 0,
    otherDeductions: [],
    otherMonthlyDeductions: 0,
  };
  const rahimShell = {
    id: "D001",
    name: "Rahim Uddin Talukmia",
    nationality: "Bangladesh" as const,
    employerName: "Quillbrook Construction Pte Ltd",
    occupation: "Construction worker",
    workerRef: "SW-90001",
    ipa: rahimIpa,
    bankName: "Lionbay Bank",
    accountLast4: "4821",
    sample: true as const,
  };
  const rDays = makeDays(rng, 2026, 11, { absentDays: 0, restDaysWorked: 1, totalOvertime: 52 });
  const rSum = summarizeDays(rDays);
  const rExp = computeExpected(rahimIpa, 2026, 11, rSum, 0);
  const rPayslip = finishPayslip({
    employerName: rahimShell.employerName,
    employeeName: rahimShell.name,
    paymentDate: "2026-12-07",
    salaryPeriodStart: "2026-11-01",
    salaryPeriodEnd: "2026-11-30",
    overtimeHours: 52,
    lines: [
      { label: "Basic salary", amount: 600, side: "payment", group: "basic" },
      { label: "Overtime pay", amount: 150, side: "payment", group: "overtime" },
      { label: "Deduction for other", amount: 50, side: "deduction", group: "deduction" },
    ],
  });
  const rahim: Worker = {
    ...rahimShell,
    demo: "rahim",
    ipaDocIds: [],
    months: [
      {
        month: "2026-11",
        caseType: "late_payment",
        days: rDays,
        ...rSum,
        absentDays: 0,
        expected: rExp,
        payslip: rPayslip,
        bank: { creditAmount: 700, creditDate: "2026-12-16", payerName: "QUILLBROOK CONSTRUCTION PTE LTD", accountLast4: "4821", bankName: "Lionbay Bank" },
        paidInCash: false,
        actualPaymentDate: "2026-12-16",
        docIds: [],
      },
    ],
  };

  const mkSimple = (id: string, name: string, nat: Nationality, employer: string, ipa: IpaValues, last4: string, demo: Worker["demo"], ot: number, rest: number): Worker => {
    const shell = { id, name, nationality: nat, employerName: employer, occupation: "Steel rebar worker", workerRef: `SW-9${id.slice(1)}`, ipa, bankName: "Straitsway Bank", accountLast4: last4, sample: true as const };
    const days = makeDays(rng, 2026, 11, { absentDays: 0, restDaysWorked: rest, totalOvertime: ot });
    const sum = summarizeDays(days);
    const exp = computeExpected(ipa, 2026, 11, sum, 0);
    const lines: PayslipTruth["lines"] = [{ label: "Basic salary", amount: ipa.basicMonthlySalary, side: "payment", group: "basic" }];
    for (const a of ipa.allowances) lines.push({ ...a, side: "payment", group: "allowance" });
    lines.push({ label: "Overtime pay", amount: exp.overtimePay, side: "payment", group: "overtime" });
    if (exp.restDayPay > 0) lines.push({ label: "Rest day pay", amount: exp.restDayPay, side: "payment", group: "additional" });
    if (ipa.housingDeduction > 0) lines.push({ label: "Accommodation", amount: ipa.housingDeduction, side: "deduction", group: "deduction" });
    for (const d of ipa.otherDeductions) lines.push({ ...d, side: "deduction", group: "deduction" });
    const payslip = finishPayslip({
      employerName: employer,
      employeeName: name,
      paymentDate: "2026-12-05",
      salaryPeriodStart: "2026-11-01",
      salaryPeriodEnd: "2026-11-30",
      overtimeHours: sum.totalOvertimeHours,
      lines,
    });
    return {
      ...shell,
      demo,
      ipaDocIds: [],
      months: [
        {
          month: "2026-11",
          caseType: "paid_correctly",
          days,
          ...sum,
          absentDays: 0,
          expected: exp,
          payslip,
          bank: { creditAmount: payslip.netPay, creditDate: "2026-12-05", payerName: employer.toUpperCase(), accountLast4: last4, bankName: "Straitsway Bank" },
          paidInCash: false,
          actualPaymentDate: "2026-12-05",
          docIds: [],
        },
      ],
    };
  };
  const ipa2: IpaValues = {
    refNo: "SAMPLE-IPA-202602-007731",
    issueDate: "2026-02-20",
    basicMonthlySalary: 850,
    allowances: [{ label: "Transport allowance", amount: 50 }],
    fixedMonthlyAllowances: 50,
    fixedMonthlySalary: 900,
    housingDeduction: 150,
    otherDeductions: [],
    otherMonthlyDeductions: 0,
  };
  const ipa3: IpaValues = {
    refNo: "SAMPLE-IPA-202604-002209",
    issueDate: "2026-04-03",
    basicMonthlySalary: 700,
    allowances: [],
    fixedMonthlyAllowances: 0,
    fixedMonthlySalary: 700,
    housingDeduction: 100,
    otherDeductions: [{ label: "Utilities", amount: 20 }],
    otherMonthlyDeductions: 20,
  };
  const correct = mkSimple("D002", "Arun Velmurugar", "India", "Brindlemoor Builders Pte Ltd", ipa2, "3307", "correct", 40, 0);
  const lowconf = mkSimple("D003", "Zaw Thet Paing", "Myanmar", "Torvanne Steel Works Pte Ltd", ipa3, "6150", "lowconf", 36, 1);
  return [rahim, correct, lowconf];
}
