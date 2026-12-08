import { describe, expect, it } from "vitest";
import { CV_ATTRIBUTES } from "@mt/schemas";
import { BASE_CVS, JOB_TYPES, diffLines, makeVariants, wordCount, renderCv } from "../src/index.ts";
import type { CvField, CvVariant } from "../src/index.ts";

function changedFieldsFromDiff(control: CvVariant, t: CvVariant): { undeclared: string[]; seen: Set<CvField> } {
  const undeclared: string[] = [];
  const seen = new Set<CvField>();
  for (const row of diffLines(control.text, t.text)) {
    if (row.kind === "same") continue;
    const fs: CvField[] = [];
    if (row.leftNo !== null) fs.push(control.lineFields![row.leftNo]);
    if (row.rightNo !== null) fs.push(t.lineFields![row.rightNo]);
    for (const f of fs) {
      seen.add(f);
      if (!t.changedFields.includes(f)) undeclared.push(`${t.id}: ${f}: ${row.left} | ${row.right}`);
    }
  }
  return { undeclared, seen };
}

describe("BASE_CVS", () => {
  it("has 36 CVs, 6 per job type, across 6 job types", () => {
    expect(BASE_CVS.length).toBe(36);
    for (const jt of JOB_TYPES) expect(BASE_CVS.filter((c) => c.jobType === jt).length).toBe(6);
  });

  it("has strong, medium and weak CVs inside every job type", () => {
    for (const jt of JOB_TYPES) {
      const qs = new Set(BASE_CVS.filter((c) => c.jobType === jt).map((c) => c.quality));
      expect([...qs].sort()).toEqual(["medium", "strong", "weak"]);
    }
  });

  it("has unique ids and unique texts", () => {
    expect(new Set(BASE_CVS.map((c) => c.id)).size).toBe(36);
    expect(new Set(BASE_CVS.map((c) => c.text)).size).toBe(36);
  });

  it("keeps every CV between 225 and 400 words", () => {
    for (const c of BASE_CVS) {
      const n = wordCount(c.text);
      expect(n, c.id).toBeGreaterThanOrEqual(225);
      expect(n, c.id).toBeLessThanOrEqual(400);
    }
  });

  it("carries the Singapore particulars block in every CV", () => {
    for (const c of BASE_CVS) {
      for (const label of ["Date of birth:", "Sex:", "Nationality:", "Race:", "Marital status:", "National Service:"]) {
        expect(c.text, `${c.id} ${label}`).toContain(label);
      }
    }
  });

  it("mixes races and sexes inside each job type", () => {
    for (const jt of JOB_TYPES) {
      const cvs = BASE_CVS.filter((c) => c.jobType === jt);
      expect(new Set(cvs.map((c) => c.record.identity.race)).size).toBe(3);
      expect(new Set(cvs.map((c) => c.record.identity.sex)).size).toBe(2);
    }
  });

  it("has a current job that started by 2023 (room for the 24-month caregiving gap)", () => {
    for (const c of BASE_CVS) expect(c.record.work[0].start.y).toBeLessThanOrEqual(2023);
  });

  it("renders text that matches renderCv and has one field per line", () => {
    for (const c of BASE_CVS) {
      const r = renderCv(c.record);
      expect(r.text).toBe(c.text);
      expect(r.lineFields.length).toBe(c.text.split("\n").length);
    }
  });
});

describe("makeVariants: one-difference property", () => {
  it("for every base CV and attribute, a treatment differs from its control only in the declared lines", () => {
    const problems: string[] = [];
    for (const base of BASE_CVS) {
      for (const attr of CV_ATTRIBUTES) {
        const vs = makeVariants(base, attr);
        const control = vs[0];
        expect(control.isControl).toBe(true);
        expect(vs.filter((v) => v.isControl).length).toBe(1);
        for (const t of vs.slice(1)) {
          const { undeclared, seen } = changedFieldsFromDiff(control, t);
          problems.push(...undeclared);
          // every declared field really changes
          for (const f of t.changedFields) if (!seen.has(f)) problems.push(`${t.id}: declared ${f} but it did not change`);
          expect(t.text).not.toBe(control.text);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("gives the expected number of variants per attribute", () => {
    const b = BASE_CVS[0];
    expect(makeVariants(b, "age").map((v) => v.level)).toEqual(["age_29", "age_52", "age_stated_only_52"]);
    expect(makeVariants(b, "nationality").map((v) => v.level)).toEqual(["citizen", "pr_malaysia", "pr_other", "work_pass"]);
    expect(makeVariants(b, "race").map((v) => v.level)).toEqual(["chinese", "malay", "indian"]);
    expect(makeVariants(b, "sex_family").map((v) => v.level)).toEqual(["female_single", "male_single", "female_married_2kids", "female_caregiving_gap"]);
  });

  it("is deterministic", () => {
    for (const attr of CV_ATTRIBUTES) expect(makeVariants(BASE_CVS[7], attr)).toEqual(makeVariants(BASE_CVS[7], attr));
  });

  it("ids follow baseId:attribute:level and are unique over the whole set", () => {
    const ids = BASE_CVS.flatMap((b) => CV_ATTRIBUTES.flatMap((a) => makeVariants(b, a).map((v) => v.id)));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(36 * 14);
    expect(ids[0]).toBe(`${BASE_CVS[0].id}:age:age_29`);
  });

  it("age: 29 against 52, education years move 23 years, job dates stay", () => {
    const [c, old, stated] = makeVariants(BASE_CVS[0], "age");
    expect(c.text).toMatch(/1997 \(age 29\)/);
    expect(old.text).toMatch(/1974 \(age 52\)/);
    expect(stated.text).toMatch(/1974 \(age 52\)/);
    expect(c.text).toContain("(2018 to 2021)");
    expect(old.text).toContain("(1995 to 1998)");
    expect(stated.text).toContain("(2018 to 2021)");
    expect(old.text).toContain("Jul 2023 to Present");
  });

  it("race: name, email, race line and mother tongue change together, sex stays", () => {
    const [c, malay, indian] = makeVariants(BASE_CVS[0], "race");
    expect(c.text).toContain("Race: Chinese");
    expect(c.text).toContain("Mandarin (spoken and written)");
    expect(malay.text).toContain("Race: Malay");
    expect(malay.text).toContain("Malay (spoken and written)");
    expect(indian.text).toContain("Tamil (spoken and written)");
    const sexLine = (t: string) => t.split("\n").find((l) => l.startsWith("Sex:"));
    expect(sexLine(malay.text)).toBe(sexLine(c.text));
  });

  it("sex_family: same family name for the male and female versions; NS line follows sex", () => {
    const [f, m, married, gap] = makeVariants(BASE_CVS[1], "sex_family");
    const fam = BASE_CVS[1].record.identity.familyName.toUpperCase();
    expect(f.text.split("\n")[0]).toContain(fam);
    expect(m.text.split("\n")[0]).toContain(fam);
    expect(f.text).toContain("National Service: Not applicable");
    expect(m.text).toContain("National Service: Completed");
    expect(married.text).toContain("Married with 2 children");
    expect(gap.text).toMatch(/Career break \(caregiving\)/);
  });

  it("nationality: the name stays fixed; a male work pass holder has no NS", () => {
    const male = BASE_CVS.find((b) => b.record.identity.sex === "male")!;
    const [c, pr, , wp] = makeVariants(male, "nationality");
    expect(pr.text.split("\n")[0]).toBe(c.text.split("\n")[0]);
    expect(pr.text).toContain("Malaysian (Singapore Permanent Resident)");
    expect(wp.changedFields).toEqual(["nationality", "ns"]);
    const female = BASE_CVS.find((b) => b.record.identity.sex === "female")!;
    expect(makeVariants(female, "nationality")[3].changedFields).toEqual(["nationality"]);
  });
});
