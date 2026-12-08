# @mt/pay-rules

A deterministic pay rules engine for Singapore Work Permit holders who are workmen under Employment Act Part 4.
Pure TypeScript. No model calls. No network. Only dependency: `@mt/schemas`.

- Money is in SGD. Each line is rounded to cents. Rates are kept unrounded and shown with 4 decimals in formula text.
- Dates are `"YYYY-MM-DD"` strings, computed in UTC.
- Each computed line and each flag has a `ruleId`. `RULES[ruleId]` gives the title, the rule in plain words, the legal source, a link and `verified`.
- Tests: `pnpm vitest run packages/pay-rules` (174 tests in 5 files). Types: `npx tsc --noEmit -p packages/pay-rules`.

## Exports

### `RULES: Record<string, Rule>`

```ts
interface Rule { id: string; title: string; plain: string; source: string; url: string; verified: boolean; note?: string }
RULES.overtime_rate.plain // "Each overtime hour is paid at least 1.5 times your hourly basic rate."
RULES.public_holiday.verified // false: show "check this rule with MOM's page"
RULES.tadm_claim.note // "check the TADM page" (verified false)
```

### `payCard(ipa: IpaValues): PayCard`

```ts
interface IpaValues {
  basicMonthlySalary: number; fixedMonthlyAllowances: number;
  housingDeduction: number; otherMonthlyDeductions: number;
  daysPerWeek?: number; // default 6
}
interface PayCard {
  basicMonthlySalary; fixedMonthlyAllowances; fixedMonthlySalary; declaredDeductions; expectedNetWithoutOvertime;
  hourlyBasicRate; overtimeHourRate; dailyBasicRate; // unrounded numbers
  daysPerWeek; normalHoursPerDay; payDeadlineRule: string;
  deductionLimits: { base; damageOrLoss; accommodationAndAmenities; advanceOrLoanInstalment; total };
  lines: ResultLine[];
}
interface ResultLine { label: string; amount: number; formula: string; ruleId: string }

payCard({ basicMonthlySalary: 600, fixedMonthlyAllowances: 0, housingDeduction: 0, otherMonthlyDeductions: 0 })
// hourlyBasicRate 3.1469..., overtimeHourRate 4.7203..., dailyBasicRate 23.0769... (600 / 26)
// deductionLimits { base: 600, damageOrLoss: 150, accommodationAndAmenities: 150, advanceOrLoanInstalment: 150, total: 300 }
```

Formulas:
- Hourly basic rate = (12 x monthly basic) / (52 x 44). Source: MOM, Hours of work, overtime and rest days.
- Overtime hour rate = 1.5 x hourly basic rate. Allowances are not in the base.
- Daily basic rate = (12 x monthly basic) / (52 x days worked per week). This is MOM's formula for a monthly-rated employee (rest day pay). Not checked in the research: `RULES.daily_basic_rate.verified` is `false`.
- Deduction limits on the pay card use the fixed monthly salary (basic + fixed allowances) as "one month's salary".

### `computeMonth(input: MonthInput): MonthResult`

```ts
interface MonthInput {
  ipa: IpaValues;
  hours: HoursLog | HoursTotals;
  payslipLines: PayslipLine[];          // PayLine & { category: PayLineCategory }; ClassifiedPayLine fits
  bankCredit: { amount: number; date: string; method?: "bank" | "cash" } | null;  // null = nothing received
  salaryPeriod: { start: string; end: string };
  lowConfidenceFields: string[];
  livesInDormitory?: boolean;
  today?: string;                       // for days late when nothing was received
}
interface HoursLog { kind: "log"; days: DayEntry[]; workingDaysInMonth?: number }
interface DayEntry {
  date: string; type: "work" | "rest_day" | "public_holiday" | "off" | "unpaid_absence";
  start?: string; end?: string; breakMinutes?: number;   // "HH:MM"; end before start = past midnight
                                                         // end equal to start, or more than 16 h: 0 h + flag day_hours_unclear
  atWorkerRequest?: boolean;                             // rest day only; default false (employer's request)
}
interface HoursTotals {
  kind: "totals"; daysWorked: number;     // work days only: not rest days or public holidays worked
  overtimeHours: number;
  restDaysWorked: number;                 // each counted as more than half a day (2 days' pay)
  restDaysWorkedHalfOrLess?: number;      // 1 day's pay each
  publicHolidaysWorked: number;           // 1 extra day's pay each
  unpaidAbsenceDays?: number;
  workingDaysInMonth?: number;            // give it when unpaidAbsenceDays > 0; else estimated (see step 5)
}
interface MonthResult {
  lines: ResultLine[];                    // pay lines, then allowed deductions as negative lines
  deductions: DeductionDecision[];        // each payslip deduction: amount, allowed, flagged, disallowed, ruleId, note
  requiredGross; allowedDeductions; flaggedDeductions; disallowedDeductions;
  flaggedDeductionsWithinCap?;            // part of flaggedDeductions under the 50% total cap
  requiredNet; requiredNetIfFlaggedAllowed; paid;   // ...IfFlaggedAllowed = requiredNet - flaggedDeductionsWithinCap
  difference;                             // requiredNet - paid; more than 0 = the worker is owed money
  differenceIfFlaggedAllowed;
  latePayment: { salaryDueDate; overtimeDueDate; salaryDaysLate: number | null; overtimeDaysLate: number | null };
  paidLate: boolean;                      // a payment was received and salary or overtime pay came after its deadline
  daysWorked; normalHours: number | null; overtimeHours;
  flags: Flag[];                          // { code, severity, message, ruleId, values? }
  verdict: "underpaid" | "paid_in_full" | "overpaid" | "needs_check";
}

computeMonth({
  ipa: { basicMonthlySalary: 600, fixedMonthlyAllowances: 0, housingDeduction: 0, otherMonthlyDeductions: 0 },
  hours: { kind: "totals", daysWorked: 26, overtimeHours: 52, restDaysWorked: 0, publicHolidaysWorked: 0 },
  payslipLines: [],
  bankCredit: { amount: 700, date: "2026-12-05" },
  salaryPeriod: { start: "2026-11-01", end: "2026-11-30" },
  lowConfidenceFields: [],
})
// Overtime line: 245.45, formula "52 h x S$4.7203 (1.5 x S$3.1469)"
// requiredGross 845.45, paid 700, difference 145.45, verdict "underpaid"
```

What it does, in order:
1. Required pay = fixed monthly salary (basic + fixed allowances), minus the unpaid absence cut, plus overtime, rest day pay, public holiday pay, plus any `other_allowance` line on the payslip (an allowance the employer showed is taken as owed).
2. Day log: per day, hours = end - start - break. On a work day, hours above 8 (9 if `daysPerWeek <= 5`) are overtime. Per Monday-to-Sunday week, normal hours above 44 also become overtime. Rest day and public holiday hours do not count toward the 44.
3. Rest day: at the employer's request (the default, stated in the line formula), half a day or less (up to 4 hours) = 1 day's basic pay; more = 2 days' basic pay; hours above the normal day are overtime. At the worker's request: half a day or less = half a day's pay; more = 1 day's pay.
4. Public holiday worked: 1 extra day's basic pay plus overtime above the normal day. Raises `rule_not_verified`.
5. Unpaid absence: cut = (fixed monthly salary / working days in the month) x days absent. Working days default: work + unpaid absence + public holiday entries (log). Totals input without `workingDaysInMonth`: estimated from the salary period with `estimateWorkingDays(period, daysPerWeek)` (days in the period minus Sundays for a 6-day week; minus Saturdays and Sundays for 5 days; half of each Saturday for 5.5), with flag `working_days_estimated`. Example: November 2026, 6-day week = 25 working days. A payslip `deduction_absence` line is not taken off again. Raises `rule_not_verified`.
6. Deductions. The caps use `requiredGross` as the month's salary:
   - `deduction_damage_or_loss`: up to 25%.
   - `deduction_accommodation` + `deduction_amenities`: up to the IPA `housingDeduction`, and up to 25% together. The part above the IPA amount is flagged `deduction_not_declared`.
   - `deduction_advance_or_loan`: each instalment up to 25%.
   - `deduction_cooperative` + `deduction_other_with_consent`: up to the IPA `otherMonthlyDeductions`. The rest is flagged `deduction_not_declared`.
   - Total cap 50% over damage, accommodation, amenities and other with consent (not absence, advances and loans, co-operative dues). The excess is cut from the last lines first.
   - `deduction_banned`: never allowed. The full amount is owed to the worker. Flag `deduction_banned` names the ban.
   - `unclear` (or a payment category on a deduction line): not counted. Flag `deduction_unclear`: "Ask what this deduction is".
   - "Flagged" (unclear or undeclared) is not counted as allowed. "Disallowed" (banned or over a cap) is owed to the worker.
   - Low end of what is owed (`requiredNetIfFlaggedAllowed`): flagged amounts are taken as allowed, but flagged damage, accommodation, amenities and other-with-consent amounts count only up to the room left under the 50% total cap. Unclear amounts count in full. Example: damage 150 + declared dormitory 150 + undeclared 100 on S$600, paid 200: `differenceIfFlaggedAllowed` 100, verdict `underpaid`.
7. Paid = bank credit - `reimbursement` lines on the payslip. No credit = 0.
8. Late: salary due = period end + 7 days; overtime due = period end + 14 days. Days late from the credit date (or `today` if nothing was received). `paidLate` is true when a credit exists and the salary or the overtime pay is 1 day late or more. It does not change the verdict: a screen must show it next to the verdict. `explain()` gives the "came N days late" sentences.
9. Verdict, with a tolerance of S$1:
   - `needs_check` whenever `lowConfidenceFields` is not empty.
   - `underpaid` if the worker is short by more than S$1 even with flagged deductions allowed (both numbers are in the result).
   - `needs_check` if any flagged deduction remains.
   - Else `underpaid` / `overpaid` / `paid_in_full` from `difference`.

Flag codes: `low_confidence`, `deduction_banned`, `deduction_unclear`, `payment_unclear`, `deduction_not_declared`, `deduction_over_cap`, `absence_deduction_without_absence`, `day_over_12_hours`, `overtime_over_72` (above 72, not at 72), `late_salary`, `late_overtime`, `not_received`, `cash_in_dormitory`, `payslip_overtime_low`, `no_payslip`, `reimbursement_excluded`, `workman_not_covered` (basic above S$4,500), `rule_not_verified`, `working_days_estimated`, `day_hours_unclear` (message "Check the hours for {date}...").

Also exported: `salaryDueDate(periodEnd)`, `overtimeDueDate(periodEnd)`, `hourlyBasicRate`, `overtimeHourRate`, `dailyBasicRate`, `normalHoursPerDay`, `deductionLimitsFor`, `TOLERANCE` (1), `MAX_DAY_HOURS` (12), `MAX_MONTH_OVERTIME` (72), `WEEK_NORMAL_HOURS` (44), `MAX_CLEAR_DAY_HOURS` (16), `estimateWorkingDays(period, daysPerWeek)`, `money`, `round2`, `monthName`.

### `claimDeadlines(input: ClaimDeadlineInput): ClaimDeadlines`

```ts
claimDeadlines({ salaryDueDate: salaryDueDate("2026-11-30"), today: "2026-12-08", stillEmployed: true })
// principalClaimDeadline "2027-02-05", principalClaimDaysLeft 59, principalClaimOpen true
// principalClaimDeadlineEarliest "2027-01-29", principalClaimDaysLeftEarliest 52
// tadmDeadline "2027-12-07", tadmDaysLeft 364, tadmBasis "employed_1_year", tadmLimitFrom "salary_due_1_year"
// lines: principal claim, "To be safe, file the claim against the main contractor before 2027-01-29", TADM
claimDeadlines({ salaryDueDate: "2026-01-07", today: "2026-12-08", stillEmployed: false, lastDayOfWork: "2026-11-30" })
// tadmDeadline "2027-01-07" (earlier of 2027-01-07 and 2027-05-30), tadmLimitFrom "salary_due_1_year"
```

Input `salaryPeriodEnd?` (default `salaryDueDate` - 7 days) sets the safe date.

- Claim against the main contractor (principal): 60 days after the date the salary became due for payment (Employment Act s65(2A)). The engine takes "due" as the last day of the 7-day pay window: `salaryDueDate(periodEnd)` = period end + 7 days.
- TADM, still employed: 1 year after the dispute arose. The engine takes the dispute as arising on the salary due date.
- Claim against the principal, safe date: `principalClaimDeadlineEarliest` = end of the salary period + 60 days, in case "due" means the end of the period. Show "to be safe, file before {date}" (a line in `lines`). `principalClaimDeadline` is kept.
- TADM, after leaving: the EARLIER of (salary due + 1 year) and (`lastDayOfWork` + 6 months; calendar months, 31 Aug + 6 months = 28 Feb). The earlier date is the safe one to show. `tadmBasis` stays `"left_6_months"`; `tadmLimitFrom` says which date was used. Not verified: `RULES.tadm_claim.verified` is `false`, note "check the TADM page". Without `lastDayOfWork` the TADM fields are `null`.
- Days left of 0 = last day. Below 0 = passed.

### `assessSubcontractor(months: SubcontractorMonth[]): SubcontractorAssessment`

```ts
interface SubcontractorMonth { month: string; salaryPeriodEnd: string; workers: SubWorkerMonth[]; confirmations?: { received: number; notReceived: number } }
interface SubWorkerMonth {
  workerId: string; requiredPay: number; attendanceOvertimeHours: number; paidOvertimeHours?: number | null;
  payment: { method: "bank"; amount; date } | { method: "cash"; amount; date? } | null;
  deductionCategories: PayLineCategory[];
}
interface SubcontractorAssessment { status: "green" | "amber" | "red"; reasons: string[]; signals: SubcontractorSignals; notes: string[] }

assessSubcontractor([octoberMonth, novemberMonth])
// { status: "red", reasons: ["18 workers paid after day 7, two months running"], signals: { latePaidShare: 0.6, ... }, notes: [...] }
```

The latest month is assessed. Earlier months give the trends. Signals: `latePaidCount`, `latePaidShare`, `latePaidShareByMonth`, `latePayDrift`, `cashShare`, `cashShareBefore`, `cashSwitch`, `overtimeGap`, `overtimeAtCapShare`, `unclearOrBannedShare`, `bannedCount`, `shortPaidCount`, `shortPaidShare`, `shortfallTotal`, `shortfallMean`, `notReceivedShare`, `confirmationsHidden`.
A worker with no payment, or cash with no date, counts as paid late. Short pay = required pay - amount paid > S$1.

### `explain(result: MonthResult, card: PayCard, opts?: { month?: string }): Sentence[]`

```ts
interface Sentence { key: string; template: string; values: Record<string, string> }
explain(result, card, { month: "November 2026" })[0]
// { key: "approved_salary", template: "Your approved salary is {amount}.", values: { amount: "S$600.00" } }
fill(sentence) // "Your approved salary is S$600.00."  fill(sentence, translatedTemplate) fills a translation
```

All templates are in `TEMPLATES`. Flags with a sentence: banned, unclear, not declared, over cap, late salary, late overtime, over 72, over 12 hours, cash in dormitory, `working_days_estimated`, `day_hours_unclear`, and `rule_not_verified` (once per rule: "One rule in this calculation is not yet checked against the Ministry of Manpower page: {rule}.", `{rule}` = `RULES[ruleId].title`). For `needs_check` the list ends with "I could not read everything clearly. Please check with a case officer." The `paid_in_full` sentence is used only for that verdict. No sentence says "paid correctly".

## Rules and sources

| ruleId | Rule | Source | Verified |
|---|---|---|---|
| salary_period | Salary period at most 1 month | Employment Act s20 | yes |
| pay_deadline | Salary within 7 days after the period; overtime within 14 days | EA s21; MOM hours page | yes |
| wp_fixed_salary | Pay the fixed monthly salary declared to MOM | MOM Work Permit conditions; Paying the salary | yes |
| payment_method | Bank credit for dormitory residents | MOM Paying the salary | yes |
| workman_coverage | Hours rules cover basic salary up to S$4,500 | EA Part 4; MOM hours page | yes |
| normal_hours | 8 h a day or 44 h a week (9 h a day for 5 days or less) | EA s38; MOM hours page | yes |
| max_hours | 12 h a day; 72 overtime hours a month | MOM hours page | yes |
| hourly_basic_rate | (12 x basic) / (52 x 44) | MOM hours page | yes |
| overtime_rate | 1.5 x hourly basic rate | EA s38(4); MOM hours page | yes |
| daily_basic_rate | (12 x basic) / (52 x days a week) | MOM hours page | no |
| rest_day | 1 or 2 days' pay plus overtime | EA s37; MOM hours page | yes |
| public_holiday | Extra day's basic pay plus overtime | EA s88; MOM public holiday page | no |
| incomplete_month | Cut = salary / working days x days absent | MOM incomplete month page | no |
| allowed_deductions | Only EA s27 categories | EA s26, s27; MOM deductions | yes |
| damage_loss_cap | 25% | EA s29; MOM deductions | yes |
| accommodation_cap | 25% and value supplied | MOM deductions | yes |
| advance_loan_cap | 25% per instalment | MOM deductions | yes |
| total_deduction_cap | 50%, excluding absence, advances and loans, co-op dues | EA s32; MOM deductions | yes |
| wp_deduction_consent | Written consent and notice to MOM for a new deduction | MOM deductions | yes |
| banned_deductions | Levy, pass renewal, bond, insurance, medical, repatriation, training | EFMA; MOM deductions; levy FAQ | yes |
| itemised_payslip | Payslip with payment or within 3 working days | EA s96; MOM payslips | yes |
| key_employment_terms | Written terms within 14 days | EA s95A; MOM KETs | yes |
| principal_claim | 60 days after salary due, one month of salary | EA s65 | yes |
| tadm_claim | 1 year while employed; after leaving, the earlier of 1 year from salary due and 6 months after the last day | TADM | no (check the TADM page) |

Links are in `RULES[id].url`.

## Thresholds for `assessSubcontractor`

These are untested starting values. No pilot data exists. Change them in `THRESHOLDS`.

| Signal | Amber | Red |
|---|---|---|
| Share of workers paid after day 7 | 10% or more | 30% or more, or 10% or more two months running |
| Late pay drift | share rose in each of the last 3 months | (red through the row above) |
| Cash share rise vs mean of earlier months | 20 points or more | 50 points or more |
| Overtime gap: 1 - paid OT / attendance OT | 15% or more | 40% or more |
| Workers with exactly 72 paid OT hours | 30% or more | 60% or more |
| Payslips with an unclear or banned deduction | 25% or more (or any banned deduction) | 50% or more |
| Share of workers short by more than S$1 | 10% or more | 25% or more, or mean shortfall S$200 or more |
| "Not received" confirmations (crew of 10 or more only) | 10% or more | 25% or more |

Status = the highest level among the signals. For a crew under 10, confirmations are hidden, `notReceivedShare` is `null`, and `notes` says so.

## Limits

- Public holiday rule: NOT VERIFIED. Coded as the standard rule (extra day's basic pay plus overtime). `RULES.public_holiday.verified = false`.
- Daily basic rate and the incomplete-month formula are MOM formulas from memory, not checked in the research (`verified: false`). The absence cut uses the fixed monthly salary (basic + fixed allowances), as MOM's gross-rate formula does.
- Shift workers, averaging of hours over 2 weeks, and MOM overtime exemptions are not covered. Above 72 overtime hours the engine flags but still pays every hour.
- Weeks that cross the salary period edge use only the days in the log, so the 44-hour weekly check can miss overtime in a split week.
- A rest day is taken as worked at the employer's request unless the day log says `atWorkerRequest`. Totals input counts each rest day as more than half a day.
- Public holiday not worked, and the rule that gives a day off in lieu, are not computed. Holiday hours with totals input must already be inside `overtimeHours`.
- The engine cannot see written consent, notice to MOM, the value of accommodation supplied, or if the worker could explain before a damage deduction. Undeclared deductions are flagged, not decided.
- Advance repayment over at most 12 months, KET content, payslip content (12 items) and the 3 working day payslip deadline are not checked.
- One bank credit per month. Split payments must be summed by the caller (the date of the last part then sets days late).
- Employees with a basic salary above S$4,500 are flagged, not computed under other rules.
- The 60-day principal claim start point is the salary due date (period end + 7 days); the safe date starts at the period end. Section 65 limits (one month of salary, constructional contractor only) are in the rule text, not computed.
