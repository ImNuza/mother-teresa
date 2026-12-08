import { SAMPLE_SETS, DOC_ORDER, sampleImageUrl } from "@/lib/samples";

export const runtime = "nodejs";

// GET -> the sample document sets. SAMPLE DATA: every person and firm is fictional.
export function GET() {
  return Response.json({
    sample: true,
    sets: SAMPLE_SETS.map((s) => ({ ...s, docs: DOC_ORDER.map((d) => ({ docType: d, url: sampleImageUrl(s.id, d) })) })),
  });
}
