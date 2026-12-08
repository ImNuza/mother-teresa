import { addDays, addMonths, daysBetween } from "./util.ts";

export interface ClaimDeadlineInput {
  salaryDueDate: string; // last day to pay: salary period end + 7 days (use salaryDueDate() from this package)
  today: string;
  stillEmployed: boolean;
  lastDayOfWork?: string; // needed when stillEmployed is false
}

export interface ClaimDeadlines {
  // Employment Act s65(2A): claim against the main contractor within 60 days after the salary became due.
  principalClaimDeadline: string;
  principalClaimDaysLeft: number; // 0 or less = passed
  principalClaimOpen: boolean;
  // TADM: within 1 year after the dispute arose (still employed), or within 6 months after the last day of work.
  tadmDeadline: string | null; // null = last day of work unknown
  tadmDaysLeft: number | null;
  tadmOpen: boolean | null;
  tadmBasis: "employed_1_year" | "left_6_months";
  lines: { label: string; date: string | null; daysLeft: number | null; ruleId: string; formula: string }[];
}

export const PRINCIPAL_CLAIM_DAYS = 60;

export const claimDeadlines = (input: ClaimDeadlineInput): ClaimDeadlines => {
  const { salaryDueDate, today } = input;
  const principalClaimDeadline = addDays(salaryDueDate, PRINCIPAL_CLAIM_DAYS);
  const principalClaimDaysLeft = daysBetween(today, principalClaimDeadline);
  let tadmDeadline: string | null;
  let formula: string;
  if (input.stillEmployed) {
    // The dispute arises when the salary is not paid by its due date.
    tadmDeadline = addMonths(salaryDueDate, 12);
    formula = `${salaryDueDate} (salary due) + 1 year`;
  } else if (input.lastDayOfWork) {
    tadmDeadline = addMonths(input.lastDayOfWork, 6);
    formula = `${input.lastDayOfWork} (last day of work) + 6 months`;
  } else {
    tadmDeadline = null;
    formula = "last day of work + 6 months (last day of work not given)";
  }
  const tadmDaysLeft = tadmDeadline ? daysBetween(today, tadmDeadline) : null;
  return {
    principalClaimDeadline,
    principalClaimDaysLeft,
    principalClaimOpen: principalClaimDaysLeft >= 0,
    tadmDeadline,
    tadmDaysLeft,
    tadmOpen: tadmDaysLeft === null ? null : tadmDaysLeft >= 0,
    tadmBasis: input.stillEmployed ? "employed_1_year" : "left_6_months",
    lines: [
      { label: "Claim against the main contractor (one month of salary)", date: principalClaimDeadline, daysLeft: principalClaimDaysLeft, ruleId: "principal_claim", formula: `${salaryDueDate} (salary due) + 60 days` },
      { label: "Salary claim at TADM", date: tadmDeadline, daysLeft: tadmDaysLeft, ruleId: "tadm_claim", formula },
    ],
  };
};
