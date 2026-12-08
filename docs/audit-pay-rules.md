# Audit of `@mt/pay-rules` (rules-auditor, 8 December 2026)

Method: expected values were computed by hand from the dossier rules table (section 7) and the rework (sections 4 and 7) before the engine source was read. "AUDITOR" = from the auditor's knowledge of Employment Act Part 4 and MOM pages, not from the project's sources.
Tests: `packages/pay-rules/test/audit.test.ts`. Run `pnpm vitest run packages/pay-rules/test/audit.test.ts`: **45 tests, 43 passed, 2 failed** (both failures are findings).

## Cases

Severity for the worker: high = wrong amount or false "paid in full"; medium; low.

| # | Case | Expected | Engine | Result | Severity if wrong |
|---|---|---|---|---|---|
| A1-A3 | Hourly basic rate, overtime hour rate (S$600, S$750) | 3.146853 / 4.720280; 3.933566 / 5.900350 | same | match | high |
| A4 | Daily basic rate, 6-day week (AUDITOR) | 23.076923 | same | match | high |
| A5 | Fixed allowance not in OT base | 700 + 47.20 = 747.20 | same | match | high |
| B1-B2 | Worked example | OT 245.45, gross 845.45, paid 700, diff 145.45, underpaid | same | match | high |
| C1 | Rest day, employer's request, half day or less | +23.08 | same | match | high |
| C2 | Rest day, more than half day | +46.15 | same | match | high |
| C3 | Rest day 10 h (log) | 46.15 + 2 OT h 9.44 = 655.59 | same | match | high |
| C4 | Rest day exactly 4 h | 1 day's pay | same | match | high |
| C5 | Rest day 6 h at worker's request (AUDITOR) | 1 day's pay | same | match | medium |
| C6 | Public holiday worked (AUDITOR) | +1 day's basic pay = 623.08 | same | match | high |
| D1 | 72-hour limit | no flag at 72; flag at 73 and all 73 h paid (944.58) | same | match | medium |
| D2 | 13-hour day | flag `day_over_12_hours`, 5 OT h | same | match | medium |
| D3 | 6 x 8 h weeks in Nov 2026 | 16 OT h (44 h week), gross 675.52 | same | match | high |
| E1 | Incomplete month, 2 absent of 25 working days (AUDITOR) | cut 48.00, gross 552.00 | same | match | high |
| F1 | Damage 200 on 600 | allowed 150, owed 50, underpaid | same | match | high |
| F2-F3 | Accommodation over 25% / declared and within | allowed 150, owed 50 / paid in full | same | match | high |
| F4 | Advance instalment 200 on 600 | allowed 150, owed 50 | same | match | high |
| F5 | 50% total cap | allowed 300, diff 100, underpaid | same | match | high |
| F6 | 50% cap excludes advances | 450 allowed, paid in full | same | match | high |
| F7 | Damage cap base includes OT (AUDITOR) | 25% x 845.45 = 211.36 | same | match | medium |
| F8 | Banned deduction (levy 100) | owed 100, underpaid, flag | same | match | high |
| F9-F10 | Undeclared other / accommodation | never paid in full, flag | same (needs_check) | match | high |
| F11 | Unclear "Deduction for other" | never paid in full, flag | same | match | high |
| F12 | Absence deduction with no absence logged | owed 50 | same | match | medium |
| **F13** | Undeclared deduction pushes total over 50% cap (damage 150 + declared dorm 150 + undeclared 100 on 600, paid 200) | at least S$100 owed on any reading: `differenceIfFlaggedAllowed` 100, verdict `underpaid` | `differenceIfFlaggedAllowed` 0, verdict `needs_check`, text "owed between S$0.00 and S$100.00" | **MISMATCH** | medium (no false "paid in full", but a certain shortfall is shown as maybe S$0) |
| G1-G3 | Deadlines | salary due 7 Dec, OT due 14 Dec; 8 Dec = 1 day late; OT on 15 Dec = 1 day late | same | match | high |
| G4 | Paid in full but 10 days late | `late_salary` flag and a "late" sentence | same | match | high |
| G5 | Nothing received | paid 0, owed 600, 13 days late, `not_received` | same | match | high |
| G6 | Cash to a dormitory resident | flag | same | match | medium |
| H1 | Principal claim, due 7 Dec 2026 | 5 Feb 2027, 59 days left on 8 Dec | same | match | high |
| H2-H3 | TADM: employed 1 year; left 31 Aug + 6 months | 7 Dec 2027; 28 Feb 2027 | same | match | high |
| **H4** | TADM after leaving, dispute older than 6 months before leaving (AUDITOR, confidence medium) | earlier of dispute + 1 year and last day + 6 months = 7 Jan 2027 | 30 May 2027 (6 months only) | **MISMATCH** | medium (a late countdown; check the TADM page first) |
| I1-I2 | Low confidence | `needs_check`, never `paid_in_full` | same | match | high |
| I3 | Basic S$5,000 | `workman_not_covered` | same | match | medium |
| I4-I5 | Overpaid; S$1 tolerance | overpaid; 0.80 short = paid in full, 1.50 short = underpaid | same | match | low |

## Risky interpretations found in the source

1. **Absence denominator with totals input (high).** `month.ts` `summarizeTotals`: working days default to `daysWorked + unpaidAbsenceDays`. The meaning of `daysWorked` is not fixed. If a caller counts rest days inside it (the reading experiment does), the cut is too small (false "underpaid"). If a reading undercounts days, the cut is too big and can give a false "paid in full". Fix: require `workingDaysInMonth` when `unpaidAbsenceDays > 0`, or derive it from the salary period and `daysPerWeek`, and say in the README that `daysWorked` excludes rest days and public holidays.
2. **Principal claim clock (medium to high).** `claims.ts` starts the 60 days at period end + 7. If "the date the salary becomes due" is read as the end of the salary period, the real deadline is 7 days earlier, and a worker who trusts the countdown can miss it. Show the earlier date (period end + 60) as the countdown, or show both.
3. **Flagged deductions skip the 50% cap (medium).** See F13. `requiredNetIfFlaggedAllowed` should apply the total cap to allowed + flagged amounts.
4. **Verdict ignores lateness (medium).** A late month gives `paid_in_full`. The lateness is only in `flags` and `latePayment`. `explain()` does say it (sentence before "matches the amount the law requires"), but any screen or count that reads only `verdict` hides it.
5. **Two different deduction cap bases (low to medium).** `payCard` caps use the fixed monthly salary. `computeMonth` caps use `requiredGross`, which includes OT, rest day pay and any `other_allowance` bonus on the payslip. A worker sees one limit on his pay card and another in his month. Pick one and state it.
6. **Unverified rules are not voiced (low).** Public holiday, daily rate and incomplete-month formulas raise `rule_not_verified`, but `explain()` has no sentence for it. AUDITOR: the coded formulas agree with the auditor's knowledge of MOM pages.
7. **24-hour day from a misread time (low).** `workedHours`: end equal to start counts as 24 hours (past midnight rule). A misread "08:00 to 08:00" gives 16 OT hours.
8. **Payslip absence line ignored (low).** The engine uses only its own absence cut. If the hours input misses the absence, the full payslip cut is counted as owed (`absence_deduction_without_absence` is raised). Worker-favourable, but a false "underpaid" is possible.

## Extra item: world case types against engine verdicts

Reproduced with `experiments/paytrail-reading-test/src/month.ts` `trueMonthInput`: paid_correctly 26 / 10 overpaid / 3 underpaid; late_payment 4 paid in full / 2 underpaid. Every flipped paid_correctly month has `absentDays > 0`. Three causes:

| Cause | Who is wrong | Months | Example |
|---|---|---|---|
| Generator cuts absence from basic only. MOM's incomplete-month formula (AUDITOR) uses the gross rate: basic + fixed allowances. The engine does that. | **generator** | all 10 `overpaid` (each has a fixed allowance) | W004 Oct 2026: basic 700 + allowance 150, 2 absent of 27 working days. Generator cut 700 / 27 x 2 = 51.85. Engine cut 850 / 27 x 2 = 62.96. Paid 979.98, required 968.77: overpaid 11.21 (11.11 from the cut, 0.10 from cause 3) |
| Mapping passes `daysWorked` including rest days worked, so the engine's default denominator counts rest days as working days | **mapping** (and the engine default, risk 1) | all 3 `underpaid` paid_correctly months, plus W039 (late_payment) | W008 Oct 2026: basic 850, 2 absent, 2 rest days worked, daysWorked 27. Engine denominator 27 + 2 = 29: cut 58.62. True working days 27: cut 62.96. Required 825.95, paid 821.67: "underpaid" 4.28 |
| Generator rounds the hourly rate to cents before x 1.5 | **generator** | adds up to about S$0.45 to the others; never above S$1 alone | W013: 72 h x 6.30 = 453.60 against 72 x 6.2937 = 453.15 |

W035 (late_payment, underpaid 7.11) is not a bug: dormitory deduction 230 on gross 890.34 is above the 25% cap (222.59). The engine is right. The generator should keep housing at or below 25%.

Simulated fix (scratch script, no project file changed): with fixes 1 and 2 below, **paid_correctly gives 39 of 39 `paid_in_full`**, and late_payment gives 5 `paid_in_full` + W035 `underpaid`.

Recommended fixes:
1. `experiments/paytrail-reading-test/src/month.ts`, in `trueMonthInput`, inside `hours`:
   `workingDaysInMonth: m.days.filter((d) => !d.restDay).length,`
2. `packages/sample-docs/src/world.ts`, `computeExpected`: cut on the gross rate and use unrounded rates:
   `const absenceDeduction = round2(((basic + ipa.fixedMonthlyAllowances) / workingDays) * absentDays);`
   `const overtimePay = round2(((12 * basic) / (52 * 44)) * 1.5 * sum.totalOvertimeHours);` (keep the rounded rates only for display)
3. Optional: in `world.ts` `makeIpa`, keep `housingDeduction` at or below 25% of basic, or relabel such months.
4. Engine (owner's call): risk 1 above.

**Late months.** For all 6 late_payment months the engine returns `late_salary` (and `late_overtime` when OT exists), `latePayment.salaryDaysLate` from 6 to 18, and `explain()` gives the "came N days late" sentences. Only the verdict is `paid_in_full`. Yes, a month that is paid in full but late should carry a visible "late" result. The experiment's verdict-by-case-type count should read `late_salary` for late_payment months, not the verdict. A screen should show a "late" badge next to "paid in full". If the lead wants it in the engine, add `paidLate: boolean` to `MonthResult` rather than a new verdict, so the money verdict stays clean.
