import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { deskDataDir } from "@/lib/desk/paths";

export const runtime = "nodejs";

// The saved result of one real full run (scripts/desk/run-batch.ts). No model calls here.
export async function GET() {
  const file = join(deskDataDir(), "recorded-run.json");
  if (!existsSync(file)) return Response.json({ error: "No recorded run yet. Run scripts/desk/run-batch.ts." }, { status: 404 });
  return new Response(readFileSync(file), { headers: { "content-type": "application/json" } });
}
