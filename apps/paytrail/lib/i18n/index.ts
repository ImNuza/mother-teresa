import { TEMPLATES as EN_TEMPLATES, fill, type Sentence, type SentenceKey } from "@mt/pay-rules";
import { EN_UI, type UiKey } from "./en";
import * as bn from "./bn";
import * as ta from "./ta";
import * as my from "./my";
import { EXACT, EXTRA_UI, FLAGS, MONTHS, PHRASES } from "./terms";

export type Lang = "en" | "bn" | "ta" | "my";
export type { UiKey };

export const LANGS: { id: Lang; name: string; speech: string }[] = [
  { id: "en", name: "English", speech: "en" },
  { id: "bn", name: "বাংলা", speech: "bn" },
  { id: "ta", name: "தமிழ்", speech: "ta" },
  { id: "my", name: "မြန်မာ", speech: "my" },
];

const UI: Record<Exclude<Lang, "en">, Partial<Record<UiKey, string>>> = { bn: bn.UI, ta: ta.UI, my: my.UI };
const TPL: Record<Exclude<Lang, "en">, Partial<Record<SentenceKey, string>>> = { bn: bn.TEMPLATES, ta: ta.TEMPLATES, my: my.TEMPLATES };

const sub = (s: string, values?: Record<string, string | number>) =>
  values ? s.replace(/\{(\w+)\}/g, (m, k: string) => (values[k] === undefined ? m : String(values[k]))) : s;

export function t(lang: Lang, key: UiKey, values?: Record<string, string | number>): string {
  const s = lang === "en" ? EN_UI[key] : (UI[lang][key] ?? EXTRA_UI[lang][key] ?? EN_UI[key]);
  return sub(s, values);
}

// A fixed template in the chosen language, filled with numbers computed in code.
// The translation never touches a number: only the template text is translated.
export function sentenceText(lang: Lang, s: Sentence): string {
  const key = s.key as SentenceKey;
  const tpl = lang === "en" ? EN_TEMPLATES[key] : (TPL[lang][key] ?? s.template);
  return fill({ ...s, values: localValues(lang, s.values) }, tpl);
}

const EN_MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-12-07" -> "7 Dec 2026" (month name in the chosen language). Other text is returned as it is. */
export function fmtDate(lang: Lang, iso: string | null | undefined): string {
  if (!iso) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[lang][Number(m[2]) - 1]} ${m[1]}`;
}

/** "2026-11" or "November 2026" -> the month name in the chosen language and the year. */
export function fmtMonth(lang: Lang, s: string): string {
  const iso = /^(\d{4})-(\d{2})$/.exec(s);
  const en = /^([A-Z][a-z]+) (\d{4})$/.exec(s);
  const idx = iso ? Number(iso[2]) - 1 : en ? EN_MONTHS_LONG.indexOf(en[1]!) : -1;
  if (idx < 0) return s;
  const year = iso ? iso[1] : en![2];
  return lang === "en" ? `${EN_MONTHS_LONG[idx]} ${year}` : `${MONTHS[lang][idx]} ${year}`;
}

/** Money rates to 2 decimals for the worker screens (S$6.5734 -> S$6.57). The rule sheet keeps the exact rate. */
export const rate2 = (text: string): string =>
  text.replace(/S\$(\d[\d,]*\.\d{3,})/g, (_m, n: string) => `S$${Number(n.replace(/,/g, "")).toFixed(2)}`);

function localValues(lang: Lang, values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) out[k] = v === undefined || v === null ? v : fmtMonth(lang, fmtDate(lang, rate2(String(v))));
  return out;
}

/** Engine text (line labels, formulas, field labels) in the chosen language. English: only dates and rates change. */
export function localize(lang: Lang, text: string | undefined | null, opts: { exactRates?: boolean } = {}): string {
  if (!text) return "";
  let out = opts.exactRates ? text : rate2(text);
  out = out.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => fmtDate(lang, d));
  if (lang === "en") return out;
  const exact = EXACT[lang].get(out);
  if (exact) return exact;
  for (const [re, tr] of PHRASES[lang]) out = out.replace(re, (_m, pre: string) => `${pre}${tr}`);
  return out;
}

/** A flag from the engine in the chosen language: the sentence template when one exists, else a fixed text. */
export function flagText(lang: Lang, f: { code: string; message: string; values?: Record<string, string | number> }): string {
  if (lang === "en") return localize("en", f.message);
  const values = localValues(lang, Object.fromEntries(Object.entries(f.values ?? {}).map(([k, v]) => [k, String(v)])));
  const tpl = TPL[lang][f.code as SentenceKey] ?? FLAGS[lang][f.code];
  if (!tpl) return localize(lang, f.message);
  return sub(tpl, values);
}
