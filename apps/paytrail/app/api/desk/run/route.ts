import type { DocType } from "@mt/schemas";
import { getMode } from "@mt/llm";
import { RUN_MODELS, readBatch, workersCovered } from "@/lib/desk/pipeline";
import { imageFor, sampleDocItems } from "@/lib/desk/sample";
import type { RunData, RunEvent } from "@/lib/desk/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_LIVE_WORKERS = 10;
const MAX_UPLOAD_DOCS = 60;
const DOC_TYPES: DocType[] = ["ipa", "payslip", "timecard", "bank"];

interface UploadDoc {
  id: string;
  workerId: string;
  month: string | null;
  docType: DocType;
  mediaType: "image/png" | "image/jpeg";
  base64: string;
}

type Body = { source: "sample"; workers?: number } | { source: "upload"; docs: UploadDoc[] };

// Live run: real model calls now. Streams one JSON object per line (RunEvent).
export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return Response.json({ error: "Send JSON: { source: 'sample', workers } or { source: 'upload', docs }." }, { status: 400 });
  }

  let items: Parameters<typeof readBatch>[0];
  let truth: RunData["truth"];
  let workersRequested: number;
  if (body.source === "sample") {
    const n = Math.max(1, Math.min(MAX_LIVE_WORKERS, Math.floor(Number(body.workers ?? 5))));
    const s = sampleDocItems(n);
    truth = s.truth;
    workersRequested = n;
    items = s.items.map((it) => ({ ...it, load: () => { const { mediaType, base64 } = imageFor(it.id); return { mediaType, base64 }; } }));
  } else if (body.source === "upload" && Array.isArray(body.docs)) {
    const docs = body.docs.slice(0, MAX_UPLOAD_DOCS).filter((d) => DOC_TYPES.includes(d.docType) && typeof d.base64 === "string" && d.workerId);
    if (!docs.length) return Response.json({ error: "No valid documents. Each needs a worker, a type and an image." }, { status: 400 });
    workersRequested = new Set(docs.map((d) => d.workerId)).size;
    items = docs.map((d) => ({
      id: String(d.id),
      workerId: String(d.workerId).toUpperCase(),
      month: d.docType === "ipa" ? null : d.month,
      docType: d.docType,
      load: () => ({ mediaType: d.mediaType === "image/png" ? "image/png" : "image/jpeg", base64: d.base64 }),
    }));
  } else {
    return Response.json({ error: "Unknown source." }, { status: 400 });
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: RunEvent) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
        } catch {
          // client went away
        }
      };
      send({ type: "start", docsTotal: items.length, workers: workersRequested, models: RUN_MODELS });
      try {
        const out = await readBatch(items, {
          signal: req.signal,
          onDoc: (doc, done, totals) => {
            send({ type: "doc", doc });
            send({ type: "progress", docsDone: done, docsTotal: items.length, totals });
          },
        });
        const run: RunData = {
          kind: "live",
          sample: body.source === "sample",
          date: new Date().toISOString(),
          models: RUN_MODELS,
          totals: out.totals,
          workersRequested,
          workersCovered: workersCovered(out.docs),
          stoppedEarly: out.stoppedEarly,
          stopReason: out.stopReason,
          note: `Live run in ${getMode()} mode.`,
          docs: out.docs,
          truth,
        };
        send({ type: "done", run });
      } catch (e) {
        send({ type: "error", message: e instanceof Error ? e.message.slice(0, 200) : "Run failed" });
      }
      try {
        controller.close();
      } catch {
        // already closed
      }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
