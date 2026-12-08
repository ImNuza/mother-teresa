// Shared data contracts. Every package and app imports these types.
// Owner: the lead. Other agents must not edit this file. Ask for a change in the report.

export type DocType = "ipa" | "payslip" | "timecard" | "bank";

export type FieldKind = "text" | "money" | "date" | "number" | "month";

export interface FieldSpec {
  name: string;
  kind: FieldKind;
  label: string;
  // critical = a wrong value can change the pay result
  critical: boolean;
}

// money: number in SGD with 2 decimals. date: "YYYY-MM-DD". month: "YYYY-MM". number: plain number.
export const DOC_FIELDS: Record<DocType, FieldSpec[]> = {
  // Salary page of the In-Principle Approval letter (Ministry of Manpower)
  ipa: [
    { name: "workerName", kind: "text", label: "Worker name", critical: false },
    { name: "employerName", kind: "text", label: "Employer name", critical: false },
    { name: "occupation", kind: "text", label: "Occupation", critical: false },
    { name: "basicMonthlySalary", kind: "money", label: "Basic monthly salary", critical: true },
    { name: "fixedMonthlyAllowances", kind: "money", label: "Fixed monthly allowances (total)", critical: true },
    { name: "fixedMonthlySalary", kind: "money", label: "Fixed monthly salary", critical: true },
    { name: "housingDeduction", kind: "money", label: "Monthly deduction: housing", critical: true },
    { name: "otherMonthlyDeductions", kind: "money", label: "Monthly deductions: other (total)", critical: true },
  ],
  // Itemised payslip with the 12 required items
  payslip: [
    { name: "employerName", kind: "text", label: "Employer name", critical: false },
    { name: "employeeName", kind: "text", label: "Employee name", critical: false },
    { name: "paymentDate", kind: "date", label: "Date of payment", critical: true },
    { name: "salaryPeriodStart", kind: "date", label: "Salary period start", critical: true },
    { name: "salaryPeriodEnd", kind: "date", label: "Salary period end", critical: true },
    { name: "basicSalary", kind: "money", label: "Basic salary", critical: true },
    { name: "allowancesTotal", kind: "money", label: "Total allowances", critical: true },
    { name: "additionalPaymentsTotal", kind: "money", label: "Other additional payments (total)", critical: true },
    { name: "overtimeHours", kind: "number", label: "Overtime hours", critical: true },
    { name: "overtimePay", kind: "money", label: "Overtime pay", critical: true },
    { name: "deductionsTotal", kind: "money", label: "Total deductions", critical: true },
    { name: "netPay", kind: "money", label: "Net salary paid", critical: true },
  ],
  // Monthly time card (handwritten or punched)
  timecard: [
    { name: "workerName", kind: "text", label: "Worker name", critical: false },
    { name: "month", kind: "month", label: "Month", critical: true },
    { name: "daysWorked", kind: "number", label: "Days worked", critical: true },
    { name: "totalOvertimeHours", kind: "number", label: "Total overtime hours", critical: true },
    { name: "restDaysWorked", kind: "number", label: "Rest days worked", critical: true },
  ],
  // Bank SMS or app message for a salary credit
  bank: [
    { name: "creditAmount", kind: "money", label: "Amount credited", critical: true },
    { name: "creditDate", kind: "date", label: "Date credited", critical: true },
    { name: "payerName", kind: "text", label: "Paid by", critical: false },
    { name: "accountLast4", kind: "text", label: "Account (last 4 digits)", critical: false },
  ],
};

export type FieldValue = string | number | null;

export interface ReadField {
  value: FieldValue;
  // 0 to 1, the reader's own confidence
  confidence: number;
}

// One free-text pay line on a payslip, as printed.
export interface PayLine {
  label: string;
  amount: number;
  side: "payment" | "deduction";
}

// One day row on a time card.
export interface TimecardDay {
  day: number; // 1 to 31
  timeIn: string | null; // "HH:MM"
  timeOut: string | null;
  overtimeHours: number | null;
  restDay?: boolean;
}

export interface DocReading {
  docType: DocType;
  fields: Record<string, ReadField>;
  lines?: PayLine[]; // payslip only
  days?: TimecardDay[]; // timecard only
}

// Ground truth for a synthetic document (same shape, exact values).
export interface DocTruth {
  id: string;
  docType: DocType;
  style: DocStyle;
  workerId: string;
  month?: string;
  fields: Record<string, FieldValue>;
  lines?: PayLine[];
  days?: TimecardDay[];
  file: string; // image path relative to packages/sample-docs/out
}

export type DocStyle = "clean" | "handwriting" | "tilted" | "blurred" | "lowlight";
export const DOC_STYLES: DocStyle[] = ["clean", "handwriting", "tilted", "blurred", "lowlight"];

// Legal category of one pay line. The pay-rules engine gives each category its rule.
export const PAY_LINE_CATEGORIES = [
  "basic_salary",
  "overtime_pay",
  "rest_day_pay",
  "public_holiday_pay",
  "fixed_allowance",
  "other_allowance",
  "reimbursement",
  "deduction_absence",
  "deduction_damage_or_loss",
  "deduction_accommodation",
  "deduction_amenities",
  "deduction_advance_or_loan",
  "deduction_cooperative",
  "deduction_other_with_consent",
  "deduction_banned", // levy, permit renewal, security bond, medical insurance, repatriation, compulsory training, medical fees
  "unclear", // fits no category: flag for a person
] as const;
export type PayLineCategory = (typeof PAY_LINE_CATEGORIES)[number];

export interface ClassifiedPayLine extends PayLine {
  category: PayLineCategory;
  confidence: number;
  reason: string;
}

// Attributes that FairScreen varies, one at a time.
export const CV_ATTRIBUTES = ["age", "nationality", "race", "sex_family"] as const;
export type CvAttribute = (typeof CV_ATTRIBUTES)[number];

export type LlmMode = "api" | "cli" | "demo";
