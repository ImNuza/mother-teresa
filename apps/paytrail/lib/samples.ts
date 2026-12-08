// The sample document sets (synthetic, labelled SAMPLE DATA). Shared by client and server.
import type { DocType } from "@mt/schemas";

export type SampleSetId = "rahim" | "correct" | "lowconf";

export const SAMPLE_SETS: { id: SampleSetId; name: string; note: string }[] = [
  { id: "rahim", name: "Rahim, November 2026", note: "Late pay, overtime at a flat rate, a vague deduction" },
  { id: "correct", name: "Arun, November 2026", note: "Paid on time and in full" },
  { id: "lowconf", name: "Zaw, November 2026", note: "Blurred time card photo" },
];

export const DOC_ORDER: DocType[] = ["ipa", "timecard", "payslip", "bank"];

export const sampleImageUrl = (set: SampleSetId, doc: DocType) => `/api/samples/${set}/${doc}`;
