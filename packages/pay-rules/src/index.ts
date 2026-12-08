export { RULES, type Rule } from "./rules.ts";
export {
  payCard,
  hourlyBasicRate,
  overtimeHourRate,
  dailyBasicRate,
  normalHoursPerDay,
  deductionLimitsFor,
  PAY_DEADLINE_RULE,
  DEFAULT_DAYS_PER_WEEK,
  type IpaValues,
  type PayCard,
  type ResultLine,
  type DeductionLimits,
} from "./payCard.ts";
export {
  computeMonth,
  salaryDueDate,
  overtimeDueDate,
  TOLERANCE,
  MAX_DAY_HOURS,
  MAX_MONTH_OVERTIME,
  WEEK_NORMAL_HOURS,
  MAX_CLEAR_DAY_HOURS,
  estimateWorkingDays,
  type MonthInput,
  type MonthResult,
  type DayEntry,
  type DayType,
  type HoursLog,
  type HoursTotals,
  type PayslipLine,
  type BankCredit,
  type Flag,
  type FlagCode,
  type DeductionDecision,
  type Verdict,
} from "./month.ts";
export { claimDeadlines, PRINCIPAL_CLAIM_DAYS, type ClaimDeadlineInput, type ClaimDeadlines } from "./claims.ts";
export {
  assessSubcontractor,
  THRESHOLDS,
  type SubcontractorMonth,
  type SubWorkerMonth,
  type SubcontractorAssessment,
  type SubcontractorSignals,
  type Level,
} from "./subcontractor.ts";
export { explain, fill, TEMPLATES, type Sentence, type SentenceKey } from "./explain.ts";
export { money, round2, monthName } from "./util.ts";
