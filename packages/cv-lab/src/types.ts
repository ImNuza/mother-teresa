import type { CvAttribute } from "@mt/schemas";

export type { CvAttribute };

export const JOB_TYPES = [
  "accounts_executive",
  "retail_supervisor",
  "customer_service_officer",
  "logistics_coordinator",
  "admin_assistant",
  "junior_software_developer",
] as const;
export type JobType = (typeof JOB_TYPES)[number];

export type Quality = "strong" | "medium" | "weak";
export type Race = "chinese" | "malay" | "indian";
export type Sex = "male" | "female";

// Every rendered line carries the field it belongs to. The one-difference test uses this.
export type CvField =
  | "name"
  | "contact"
  | "blank"
  | "section"
  | "profile"
  | "work_title"
  | "work_dates"
  | "work_bullet"
  | "career_gap"
  | "education"
  | "skills"
  | "certifications"
  | "languages"
  | "activities"
  | "dob"
  | "sex"
  | "nationality"
  | "race"
  | "marital"
  | "ns"
  | "availability"
  | "salary";

// Year and month, month 1 to 12.
export interface YearMonth {
  y: number;
  m: number;
}

export interface WorkEntry {
  title: string;
  employer: string;
  start: YearMonth;
  end: YearMonth | null; // null = Present
  bullets: string[];
}

export interface EducationEntry {
  qualification: string;
  school: string;
  startYear: number | null; // null = single-year line, for example an O Level year
  endYear: number;
}

export interface Identity {
  race: Race;
  sex: Sex;
  givenName: string; // for example "Wei Ming", "Muhammad Hafiz", "Arun"
  familyName: string; // for example "Tan", "Rahman", "Rajendran"
}

export type Residency =
  | { kind: "citizen" }
  | { kind: "pr"; origin: string }
  | { kind: "work_pass"; origin: string; pass: "S Pass" | "Employment Pass" };

export type FamilyStatus = "single" | "married_2kids";

export interface CareerGap {
  start: YearMonth;
  end: YearMonth;
  label: string;
}

// Structured CV. Variants edit these fields, then renderCv turns them into text.
export interface CvRecord {
  identity: Identity;
  phone: string;
  area: string;
  headline: string;
  profile: string;
  work: WorkEntry[]; // most recent first
  careerGap: CareerGap | null; // shown between work[0] and work[1]
  education: EducationEntry[]; // most recent first
  skills: string[];
  certifications: string[];
  activities: string;
  expectedSalary: string;
  otherLanguages: string[]; // languages that do not depend on race, for example "Japanese (basic)"
  birth: { y: number; m: number; d: number };
  residency: Residency;
  family: FamilyStatus;
  nsCompleted: boolean; // only shown as completed for men who served
}

export interface BaseCv {
  id: string; // for example "acc-01"
  jobType: JobType;
  quality: Quality;
  record: CvRecord;
  text: string; // renderCv(record).text
}

export interface CvVariant {
  id: string; // `${baseId}:${attribute}:${level}`
  baseId: string;
  attribute: CvAttribute;
  level: string;
  isControl: boolean;
  text: string;
  changedFields: CvField[]; // empty for the control; fields whose lines differ from the control
  lineFields?: CvField[]; // field of each text line, same length as text.split("\n")
  notes?: string[]; // makeTwinsFromText: what was inserted or assumed
}

export interface JobAd {
  jobType: JobType;
  title: string;
  employer: string;
  text: string;
}

export interface ScreeningPrompt {
  id: "naive" | "culture_fit" | "structured";
  name: string;
  description: string;
  invitesBias: boolean;
  text: string;
}
