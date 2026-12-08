import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DEMO_SET, OUT_DIR } from "@mt/sample-docs";
import type { DocType } from "@mt/schemas";

export const runtime = "nodejs";

const SETS = ["rahim", "correct", "lowconf"] as const;
const DOCS: DocType[] = ["ipa", "payslip", "timecard", "bank"];

// GET /api/samples/rahim/ipa -> the PNG of that sample document.
export async function GET(_req: Request, ctx: { params: Promise<{ set: string; doc: string }> }) {
  const { set, doc } = await ctx.params;
  if (!(SETS as readonly string[]).includes(set) || !DOCS.includes(doc as DocType)) return new Response("Not found", { status: 404 });
  const rel = DEMO_SET[set as (typeof SETS)[number]].files[doc as DocType];
  const buf = await readFile(join(OUT_DIR, rel));
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=86400" } });
}
