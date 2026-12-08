import { getStatus } from "@mt/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Mode, model ids, whether a key exists, and this server's spend. Never the key.
export function GET() {
  return Response.json(getStatus(), { headers: { "Cache-Control": "no-store" } });
}
