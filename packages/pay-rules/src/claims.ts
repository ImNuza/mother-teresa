import { addDays, addMonths, daysBetween } from "./util.ts";

export interface ClaimDeadlineInput {
  salaryDueDate: string; // last day to pay: salary period end + 7 days (use salaryDueDate() from this package)
  today: string;
  stillEmployed: boolean;
  lastDayOfWork?: string; // needed when stillEmployed is false
  // End of the salary period. Default: salaryDueDate - 7 days. Used for the safe (earlier) principal claim date.
  salaryPeriodEnd?: string;
}

export interface ClaimDeadlines {
  // Employment Act s65(2A): claim against the main contractor within 60 days after the salary became due.
  principalClaimDeadline: string;
  principalClaimDaysLeft: number; // 0 or less = passed
  principalClaimOpen: boolean;
  // Safe reading: 60 days counted from the end of the salary period (7 days before principalClaimDeadline).
  // Show this date as "to be safe, file before".
  principalClaimDeadlineEarliest: string;
  principalClaimDaysLeftEarliest: number;
  // TADM: within 1 year after the dispute arose (still employed). After the worker left: the EARLIER of
  // (salary due + 1 year) and (last day of work + 6 months). Rule not verified: check the TADM page.
  tadmDeadline: string | null; // null = last day of work unknown
  tadmDaysLeft: number | null;
  tadmOpen: boolean | null;
  tadmBasis: "employed_1_year" | "left_6_months"; // "left_6_months" = the worker left; see tadmLimitFrom for the date used
  tadmLimitFrom?: "salary_due_1_year" | "last_day_6_months"; // which date gave tadmDeadline; undefined when it is null
  lines: { label: string; date: string | null; daysLeft: number | null; ruleId: string; formula: string }[];
}

export const PRINCIPAL_CLAIM_DAYS = 60;

export const claimDeadlines = (input: ClaimDeadlineInput): ClaimDeadlines => {
  const { salaryDueDate, today } = input;
  const principalClaimDeadline = addDays(salaryDueDate, PRINCIPAL_CLAIM_DAYS);
  const principalClaimDaysLeft = daysBetween(today, principalClaimDeadline);
  const periodEnd = input.salaryPeriodEnd ?? addDays(salaryDueDate, -7);
  const principalClaimDeadlineEarliest = addDays(periodEnd, PRINCIPAL_CLAIM_DAYS);
  const principalClaimDaysLeftEarliest = daysBetween(today, principalClaimDeadlineEarliest);
  let tadmDeadline: string | null;
  let tadmLimitFrom: ClaimDeadlines["tadmLimitFrom"];
  let formula: string;
  const oneYear = addMonths(salaryDueDate, 12);
  if (input.stillEmployed) {
    // The dispute arises when the salary is not paid by its due date.
    tadmDeadline = oneYear;
    tadmLimitFrom = "salary_due_1_year";
    formula = `${salaryDueDate} (salary due) + 1 year`;
  } else if (input.lastDayOfWork) {
    // The earlier date is the safe one to show a worker.
    const sixMonths = addMonths(input.lastDayOfWork, 6);
    const useYear = oneYear < sixMonths;
    tadmDeadline = useYear ? oneYear : sixMonths;
    tadmLimitFrom = useYear ? "salary_due_1_year" : "last_day_6_months";
    formula = `earlier of ${salaryDueDate} (salary due) + 1 year = ${oneYear} and ${input.lastDayOfWork} (last day of work) + 6 months = ${sixMonths}; check the TADM page`;
  } else {
    tadmDeadline = null;
    formula = "last day of work + 6 months (last day of work not given)";
  }
  const tadmDaysLeft = tadmDeadline ? daysBetween(today, tadmDeadline) : null;
  return {
    principalClaimDeadline,
    principalClaimDaysLeft,
    principalClaimOpen: principalClaimDaysLeft >= 0,
    principalClaimDeadlineEarliest,
    principalClaimDaysLeftEarliest,
    tadmDeadline,
    tadmDaysLeft,
    tadmOpen: tadmDaysLeft === null ? null : tadmDaysLeft >= 0,
    tadmBasis: input.stillEmployed ? "employed_1_year" : "left_6_months",
    tadmLimitFrom,
    lines: [
      { label: "Claim against the main contractor (one month of salary)", date: principalClaimDeadline, daysLeft: principalClaimDaysLeft, ruleId: "principal_claim", formula: `${salaryDueDate} (salary due) + 60 days` },
      { label: `To be safe, file the claim against the main contractor before ${principalClaimDeadlineEarliest}`, date: principalClaimDeadlineEarliest, daysLeft: principalClaimDaysLeftEarliest, ruleId: "principal_claim", formula: `${periodEnd} (end of the salary period) + 60 days` },
      { label: "Salary claim at TADM", date: tadmDeadline, daysLeft: tadmDaysLeft, ruleId: "tadm_claim", formula },
    ],
  };
};
