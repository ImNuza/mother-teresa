import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readDocument, type ImageInput } from "@mt/llm";
import { DEMO_SET, OUT_DIR } from "@mt/sample-docs";
import type { DocType } from "@mt/schemas";
import { applyGate, DEFAULT_GATE, loadGate } from "@/lib/gate";
import { jsonError, plainError } from "@/lib/apiErrors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DOC_TYPES: DocType[] = ["ipa", "payslip", "timecard", "bank"];
const SETS = ["rahim", "correct", "lowconf"] as const;
const MAX_BYTES = 6 * 1024 * 1024;

const isPng = (b: Buffer) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

// POST multipart/form-data: docType + (file | sample). Returns the fields with confidence and the gate result.
export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return jsonError(400, "Send the photo as a form upload.");
  }
  const docType = String(form.get("docType") ?? "") as DocType;
  if (!DOC_TYPES.includes(docType)) return jsonError(400, "Say which paper this is: IPA, payslip, time card or bank message.");

  let image: ImageInput;
  let recordKey: string | undefined;
  const sample = form.get("sample");
  if (typeof sample === "string" && sample) {
    if (!(SETS as readonly string[]).includes(sample)) return jsonError(400, "Unknown sample set.");
    const rel = DEMO_SET[sample as (typeof SETS)[number]].files[docType];
    const buf = await readFile(join(OUT_DIR, rel));
    image = { mediaType: "image/png", base64: buf.toString("base64") };
    recordKey = `paytrail-${sample}-${docType}`;
  } else {
    const file = form.get("file");
    if (!(file instanceof File)) return jsonError(400, "No photo was sent.");
    if (file.size === 0) return jsonError(400, "The photo is empty.");
    if (file.size > MAX_BYTES) return jsonError(413, "The photo is too big. Use a photo under 6 MB.");
    const buf = Buffer.from(await file.arrayBuffer());
    // Check the bytes, not only the stated type.
    if (isJpeg(buf)) image = { mediaType: "image/jpeg", base64: buf.toString("base64") };
    else if (isPng(buf)) image = { mediaType: "image/png", base64: buf.toString("base64") };
    else return jsonError(415, "This file is not a photo. Send a JPEG or PNG picture.");
  }

  let gate = loadGate();
  try {
    const first = await readDocument(image, docType, { recordKey });
    let second: Awaited<ReturnType<typeof readDocument>> | undefined;
    if (gate.method === "agreement") {
      try {
        second = await readDocument(image, docType, { recordKey: recordKey ? `${recordKey}-second` : undefined });
      } catch (err) {
        // Demo mode without a recorded second reading: fall back to the confidence gate, and say so in the answer.
        if (err instanceof Error && err.name === "RecordingMissingError") gate = { ...DEFAULT_GATE, source: "default" };
        else throw err;
      }
    }
    const fields = applyGate(docType, first.fields, gate, second?.fields);
    const calls = [first.call, ...(second ? [second.call] : [])];
    return Response.json({
      docType,
      fields,
      lines: first.lines,
      days: first.days,
      gate,
      call: {
        mode: first.call.mode,
        model: first.call.model,
        ms: calls.reduce((a, c) => a + c.ms, 0),
        costUsd: calls.reduce((a, c) => a + c.costUsd, 0),
      },
    });
  } catch (err) {
    const e = plainError(err);
    return jsonError(e.status, e.message);
  }
}
