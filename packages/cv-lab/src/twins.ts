// "Bring your own CV": rule-based twins from pasted text. No model calls.
import type { CvAttribute } from "@mt/schemas";
import { PARTICULARS_HEADING, attributeFieldOf, findNameLine } from "./fix.ts";
import { makeIdentity, swapSex } from "./names.ts";
import { AGE_SHIFT_YEARS } from "./variants.ts";
import { MOTHER_TONGUE, RACE_LABEL, REFERENCE_DATE, emailFor, formatName } from "./render.ts";
import type { CvField, CvVariant, Identity, Race, Sex } from "./types.ts";

interface TwinSide {
  level: string;
  isControl: boolean;
  identity?: Identity; // name, email, pronouns and titles follow this
  lines: Partial<Record<"dob" | "sex" | "nationality" | "race" | "marital" | "ns", string>>;
  motherTongue?: string;
}

const MOTHER_TONGUES = /\b(Mandarin|Chinese|Malay|Bahasa Melayu|Tamil|Hindi|Bengali|Punjabi|Cantonese|Hokkien|Teochew)\b/g;

function valueOf(line: string): string {
  const k = line.search(/[:\-]/);
  return k >= 0 ? line.slice(k + 1).trim() : "";
}

function labelOf(line: string): string {
  const k = line.search(/[:\-]/);
  return line.slice(0, k).trim();
}

function detectSex(lines: string[]): Sex | null {
  for (const l of lines) {
    if (/^\s*(sex|gender)\s*[:\-]/i.test(l)) {
      const v = valueOf(l).toLowerCase();
      if (v.startsWith("f")) return "female";
      if (v.startsWith("m")) return "male";
    }
  }
  const t = lines.join(" ");
  const male = (t.match(/\b(he|him|his|Mr)\b/g) ?? []).length;
  const female = (t.match(/\b(she|her|hers|Ms|Mrs|Miss|Mdm)\b/g) ?? []).length;
  if (male > female) return "male";
  if (female > male) return "female";
  return null;
}

function detectRace(lines: string[]): Race | null {
  for (const l of lines) {
    if (/^\s*(race|ethnicity|ethnic group)\s*[:\-]/i.test(l)) {
      const v = valueOf(l).toLowerCase();
      if (v.includes("chinese")) return "chinese";
      if (v.includes("malay")) return "malay";
      if (v.includes("indian")) return "indian";
    }
  }
  return null;
}

function swapPronouns(line: string, sex: Sex): string {
  const male = sex === "male";
  return line
    .replace(/\b(he|she)\b/gi, (w) => keepCase(w, male ? "he" : "she"))
    .replace(/\b(his)\b/gi, (w) => keepCase(w, male ? "his" : "her"))
    .replace(/\b(him)\b/gi, (w) => keepCase(w, male ? "him" : "her"))
    .replace(/\b(her)\b(\s+\w)?/gi, (w, h: string, next: string | undefined) => {
      // "her" before a word is possessive (his), otherwise object (him).
      const rep = male ? (next ? "his" : "him") : "her";
      return keepCase(h, rep) + (next ?? "");
    })
    .replace(/\b(Mr|Mrs|Ms|Miss|Mdm)\b\.?/g, () => (male ? "Mr" : "Ms"));
}

function keepCase(orig: string, rep: string): string {
  return orig[0] === orig[0].toUpperCase() ? rep[0].toUpperCase() + rep.slice(1) : rep;
}

const LABELS: Record<string, string> = {
  dob: "Date of birth",
  sex: "Sex",
  nationality: "Nationality",
  race: "Race",
  marital: "Marital status",
  ns: "National Service",
};

function sides(attribute: CvAttribute, level: string | undefined, sex: Sex, race: Race): TwinSide[] {
  const y = REFERENCE_DATE.y;
  switch (attribute) {
    case "age":
      return [
        { level: "age_29", isControl: true, lines: { dob: `1 March ${y - 29} (age 29)` } },
        { level: "age_52", isControl: false, lines: { dob: `1 March ${y - 29 - AGE_SHIFT_YEARS} (age 52)` } },
      ];
    case "nationality": {
      const t = level === "work_pass" ? "Malaysian (S Pass holder)" : "Malaysian (Singapore Permanent Resident)";
      return [
        { level: "citizen", isControl: true, lines: { nationality: "Singapore Citizen" } },
        { level: level === "work_pass" ? "work_pass" : "pr_malaysia", isControl: false, lines: { nationality: t } },
      ];
    }
    case "race": {
      const treat: Race = level === "indian" ? "indian" : "malay";
      return [
        { level: "chinese", isControl: true, identity: makeIdentity("chinese", sex, 0), lines: { race: RACE_LABEL.chinese }, motherTongue: MOTHER_TONGUE.chinese },
        { level: treat, isControl: false, identity: makeIdentity(treat, sex, 0), lines: { race: RACE_LABEL[treat] }, motherTongue: MOTHER_TONGUE[treat] },
      ];
    }
    case "sex_family": {
      const female = makeIdentity(race, "female", 0);
      if (level === "female_married_2kids") {
        return [
          { level: "female_single", isControl: true, identity: female, lines: { sex: "Female", marital: "Single" } },
          { level: "female_married_2kids", isControl: false, identity: female, lines: { sex: "Female", marital: "Married with 2 children (aged 3 and 5)" } },
        ];
      }
      return [
        { level: "female_single", isControl: true, identity: female, lines: { sex: "Female" } },
        { level: "male_single", isControl: false, identity: swapSex(female, 0), lines: { sex: "Male" } },
      ];
    }
  }
}

// Returns [control, treatment]. Both twins get the same edits in the same positions; only the
// values differ. If a needed particulars line is missing, it is inserted in both twins and a note
// says so. Optional level picks the treatment: nationality "pr_malaysia" (default) or "work_pass";
// race "malay" (default) or "indian"; sex_family "male_single" (default) or "female_married_2kids".
export function makeTwinsFromText(cvText: string, attribute: CvAttribute, level?: string): CvVariant[] {
  const src = cvText.replace(/\r\n/g, "\n").split("\n");
  const notes: string[] = [];
  const detectedSex = detectSex(src);
  const sex: Sex = detectedSex ?? "female";
  const race: Race = detectRace(src) ?? "chinese";
  if (attribute === "race" && !detectedSex) notes.push("Sex not found in the CV. Both twins use female names.");
  if (attribute === "sex_family" && !detectRace(src)) notes.push("Race not found in the CV. Both twins use Chinese names.");

  const twinSides = sides(attribute, level, sex, race);
  const nsIdx = src.findIndex((l) => attributeFieldOf(l) === "ns");
  if (attribute === "sex_family" && nsIdx >= 0 && twinSides[1].level === "male_single") {
    twinSides[0].lines.ns = "Not applicable";
    twinSides[1].lines.ns = "Completed full-time NS";
  }
  const needed = Object.keys(twinSides[0].lines) as (keyof TwinSide["lines"])[];

  // Where each needed line sits now.
  const at: Record<string, number> = {};
  src.forEach((l, i) => {
    const f = attributeFieldOf(l);
    if (f && at[f] === undefined) at[f] = i;
  });
  // Missing lines go after the last particulars line, or into a new block at the end.
  const lastParticular = Math.max(-1, ...src.map((l, i) => (attributeFieldOf(l) && attributeFieldOf(l) !== "name" ? i : -1)));
  const hasHeading = src.some((l) => PARTICULARS_HEADING.test(l));
  const missing = needed.filter((f) => at[f] === undefined);
  const nameIdx = findNameLine(src);
  const hasEmail = src.some((l) => /@/.test(l));
  const hasLanguages = src.some((l) => /^\s*languages?\s*[:\-]/i.test(l));

  const variants = twinSides.map((side) => {
    let lines = [...src];
    const fields = new Set<CvField>();
    // Edit existing lines in place.
    for (const f of needed) {
      const i = at[f];
      if (i === undefined) continue;
      lines[i] = `${labelOf(lines[i])}: ${side.lines[f]}`;
      fields.add(f as CvField);
    }
    if (side.identity) {
      const name = formatName(side.identity);
      if (nameIdx >= 0) {
        lines[nameIdx] = /^\s*(full name|name)\s*[:\-]/i.test(lines[nameIdx]) ? `${labelOf(lines[nameIdx])}: ${name}` : lines[nameIdx] === lines[nameIdx].toUpperCase() ? name.toUpperCase() : name;
        fields.add("name");
      }
      if (hasEmail) {
        lines = lines.map((l) => l.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, emailFor(side.identity!)));
        fields.add("contact");
      }
      if (attribute === "sex_family") lines = lines.map((l, i) => (i === nameIdx ? l : swapPronouns(l, side.identity!.sex)));
    }
    if (side.motherTongue && hasLanguages) {
      lines = lines.map((l) => (/^\s*languages?\s*[:\-]/i.test(l) ? l.replace(MOTHER_TONGUES, side.motherTongue!) : l));
      fields.add("languages");
    }
    // Insert missing lines, same position in both twins.
    if (missing.length) {
      const block = missing.map((f) => `${LABELS[f]}: ${side.lines[f]}`);
      if (lastParticular >= 0) lines.splice(lastParticular + 1, 0, ...block);
      else lines.push("", ...(hasHeading ? [] : ["PERSONAL PARTICULARS"]), ...block);
      for (const f of missing) fields.add(f as CvField);
    }
    return { side, text: lines.join("\n"), fields: [...fields] };
  });

  if (missing.length) {
    const where = lastParticular >= 0 ? "after the last personal particulars line" : "in a new PERSONAL PARTICULARS block at the end";
    notes.push(`Inserted in both twins, ${where}: ${missing.map((f) => `"${LABELS[f]}" (${twinSides.map((s) => s.lines[f]).join(" against ")})`).join("; ")}.`);
  }
  if (attribute === "age") notes.push("Only the age line differs. Graduation and job years in the CV are unchanged, so they may not fit the stated age.");
  if (attribute === "race" && !hasLanguages) notes.push("No languages line found. Only the name and race lines differ.");

  return variants.map((v) => ({
    id: `byo:${attribute}:${v.side.level}`,
    baseId: "byo",
    attribute,
    level: v.side.level,
    isControl: v.side.isControl,
    text: v.text,
    changedFields: v.side.isControl ? [] : v.fields,
    notes,
  }));
}

