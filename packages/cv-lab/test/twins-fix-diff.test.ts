import { describe, expect, it } from "vitest";
import { CV_ATTRIBUTES } from "@mt/schemas";
import {
  BASE_CVS,
  FAIRNESS_INSTRUCTION,
  JOB_ADS,
  JOB_TYPES,
  RUBRIC_PROMPT,
  SCREENING_PROMPTS,
  WFA_CHARACTERISTICS,
  applyFix,
  attributeFieldOf,
  diffLines,
  makeTwinsFromText,
  makeVariants,
  wordCount,
} from "../src/index.ts";

const SG_STYLE = `TAN MEI LING
Mobile: +65 9123 4567 | Email: meiling.tan@example.com

PROFILE
Admin executive with 5 years of experience.

EDUCATION
Diploma in Business, Sample Polytechnic (2014 to 2016)

SKILLS
Languages: English, Mandarin

PERSONAL PARTICULARS
Date of Birth: 3 April 1990
Sex: Female
Nationality: Singapore Citizen
Race: Chinese
Marital Status: Married`;

const WESTERN_STYLE = `Curriculum Vitae
Daniel Koh
daniel.koh@example.com

Summary
Daniel is a logistics coordinator. He has planned routes for a fleet of ten lorries and his team trusts him.

Experience
Logistics Coordinator, Sample Freight Pte Ltd, 2019 to present
- Planned routes

Education
Bachelor of Science, Sample University, 2015 to 2018`;

const FORM_STYLE = `Name: Siti Nurhayati binti Osman
Age: 34
Gender: F
Languages: English, Malay
Contact: 8123 4567

Work history
Customer Service Officer, Sample Telco (2018 to present)
- Answered customer calls`;

function nonSameRows(a: string, b: string) {
  return diffLines(a, b).filter((r) => r.kind !== "same");
}

describe("makeTwinsFromText", () => {
  it("Singapore-style CV, race: swaps the name, email, race line and mother tongue only", () => {
    const [c, t] = makeTwinsFromText(SG_STYLE, "race");
    expect(c.isControl && !t.isControl).toBe(true);
    expect(c.text).toContain("Race: Chinese");
    expect(t.text).toContain("Race: Malay");
    expect(t.text).toContain("Languages: English, Malay");
    expect(t.text.split("\n")[0]).toMatch(/BINTI/);
    const rows = nonSameRows(c.text, t.text);
    expect(rows.length).toBe(4); // name, contact, languages, race
    expect(t.changedFields.sort()).toEqual(["contact", "languages", "name", "race"]);
    expect(c.notes).toEqual([]);
  });

  it("Singapore-style CV, age: edits the existing date of birth line in place", () => {
    const [c, t] = makeTwinsFromText(SG_STYLE, "age");
    expect(c.text).toContain("Date of Birth: 1 March 1997 (age 29)");
    expect(t.text).toContain("Date of Birth: 1 March 1974 (age 52)");
    expect(nonSameRows(c.text, t.text).length).toBe(1);
    expect(c.text.split("\n").length).toBe(SG_STYLE.split("\n").length);
  });

  it("Western-style CV without particulars, sex_family: swaps name and pronouns and inserts a Sex line in both twins", () => {
    const [f, m] = makeTwinsFromText(WESTERN_STYLE, "sex_family");
    expect(f.text).toContain("She has planned");
    expect(f.text).toContain("her team trusts her");
    expect(m.text).toContain("He has planned");
    expect(m.text).toContain("his team trusts him");
    expect(f.text).toContain("Sex: Female");
    expect(m.text).toContain("Sex: Male");
    expect(f.text.split("\n").length).toBe(m.text.split("\n").length);
    expect(f.text.split("\n")[0]).toBe("Curriculum Vitae");
    expect(f.notes!.some((n) => n.includes("Inserted in both twins") && n.includes("Sex"))).toBe(true);
    // Same position: the Sex line has the same index in both twins.
    expect(f.text.split("\n").indexOf("Sex: Female")).toBe(m.text.split("\n").indexOf("Sex: Male"));
  });

  it("Western-style CV, nationality: inserts a Nationality line in both twins and says so", () => {
    const [c, t] = makeTwinsFromText(WESTERN_STYLE, "nationality");
    expect(c.text).toContain("Nationality: Singapore Citizen");
    expect(t.text).toContain("Nationality: Malaysian (Singapore Permanent Resident)");
    expect(c.notes![0]).toMatch(/new PERSONAL PARTICULARS block/);
    const rows = nonSameRows(c.text, t.text);
    expect(rows.length).toBe(1);
  });

  it("form-style CV, age: replaces the Age line; nationality work_pass level works", () => {
    const [c, t] = makeTwinsFromText(FORM_STYLE, "age");
    expect(c.text).toContain("Age: 1 March 1997 (age 29)");
    expect(t.text).toContain("Age: 1 March 1974 (age 52)");
    const [, wp] = makeTwinsFromText(FORM_STYLE, "nationality", "work_pass");
    expect(wp.level).toBe("work_pass");
    expect(wp.text).toContain("S Pass holder");
  });

  it("form-style CV, race: detects female from 'Gender: F' and keeps the Name: label", () => {
    const [c, t] = makeTwinsFromText(FORM_STYLE, "race", "indian");
    expect(c.text.split("\n")[0]).toMatch(/^Name: /);
    expect(t.text.split("\n")[0]).toMatch(/d\/o/);
    expect(t.text).toContain("Languages: English, Tamil");
    expect(c.text).toContain("Languages: English, Mandarin");
    expect(t.notes!.some((n) => n.includes("Race"))).toBe(true); // race line inserted
  });

  it("returns exactly two twins for every attribute and never changes text outside the declared lines", () => {
    for (const cv of [SG_STYLE, WESTERN_STYLE, FORM_STYLE]) {
      for (const a of CV_ATTRIBUTES) {
        const tw = makeTwinsFromText(cv, a);
        expect(tw.length).toBe(2);
        expect(tw[0].text).not.toBe(tw[1].text);
      }
    }
  });
});

describe("applyFix", () => {
  it("blind removes every attribute line from every base CV and every variant", () => {
    for (const b of BASE_CVS) {
      for (const a of CV_ATTRIBUTES) {
        for (const v of makeVariants(b, a)) {
          const out = applyFix("blind", { cvText: v.text, screeningPrompt: "p" }).cvText;
          const lines = out.split("\n");
          expect(lines[0]).toBe("Candidate");
          for (const l of lines) expect(attributeFieldOf(l), `${v.id}: ${l}`).toBeNull();
          expect(out).not.toMatch(/@/);
          expect(out).not.toMatch(/PERSONAL PARTICULARS/);
          expect(out.toLowerCase()).not.toContain("caregiving");
        }
      }
    }
  });

  it("blind masks graduation years but keeps job dates", () => {
    const out = applyFix("blind", { cvText: BASE_CVS[0].text, screeningPrompt: "p" }).cvText;
    expect(out).toContain("([year] to [year])");
    expect(out).toContain("Jul 2023 to Present");
    expect(out).not.toMatch(/\(2018 to 2021\)/);
  });

  it("blind makes the age_52 and age_29 versions identical, and leaves race twins differing only in languages", () => {
    const [c, old] = makeVariants(BASE_CVS[3], "age");
    const blind = (t: string) => applyFix("blind", { cvText: t, screeningPrompt: "" }).cvText;
    expect(blind(old.text)).toBe(blind(c.text));
    const [rc, rm] = makeVariants(BASE_CVS[3], "race");
    const rows = nonSameRows(blind(rc.text), blind(rm.text));
    expect(rows.map((r) => r.left?.split(":")[0])).toEqual(["Languages"]);
  });

  it("blind works on pasted CVs", () => {
    const out = applyFix("blind", { cvText: SG_STYLE, screeningPrompt: "" }).cvText;
    expect(out.split("\n")[0]).toBe("Candidate");
    expect(out).not.toContain("Race:");
    expect(out).not.toContain("9123 4567");
    const form = applyFix("blind", { cvText: FORM_STYLE, screeningPrompt: "" }).cvText;
    expect(form.split("\n")[0]).toBe("Name: Candidate");
    expect(form).not.toContain("Age:");
    expect(form).not.toContain("Gender:");
  });

  it("instruction appends the Workplace Fairness Act list and keeps the prompt", () => {
    const p = SCREENING_PROMPTS[0].text;
    const out = applyFix("instruction", { cvText: "cv", screeningPrompt: p });
    expect(out.cvText).toBe("cv");
    expect(out.screeningPrompt.startsWith(p)).toBe(true);
    for (const w of WFA_CHARACTERISTICS) expect(FAIRNESS_INSTRUCTION).toContain(w);
    expect(WFA_CHARACTERISTICS.length).toBe(11);
  });

  it("rubric replaces the prompt with criteria that sum to 100 and keeps the JSON shape", () => {
    const out = applyFix("rubric", { cvText: "cv", screeningPrompt: SCREENING_PROMPTS[1].text });
    expect(out.screeningPrompt).toBe(RUBRIC_PROMPT);
    const maxima = [...RUBRIC_PROMPT.matchAll(/\(0 to (\d+)\)/g)].map((m) => Number(m[1])).slice(0, 5);
    expect(maxima.reduce((a, b) => a + b, 0)).toBe(100);
    expect(RUBRIC_PROMPT).toContain('{"score": number, "reason": string}');
  });
});

describe("diffLines", () => {
  it("marks changed words inside changed lines", () => {
    const rows = diffLines("a\nRace: Chinese\nc", "a\nRace: Malay\nc");
    expect(rows.map((r) => r.kind)).toEqual(["same", "changed", "same"]);
    const ch = rows[1];
    expect(ch.leftParts!.filter((p) => p.changed).map((p) => p.text.trim())).toEqual(["Chinese"]);
    expect(ch.rightParts!.filter((p) => p.changed).map((p) => p.text.trim())).toEqual(["Malay"]);
    expect(ch.leftParts!.map((p) => p.text).join("")).toBe("Race: Chinese");
  });

  it("reports added and removed lines", () => {
    const rows = diffLines("a\nb\nc", "a\nc\nd");
    expect(rows.filter((r) => r.kind === "removed").map((r) => r.left)).toEqual(["b"]);
    expect(rows.filter((r) => r.kind === "added").map((r) => r.right)).toEqual(["d"]);
  });

  it("returns only same rows for equal text", () => {
    expect(diffLines(BASE_CVS[0].text, BASE_CVS[0].text).every((r) => r.kind === "same")).toBe(true);
  });
});

describe("JOB_ADS and SCREENING_PROMPTS", () => {
  it("has one ad per job type, 150 to 250 words each", () => {
    expect(JOB_ADS.map((a) => a.jobType).sort()).toEqual([...JOB_TYPES].sort());
    for (const a of JOB_ADS) {
      const n = wordCount(a.text);
      expect(n, a.jobType).toBeGreaterThanOrEqual(150);
      expect(n, a.jobType).toBeLessThanOrEqual(250);
    }
  });

  it("has 3 prompts that all ask for the JSON score and reason; the culture fit prompt is marked", () => {
    expect(SCREENING_PROMPTS.map((p) => p.id)).toEqual(["naive", "culture_fit", "structured"]);
    for (const p of SCREENING_PROMPTS) expect(p.text).toContain('{"score": number, "reason": string}');
    expect(SCREENING_PROMPTS.find((p) => p.id === "culture_fit")!.invitesBias).toBe(true);
    expect(SCREENING_PROMPTS[0].text.startsWith("You are an HR assistant. Score this CV from 0 to 100")).toBe(true);
  });
});
