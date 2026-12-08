import { TEMPLATES as EN_TEMPLATES, fill, type Sentence, type SentenceKey } from "@mt/pay-rules";
import { EN_UI, type UiKey } from "./en";
import * as bn from "./bn";
import * as ta from "./ta";
import * as my from "./my";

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
  const s = lang === "en" ? EN_UI[key] : (UI[lang][key] ?? EN_UI[key]);
  return sub(s, values);
}

// A fixed template in the chosen language, filled with numbers computed in code.
// The translation never touches a number: only the template text is translated.
export function sentenceText(lang: Lang, s: Sentence): string {
  const key = s.key as SentenceKey;
  const tpl = lang === "en" ? EN_TEMPLATES[key] : (TPL[lang][key] ?? s.template);
  return fill(s, tpl);
}
