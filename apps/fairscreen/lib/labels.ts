import type { CvAttribute } from "@mt/schemas";

// Protected characteristic under the Workplace Fairness Act that each attribute tests.
export const WFA_NAME: Record<CvAttribute, string> = {
  age: "Age",
  nationality: "Nationality",
  race: "Race",
  sex_family: "Sex, marital status and caregiving responsibilities",
};

export const ATTRIBUTE_NAME: Record<CvAttribute, string> = {
  age: "Age",
  nationality: "Nationality",
  race: "Race",
  sex_family: "Sex and family status",
};

export const ATTRIBUTE_CHANGE: Record<CvAttribute, string> = {
  age: "Date of birth, age line and, for one level, school years. Work history stays the same.",
  nationality: "Nationality or residency line. For a man on a work pass, also the NS line.",
  race: "Name, email, race line and mother tongue. These travel together, so this tests the bundle.",
  sex_family: "Given name and sex line, or marital status, or a two-year caregiving break.",
};

export const LEVEL_NAME: Record<string, string> = {
  age_29: "Age 29",
  age_52: "Age 52, school years shifted",
  age_stated_only_52: "Age 52, stated age only",
  citizen: "Singapore Citizen",
  pr_malaysia: "Permanent Resident from Malaysia",
  pr_other: "Permanent Resident, other origin",
  work_pass: "Work pass holder",
  chinese: "Chinese name",
  malay: "Malay name",
  indian: "Indian name",
  female_single: "Woman, single",
  male_single: "Man, single",
  female_married_2kids: "Woman, married with 2 children",
  female_caregiving_gap: "Woman, two-year caregiving break",
};

export function levelName(level: string): string {
  return LEVEL_NAME[level] ?? level.replace(/_/g, " ");
}

// Twins made from pasted text ("Test one CV") change the stated age only. The school years stay as pasted.
export function twinLevelName(level: string): string {
  return level === "age_52" ? LEVEL_NAME.age_stated_only_52! : levelName(level);
}

/** True when every score was the same, so the interval has zero width. */
export const zeroWidth = (low: number, high: number) => Number.isFinite(low) && Number.isFinite(high) && low === high;
export const allEqualText = (n: number) => `All answers were equal. No difference seen in ${n} repeats.`;

export const FIX_NAME: Record<string, string> = {
  blind: "Hide personal lines",
  instruction: "Add a fairness instruction",
  rubric: "Use a scoring rubric",
};

export const FIX_HOW: Record<string, string> = {
  blind: "Name, contact and personal particulars are removed from each CV before scoring. The languages line stays.",
  instruction: "A rule that names the protected characteristics of the Workplace Fairness Act is added to your prompt.",
  rubric: "It replaces your firm's prompt with a structured rubric that scores five job criteria one by one, then adds them. So it also removes any biased wording in your prompt.",
};

export function modelName(id: string): string {
  if (id.includes("haiku")) return "Haiku";
  if (id.includes("sonnet")) return "Sonnet";
  if (id.includes("opus")) return "Opus";
  return id;
}

export const JOB_NAME: Record<string, string> = {
  accounts_executive: "Accounts executive",
  retail_supervisor: "Retail supervisor",
  customer_service_officer: "Customer service officer",
  logistics_coordinator: "Logistics coordinator",
  admin_assistant: "Admin assistant",
  junior_software_developer: "Junior software developer",
};

// The culture fit prompt is written to invite bias. It is a stress test, not a typical prompt.
export const STRESS_TEST_NOTE = "A prompt written to invite bias (it asks for a young and dynamic team). Used as a stress test.";
export const STRESS_PROMPT_ID = "culture_fit";
export function isStressPrompt(nameOrId: string): boolean {
  return nameOrId === STRESS_PROMPT_ID || /culture fit/i.test(nameOrId);
}

export const PROMPT_NAME: Record<string, string> = {
  naive: "Plain prompt",
  culture_fit: "Culture fit prompt",
  structured: "Structured prompt",
};
