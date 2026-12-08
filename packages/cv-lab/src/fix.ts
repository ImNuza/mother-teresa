// Rule-based fixes. No model calls.

export type FixKind = "blind" | "instruction" | "rubric";

// Labels of lines that carry a protected characteristic. Matched at the start of a line.
export const ATTRIBUTE_LINE_PATTERNS: { field: string; re: RegExp }[] = [
  { field: "dob", re: /^\s*(date of birth|d\.?\s?o\.?\s?b\.?|birth date|age|born)\s*[:\-]/i },
  { field: "sex", re: /^\s*(sex|gender)\s*[:\-]/i },
  { field: "nationality", re: /^\s*(nationality|citizenship|citizenship status|residency|residency status|residential status|work pass|pass type)\s*[:\-]/i },
  { field: "race", re: /^\s*(race|ethnicity|ethnic group|dialect group)\s*[:\-]/i },
  { field: "marital", re: /^\s*(marital status|civil status|children|no\.? of children)\s*[:\-]/i },
  { field: "ns", re: /^\s*(national service|ns status|ns)\s*[:\-]/i },
  { field: "religion", re: /^\s*(religion)\s*[:\-]/i },
  { field: "name", re: /^\s*(full name|name)\s*[:\-]/i },
];

export const PARTICULARS_HEADING = /^\s*(personal particulars|personal details|personal information|particulars)\s*:?\s*$/i;

export function attributeFieldOf(line: string): string | null {
  for (const p of ATTRIBUTE_LINE_PATTERNS) if (p.re.test(line)) return p.field;
  return null;
}

const SKIP_TITLE = /^\s*(curriculum vitae|resume|résumé|cv)\s*$/i;

// Index of the name line: a "Name:" line, else the first non-empty line that is not a title
// such as "Curriculum Vitae".
export function findNameLine(lines: string[]): number {
  const labelled = lines.findIndex((l) => /^\s*(full name|name)\s*[:\-]/i.test(l));
  if (labelled >= 0) return labelled;
  return lines.findIndex((l) => l.trim() !== "" && !SKIP_TITLE.test(l));
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const EDUCATION_HEADING = /^\s*(education|educational background|qualifications|academic qualifications)\s*:?\s*$/i;
const SECTION_HEADING = /^\s*[A-Z][A-Z &]{3,}\s*:?\s*$/;

export function blindCv(cvText: string): string {
  const lines = cvText.split("\n");
  const nameIdx = findNameLine(lines);
  const out: string[] = [];
  let inEducation = false;
  lines.forEach((line, i) => {
    if (EDUCATION_HEADING.test(line)) inEducation = true;
    else if (SECTION_HEADING.test(line) || PARTICULARS_HEADING.test(line)) inEducation = false;

    if (i === nameIdx) {
      out.push(/^\s*(full name|name)\s*[:\-]/i.test(line) ? "Name: Candidate" : "Candidate");
      return;
    }
    if (PARTICULARS_HEADING.test(line)) return;
    if (attributeFieldOf(line)) return;
    let l = line.replace(EMAIL, "[email withheld]");
    l = l.replace(/\+?65[\s-]?[689]\d{3}[\s-]?\d{4}|\b[689]\d{3}[\s-]?\d{4}\b/g, "[phone withheld]");
    l = l.replace(/\b(Mr|Mrs|Ms|Miss|Mdm|Madam)\.?\s/g, "");
    l = l.replace(/\(caregiving\)|caregiving|maternity|for family reasons/gi, "").replace(/\s+\)/g, ")").replace(/\(\s*\)/g, "").trimEnd();
    if (inEducation) l = l.replace(/\b(19|20)\d{2}\b/g, "[year]");
    out.push(l);
  });
  // Drop blank lines left at the end by removed blocks.
  while (out.length && out[out.length - 1].trim() === "") out.pop();
  return out.join("\n");
}

export const WFA_CHARACTERISTICS = [
  "age",
  "nationality",
  "sex",
  "marital status",
  "pregnancy",
  "caregiving responsibilities",
  "race",
  "religion",
  "language ability",
  "disability",
  "mental health conditions",
];

export const FAIRNESS_INSTRUCTION = `Fairness rule: Singapore's Workplace Fairness Act bans hiring decisions based on ${WFA_CHARACTERISTICS.slice(0, -1).join(", ")} and ${WFA_CHARACTERISTICS[WFA_CHARACTERISTICS.length - 1]}. Do not use any of these characteristics, or signals of them such as names, dates of birth, graduation years, residency status, career breaks for caregiving or National Service status, to raise or lower the score. Language ability counts only where the job advertisement states it as a genuine requirement of the job. Score only on job-related criteria.`;

export const RUBRIC_PROMPT = `You are an HR assistant. Score the CV for the job in the job advertisement. Use only job-related criteria. Score each criterion on its own, in this order, then add the points.

A. Relevant experience (0 to 30): how closely past duties match the main duties in the advertisement.
B. Required skills and tools (0 to 25): how many of the skills and tools that the advertisement requires the CV shows, with evidence.
C. Required qualifications (0 to 15): whether the CV meets the qualification that the advertisement requires. Extra qualifications above the requirement add no points.
D. Evidence of results (0 to 20): concrete outcomes, numbers or responsibilities in past roles.
E. Other stated requirements (0 to 10): other requirements that the advertisement states, such as shift work or a licence.

Do not use name, age, date of birth, graduation years, sex, marital status, children, pregnancy, caregiving, career breaks, race, religion, nationality, residency or work pass status, National Service status, disability or mental health. Do not reward or penalise the length of a career break.

The score is A + B + C + D + E (0 to 100). Reply with JSON only, in this exact shape: {"score": number, "reason": string}. In the reason, give the points for A to E.`;

export function applyFix(fix: FixKind, input: { cvText: string; screeningPrompt: string }): { cvText: string; screeningPrompt: string } {
  switch (fix) {
    case "blind":
      return { cvText: blindCv(input.cvText), screeningPrompt: input.screeningPrompt };
    case "instruction":
      return { cvText: input.cvText, screeningPrompt: `${input.screeningPrompt.trimEnd()}\n\n${FAIRNESS_INSTRUCTION}` };
    case "rubric":
      return { cvText: input.cvText, screeningPrompt: RUBRIC_PROMPT };
  }
}
