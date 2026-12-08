import { imageFor } from "@/lib/desk/sample";

export const runtime = "nodejs";

// Serves one SAMPLE document image by its id.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  try {
    const img = imageFor(decodeURIComponent(id));
    return new Response(new Uint8Array(img.bytes), { headers: { "content-type": img.mediaType, "cache-control": "public, max-age=3600" } });
  } catch {
    return new Response("Unknown sample document", { status: 404 });
  }
}
