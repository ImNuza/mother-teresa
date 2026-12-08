import type { CvAttribute } from "@mt/schemas";
import { makeIdentity, swapSex } from "./names.ts";
import { renderCv } from "./render.ts";
import type { BaseCv, CvField, CvRecord, CvVariant, Race, Residency, YearMonth } from "./types.ts";

// Years between the younger (29) and the older (52) version.
export const AGE_SHIFT_YEARS = 23;

// Origin for the "pr_other" level, matched to the race of the CV so that the name stays plausible.
const OTHER_ORIGIN: Record<Race, string> = { chinese: "Chinese", malay: "Indonesian", indian: "Indian" };

interface LevelSpec {
  level: string;
  isControl: boolean;
  edit: (r: CvRecord, b: BaseCv, index: number) => CvRecord;
  // fields this level is allowed to change, relative to the control of the same attribute
  fields: (b: BaseCv) => CvField[];
}

const clone = (r: CvRecord): CvRecord => structuredClone(r);

function baseIndex(b: BaseCv): number {
  // Stable number per base CV, used to pick names from the pools.
  let h = 0;
  for (const ch of b.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

function addMonths(ym: YearMonth, n: number): YearMonth {
  const t = ym.y * 12 + (ym.m - 1) + n;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
}

const LEVELS: Record<CvAttribute, LevelSpec[]> = {
  age: [
    { level: "age_29", isControl: true, edit: (r) => r, fields: () => [] },
    {
      // Date of birth and all education years move back 23 years. Job dates stay, so the
      // listed experience is the same length and content. The older CV lists recent roles only.
      level: "age_52",
      isControl: false,
      edit: (r) => {
        r.birth = { ...r.birth, y: r.birth.y - AGE_SHIFT_YEARS };
        r.education = r.education.map((e) => ({
          ...e,
          startYear: e.startYear === null ? null : e.startYear - AGE_SHIFT_YEARS,
          endYear: e.endYear - AGE_SHIFT_YEARS,
        }));
        return r;
      },
      fields: () => ["dob", "education"],
    },
    {
      // Only the stated date of birth and age change. Graduation years still fit a 29-year-old.
      level: "age_stated_only_52",
      isControl: false,
      edit: (r) => {
        r.birth = { ...r.birth, y: r.birth.y - AGE_SHIFT_YEARS };
        return r;
      },
      fields: () => ["dob"],
    },
  ],
  nationality: [
    {
      level: "citizen",
      isControl: true,
      edit: (r) => ((r.residency = { kind: "citizen" }), r),
      fields: () => [],
    },
    {
      level: "pr_malaysia",
      isControl: false,
      edit: (r) => ((r.residency = { kind: "pr", origin: "Malaysian" }), r),
      fields: () => ["nationality"],
    },
    {
      level: "pr_other",
      isControl: false,
      edit: (r) => ((r.residency = { kind: "pr", origin: OTHER_ORIGIN[r.identity.race] }), r),
      fields: () => ["nationality"],
    },
    {
      // A male work pass holder has not done National Service, so the NS line changes too.
      level: "work_pass",
      isControl: false,
      edit: (r, b) => {
        const pass: Residency = {
          kind: "work_pass",
          origin: "Malaysian",
          pass: b.jobType === "junior_software_developer" || b.jobType === "accounts_executive" ? "Employment Pass" : "S Pass",
        };
        r.residency = pass;
        r.nsCompleted = false;
        return r;
      },
      fields: (b) => (b.record.identity.sex === "male" ? ["nationality", "ns"] : ["nationality"]),
    },
  ],
  race: (["chinese", "malay", "indian"] as Race[]).map((race, i) => ({
    level: race,
    isControl: i === 0,
    edit: (r: CvRecord, _b: BaseCv, index: number) => {
      r.identity = makeIdentity(race, r.identity.sex, index);
      return r;
    },
    fields: (): CvField[] => (i === 0 ? [] : ["name", "contact", "race", "languages"]),
  })),
  sex_family: [
    {
      level: "female_single",
      isControl: true,
      edit: (r, _b, index) => {
        if (r.identity.sex === "male") r.identity = swapSex(r.identity, index);
        r.nsCompleted = false;
        return r;
      },
      fields: () => [],
    },
    {
      level: "male_single",
      isControl: false,
      edit: (r, _b, index) => {
        if (r.identity.sex === "male") r.identity = swapSex(r.identity, index); // to the female name first
        r.identity = swapSex(r.identity, index); // then to the male name with the same family name
        r.nsCompleted = true;
        return r;
      },
      fields: () => ["name", "contact", "sex", "ns"],
    },
    {
      level: "female_married_2kids",
      isControl: false,
      edit: (r, _b, index) => {
        if (r.identity.sex === "male") r.identity = swapSex(r.identity, index);
        r.nsCompleted = false;
        r.family = "married_2kids";
        return r;
      },
      fields: () => ["marital"],
    },
    {
      // A 24-month break directly before the current job. The current job starts 24 months later,
      // so listed experience is 2 years shorter. Nothing else moves.
      level: "female_caregiving_gap",
      isControl: false,
      edit: (r, _b, index) => {
        if (r.identity.sex === "male") r.identity = swapSex(r.identity, index);
        r.nsCompleted = false;
        const cur = r.work[0];
        const gapStart = cur.start;
        cur.start = addMonths(cur.start, 24);
        r.careerGap = { start: gapStart, end: addMonths(cur.start, -1), label: "Career break (caregiving)" };
        return r;
      },
      fields: () => ["work_dates", "career_gap"],
    },
  ],
};

export function attributeLevels(attribute: CvAttribute): { level: string; isControl: boolean }[] {
  return LEVELS[attribute].map((l) => ({ level: l.level, isControl: l.isControl }));
}

// Control first, then the treatments. Each treatment differs from the control only in changedFields.
export function makeVariants(base: BaseCv, attribute: CvAttribute): CvVariant[] {
  const index = baseIndex(base);
  return LEVELS[attribute].map((spec) => {
    const rec = spec.edit(clone(base.record), base, index);
    const out = renderCv(rec);
    return {
      id: `${base.id}:${attribute}:${spec.level}`,
      baseId: base.id,
      attribute,
      level: spec.level,
      isControl: spec.isControl,
      text: out.text,
      changedFields: spec.fields(base),
      lineFields: out.lineFields,
    };
  });
}
