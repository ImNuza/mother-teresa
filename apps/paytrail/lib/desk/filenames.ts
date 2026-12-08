import type { DocType } from "@mt/schemas";

export const FILE_PATTERN_TEXT = "<worker>-<YYYY-MM>-<type>.jpg, for example W007-2026-11-payslip.jpg. Types: ipa, payslip, timecard, bank. The IPA has no month: W007-ipa.jpg.";

const DOC_TYPES: DocType[] = ["ipa", "payslip", "timecard", "bank"];

export interface ParsedName {
  workerId: string;
  month: string | null;
  docType: DocType;
}

// Parses "<worker>-<YYYY-MM>-<docType>[-anything].<ext>" or "<worker>-ipa[-anything].<ext>".
// Returns null when the name does not match: the file goes to the unsorted tray.
export function parseFileName(name: string): ParsedName | null {
  const base = name.replace(/^.*[\\/]/, "").replace(/\.[a-z0-9]+$/i, "").trim();
  const withMonth = /^([A-Za-z0-9]+)[-_](\d{4})[-_](\d{2})[-_]([A-Za-z]+)(?:[-_].*)?$/.exec(base);
  if (withMonth) {
    const [, worker, y, m, t] = withMonth;
    const docType = t.toLowerCase() as DocType;
    const mm = Number(m);
    if (!DOC_TYPES.includes(docType) || mm < 1 || mm > 12) return null;
    if (docType === "ipa") return { workerId: worker.toUpperCase(), month: null, docType };
    return { workerId: worker.toUpperCase(), month: `${y}-${m}`, docType };
  }
  const ipa = /^([A-Za-z0-9]+)[-_]ipa(?:[-_].*)?$/i.exec(base);
  if (ipa) return { workerId: ipa[1].toUpperCase(), month: null, docType: "ipa" };
  return null;
}

export interface Grouped<T> {
  // workerId -> IPA files and month -> files
  workers: Map<string, { ipa: (T & { parsed: ParsedName })[]; months: Map<string, (T & { parsed: ParsedName })[]> }>;
  // Files whose name does not match: the officer assigns worker, month and type by hand.
  unsorted: T[];
}

export function groupFiles<T extends { name: string }>(files: T[]): Grouped<T> {
  const workers: Grouped<T>["workers"] = new Map();
  const unsorted: T[] = [];
  for (const f of files) {
    const parsed = parseFileName(f.name);
    if (!parsed) {
      unsorted.push(f);
      continue;
    }
    const w = workers.get(parsed.workerId) ?? { ipa: [] as (T & { parsed: ParsedName })[], months: new Map<string, (T & { parsed: ParsedName })[]>() };
    workers.set(parsed.workerId, w);
    const item: T & { parsed: ParsedName } = { ...f, parsed };
    if (parsed.docType === "ipa" || !parsed.month) w.ipa.push(item);
    else w.months.set(parsed.month, [...(w.months.get(parsed.month) ?? []), item]);
  }
  return { workers, unsorted };
}
