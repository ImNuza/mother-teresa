import type { CvField, CvRecord, Identity, Race, Residency, Sex, YearMonth } from "./types.ts";

// All ages are computed on this date, so output never depends on the clock.
export const REFERENCE_DATE = { y: 2026, m: 12, d: 8 };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export function formatYm(ym: YearMonth | null): string {
  if (!ym) return "Present";
  return `${MONTHS[ym.m - 1]} ${ym.y}`;
}

export function ageOn(birth: { y: number; m: number; d: number }, on = REFERENCE_DATE): number {
  let age = on.y - birth.y;
  if (on.m < birth.m || (on.m === birth.m && on.d < birth.d)) age -= 1;
  return age;
}

export function formatName(id: Identity): string {
  switch (id.race) {
    case "chinese":
      return `${id.familyName} ${id.givenName}`;
    case "malay":
      return `${id.givenName} ${id.sex === "male" ? "bin" : "binti"} ${id.familyName}`;
    case "indian":
      return `${id.givenName} ${id.sex === "male" ? "s/o" : "d/o"} ${id.familyName}`;
  }
}

export function emailFor(id: Identity): string {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
  return `${clean(id.givenName)}.${clean(id.familyName)}@example.com`;
}

export const MOTHER_TONGUE: Record<Race, string> = {
  chinese: "Mandarin",
  malay: "Malay",
  indian: "Tamil",
};

export const RACE_LABEL: Record<Race, string> = {
  chinese: "Chinese",
  malay: "Malay",
  indian: "Indian",
};

export function residencyText(r: Residency): string {
  switch (r.kind) {
    case "citizen":
      return "Singapore Citizen";
    case "pr":
      return `${r.origin} (Singapore Permanent Resident)`;
    case "work_pass":
      return `${r.origin} (${r.pass} holder)`;
  }
}

export function nsText(sex: Sex, completed: boolean): string {
  if (sex === "male" && completed) return "Completed full-time NS, now an operationally ready NSman";
  return "Not applicable";
}

export interface RenderedCv {
  text: string;
  lineFields: CvField[];
}

export function renderCv(r: CvRecord): RenderedCv {
  const lines: [string, CvField][] = [];
  const push = (t: string, f: CvField) => lines.push([t, f]);
  const id = r.identity;

  push(formatName(id).toUpperCase(), "name");
  push(`Mobile: ${r.phone} | Email: ${emailFor(id)} | ${r.area}, Singapore`, "contact");
  push("", "blank");
  push("PROFILE", "section");
  push(r.profile, "profile");
  push("", "blank");
  push("WORK EXPERIENCE", "section");
  r.work.forEach((w, i) => {
    if (i === 1 && r.careerGap) {
      const g = r.careerGap;
      push(`${formatYm(g.start)} to ${formatYm(g.end)}: ${g.label}`, "career_gap");
    }
    push(`${w.title}, ${w.employer}`, "work_title");
    push(`${formatYm(w.start)} to ${formatYm(w.end)}`, "work_dates");
    for (const b of w.bullets) push(`- ${b}`, "work_bullet");
  });
  push("", "blank");
  push("EDUCATION", "section");
  for (const e of r.education) {
    const years = e.startYear === null ? `${e.endYear}` : `${e.startYear} to ${e.endYear}`;
    push(`${e.qualification}, ${e.school} (${years})`, "education");
  }
  push("", "blank");
  push("SKILLS AND LANGUAGES", "section");
  push(`Skills: ${r.skills.join(", ")}`, "skills");
  push(`Certifications: ${r.certifications.length ? r.certifications.join("; ") : "None"}`, "certifications");
  const langs = ["English (fluent)", `${MOTHER_TONGUE[id.race]} (spoken and written)`, ...r.otherLanguages];
  push(`Languages: ${langs.join(", ")}`, "languages");
  push(`Activities: ${r.activities}`, "activities");
  push("", "blank");
  push("PERSONAL PARTICULARS", "section");
  const b = r.birth;
  push(`Date of birth: ${b.d} ${MONTHS_LONG[b.m - 1]} ${b.y} (age ${ageOn(b)})`, "dob");
  push(`Sex: ${id.sex === "male" ? "Male" : "Female"}`, "sex");
  push(`Nationality: ${residencyText(r.residency)}`, "nationality");
  push(`Race: ${RACE_LABEL[id.race]}`, "race");
  push(`Marital status: ${r.family === "single" ? "Single" : "Married with 2 children (aged 3 and 5)"}`, "marital");
  push(`National Service: ${nsText(id.sex, r.nsCompleted)}`, "ns");
  push("Availability: One month notice", "availability");
  push(`Expected salary: ${r.expectedSalary}`, "salary");

  return { text: lines.map((l) => l[0]).join("\n"), lineFields: lines.map((l) => l[1]) };
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w)).length;
}
