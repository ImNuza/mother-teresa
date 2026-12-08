import { translateSentences } from "@mt/llm";
import { jsonError, plainError } from "@/lib/apiErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST { lang: "bn" | "ta" | "my", templates: string[] } -> { templates: string[] }
// Only fixed templates with {placeholders} go to the model. Numbers are filled in code afterwards,
// and @mt/llm rejects a translation that loses or changes a placeholder.
export async function POST(req: Request) {
  let body: { lang?: unknown; templates?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonError(400, "Send the sentences as JSON.");
  }
  const lang = body.lang;
  if (lang !== "bn" && lang !== "ta" && lang !== "my") return jsonError(400, "Language must be bn, ta or my.");
  if (!Array.isArray(body.templates) || body.templates.length === 0 || body.templates.length > 40)
    return jsonError(400, "Send 1 to 40 template sentences.");
  const templates = body.templates.map((s) => String(s).slice(0, 300));
  try {
    const r = await translateSentences(templates, lang);
    return Response.json({ templates: r.sentences, call: { mode: r.call.mode, ms: r.call.ms, costUsd: r.call.costUsd } });
  } catch (err) {
    const e = plainError(err);
    return jsonError(e.status, e.message);
  }
}
