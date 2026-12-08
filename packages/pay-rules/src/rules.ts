// Rules that the engine codes. Plain words are our own summary, not a quote.
// Each rule names the legal source and a public link. Check the link before you rely on a rule.

export interface Rule {
  id: string;
  title: string;
  plain: string;
  source: string;
  url: string;
  // false = not checked against the source in the research. The interface must say "check this rule with MOM's page".
  verified: boolean;
  // What to check before the rule is relied on. Set when verified is false.
  note?: string;
}

const EA = "https://sso.agc.gov.sg/Act/EmA1968";
const MOM_HOURS = "https://www.mom.gov.sg/employment-practices/hours-of-work-overtime-and-rest-days";
const MOM_DEDUCTIONS = "https://mom.gov.sg/employment-practices/salary/salary-deductions";
const MOM_PAYING_WP = "https://www.mom.gov.sg/passes-and-permits/work-permit-for-foreign-worker/sector-specific-rules/paying-the-salary";
const MOM_WP_CONDITIONS = "https://mom.gov.sg/passes-and-permits/work-permit-for-foreign-worker/sector-specific-rules/work-permit-conditions";

const list: Rule[] = [
  {
    id: "salary_period",
    title: "Salary period",
    plain: "Your employer must pay you at least once a month. One salary period is not longer than one month.",
    source: "Employment Act s20",
    url: EA,
    verified: true,
  },
  {
    id: "pay_deadline",
    title: "Pay deadline",
    plain: "Salary must be paid within 7 days after the last day of the salary period. Overtime pay must be paid within 14 days.",
    source: "Employment Act s21; MOM: Hours of work, overtime and rest days",
    url: MOM_HOURS,
    verified: true,
  },
  {
    id: "wp_fixed_salary",
    title: "Work Permit salary",
    plain: "Your employer must pay the fixed monthly salary that it declared to MOM in your approval letter (basic salary plus fixed allowances).",
    source: "MOM: Work Permit conditions; MOM: Paying the salary of foreign worker",
    url: MOM_WP_CONDITIONS,
    verified: true,
  },
  {
    id: "payment_method",
    title: "Payment method",
    plain: "If you live in a dormitory, your salary must go into your bank account. Cash is allowed only if you do not live in a dormitory.",
    source: "MOM: Paying the salary of foreign worker",
    url: MOM_PAYING_WP,
    verified: true,
  },
  {
    id: "workman_coverage",
    title: "Who the overtime rules cover",
    plain: "The hours and overtime rules cover a workman with a basic salary of S$4,500 a month or less.",
    source: "Employment Act Part 4; MOM: Hours of work, overtime and rest days",
    url: MOM_HOURS,
    verified: true,
  },
  {
    id: "normal_hours",
    title: "Normal hours of work",
    plain: "Normal hours are 8 hours a day or 44 hours a week. If you work 5 days or less a week, normal hours can be 9 hours a day. Work beyond normal hours is overtime.",
    source: "Employment Act s38; MOM: Hours of work, overtime and rest days",
    url: MOM_HOURS,
    verified: true,
  },
  {
    id: "max_hours",
    title: "Maximum hours",
    plain: "You must not work more than 12 hours a day, or more than 72 overtime hours a month. MOM can give an employer an exemption.",
    source: "MOM: Hours of work, overtime and rest days",
    url: MOM_HOURS,
    verified: true,
  },
  {
    id: "hourly_basic_rate",
    title: "Hourly basic rate",
    plain: "Your hourly basic rate is (12 x monthly basic salary) / (52 x 44).",
    source: "MOM: Hours of work, overtime and rest days",
    url: MOM_HOURS,
    verified: true,
  },
  {
    id: "overtime_rate",
    title: "Overtime pay",
    plain: "Each overtime hour is paid at least 1.5 times your hourly basic rate.",
    source: "Employment Act s38(4); MOM: Hours of work, overtime and rest days",
    url: MOM_HOURS,
    verified: true,
  },
  {
    id: "daily_basic_rate",
    title: "Daily basic rate",
    plain: "For a monthly-rated worker, one day's basic pay is (12 x monthly basic salary) / (52 x working days in a week).",
    source: "MOM: Hours of work, overtime and rest days (rest day pay for a monthly-rated employee)",
    url: MOM_HOURS,
    verified: false,
  },
  {
    id: "rest_day",
    title: "Rest day work",
    plain: "You get 1 rest day each week. If your employer asks you to work on it: half a day or less gives 1 day's basic pay, more than half a day gives 2 days' basic pay, and hours beyond normal daily hours are paid as overtime.",
    source: "Employment Act s37; MOM: Hours of work, overtime and rest days",
    url: MOM_HOURS,
    verified: true,
  },
  {
    id: "public_holiday",
    title: "Public holiday work",
    plain: "If you work on a public holiday, you get an extra day's basic pay, and hours beyond normal daily hours are paid as overtime.",
    source: "Employment Act s88 (NOT VERIFIED in our research; check MOM's public holiday page)",
    url: "https://www.mom.gov.sg/employment-practices/public-holidays-entitlement-and-pay",
    verified: false,
  },
  {
    id: "incomplete_month",
    title: "Pay for a month with unpaid absence",
    plain: "For days of unpaid absence, the monthly salary is cut by: (fixed monthly salary / working days in the month) x days absent.",
    source: "MOM: Salary for an incomplete month (formula not checked in our research)",
    url: "https://www.mom.gov.sg/employment-practices/salary/computation-of-salary-for-incomplete-month",
    verified: false,
  },
  {
    id: "allowed_deductions",
    title: "Allowed deductions",
    plain: "Your employer can deduct only for: absence, damage or loss, accommodation, approved amenities, advances and loans, co-operative dues, and other items that you agreed to in writing.",
    source: "Employment Act s26, s27; MOM: Salary deductions",
    url: MOM_DEDUCTIONS,
    verified: true,
  },
  {
    id: "damage_loss_cap",
    title: "Limit for damage or loss",
    plain: "A deduction for damage or loss can be at most 25% of one month's salary, and only after you could explain.",
    source: "Employment Act s29; MOM: Salary deductions",
    url: MOM_DEDUCTIONS,
    verified: true,
  },
  {
    id: "accommodation_cap",
    title: "Limit for accommodation and amenities",
    plain: "A deduction for accommodation and amenities can be at most the value supplied and at most 25% of your salary.",
    source: "MOM: Salary deductions",
    url: MOM_DEDUCTIONS,
    verified: true,
  },
  {
    id: "advance_loan_cap",
    title: "Limit for advances and loans",
    plain: "Each instalment for an advance or a loan can be at most 25% of your salary.",
    source: "MOM: Salary deductions",
    url: MOM_DEDUCTIONS,
    verified: true,
  },
  {
    id: "total_deduction_cap",
    title: "Total deduction limit",
    plain: "All deductions in one salary period together can be at most 50% of the salary. Deductions for absence, advances and loans, and co-operative dues do not count toward this limit.",
    source: "Employment Act s32; MOM: Salary deductions",
    url: MOM_DEDUCTIONS,
    verified: true,
  },
  {
    id: "wp_deduction_consent",
    title: "New deduction for a Work Permit holder",
    plain: "Before a salary cut or a new deduction that is not in your approval letter, your employer needs your written consent and must tell MOM.",
    source: "MOM: Salary deductions",
    url: MOM_DEDUCTIONS,
    verified: true,
  },
  {
    id: "banned_deductions",
    title: "Banned deductions",
    plain: "Your employer must not deduct for the levy, work pass renewal, security bond, medical insurance, medical fees, repatriation or compulsory training. A levy deduction can bring a penalty of up to S$20,000.",
    source: "Employment of Foreign Manpower Act; MOM: Salary deductions; MOM levy FAQ",
    url: "https://mom.gov.sg/faq/levy/can-employers-pass-on-the-foreign-worker-levy-costs--to-their-foreign-workers",
    verified: true,
  },
  {
    id: "itemised_payslip",
    title: "Itemised payslip",
    plain: "You must get an itemised payslip with the payment, or within 3 working days after it.",
    source: "Employment Act s96; MOM: Itemised pay slips",
    url: "https://www.mom.gov.sg/employment-practices/salary/itemised-payslips",
    verified: true,
  },
  {
    id: "key_employment_terms",
    title: "Key employment terms",
    plain: "You must get your key employment terms in writing within 14 days after you start work.",
    source: "Employment Act s95A; MOM: Key employment terms",
    url: "https://www.mom.gov.sg/employment-practices/contract-of-service/key-employment-terms",
    verified: true,
  },
  {
    id: "principal_claim",
    title: "Claim against the main contractor",
    plain: "If a subcontractor does not pay you, you can claim up to one month of salary from the main contractor. You must make the claim within 60 days after the date your salary became due.",
    source: "Employment Act s65",
    url: "https://lawplayer.com/sg/act/EmA1968",
    verified: true,
  },
  {
    id: "tadm_claim",
    title: "Salary claim at TADM",
    plain: "You can file a salary claim for mediation at the Tripartite Alliance for Dispute Management: within 1 year after the problem started if you still work there. If you left, within 6 months after your last day of work, and the engine shows the earlier of that date and 1 year after the salary became due.",
    source: "Tripartite Alliance for Dispute Management: File a claim for mediation",
    url: "https://tal.sg/tadm/eservices/employees-file-employment-claim",
    verified: false,
    note: "check the TADM page",
  },
];

export const RULES: Record<string, Rule> = Object.fromEntries(list.map((r) => [r.id, r]));

export type RuleId = (typeof list)[number]["id"];
