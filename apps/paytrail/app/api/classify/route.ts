import { classifyPayLines } from "@mt/llm";
import type { PayLine } from "@mt/schemas";
import { jsonError, plainError } from "@/lib/apiErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { lines: PayLine[], recordKey? } -> { lines: ClassifiedPayLine[] }
export async function POST(req: Request) {
  let body: { lines?: unknown; recordKey?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Send the pay lines as JSON.");
  }
  if (!Array.isArray(body.lines) || body.lines.length === 0) return jsonError(400, "No pay lines were sent.");
  if (body.lines.length > 40) return jsonError(400, "Too many pay lines. Send at most 40.");
  const lines: PayLine[] = [];
  for (const l of body.lines as Record<string, unknown>[]) {
    const amount = Number(l?.amount);
    if (typeof l?.label !== "string" || !Number.isFinite(amount)) return jsonError(400, "Each pay line needs a label and an amount.");
    lines.push({ label: l.label.slice(0, 120), amount: Math.abs(amount), side: l.side === "deduction" ? "deduction" : "payment" });
  }
  const recordKey = typeof body.recordKey === "string" && /^[a-z0-9-]{1,60}$/.test(body.recordKey) ? body.recordKey : undefined;
  try {
    const r = await classifyPayLines(lines, { recordKey });
    return Response.json({ lines: r.lines, call: { mode: r.call.mode, ms: r.call.ms, costUsd: r.call.costUsd } });
  } catch (err) {
    const e = plainError(err);
    return jsonError(e.status, e.message);
  }
}
