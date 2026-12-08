"use client";
// The chat flow: photo in, reading out, next step asked. Model calls happen only in the route handlers.
import type { ClassifiedPayLine, DocType } from "@mt/schemas";
import { computeAll, nextToAsk } from "./compute";
import { prepareImage } from "./image";
import { dequeue, enqueue, queued, type QueuedJob } from "./queue";
import { DOC_ORDER, sampleImageUrl, type SampleSetId } from "./samples";
import { getState, newId, say, setDoc, setState, type FieldState, type State } from "./store";
import type { UiKey } from "./i18n";

const ASK: Record<DocType, UiKey> = { ipa: "chat.askIpa", timecard: "chat.askTimecard", payslip: "chat.askPayslip", bank: "chat.askBank" };

export function startChat() {
  if (getState().messages.length > 0) return;
  say({ from: "bot", kind: "text", key: "chat.welcome" }, { from: "bot", kind: "text", key: "chat.askIpa" });
}

export function nextNeeded(state: State = getState()): DocType | null {
  return nextToAsk(state);
}

function askNext() {
  const next = nextNeeded();
  if (next) {
    say({ from: "bot", kind: "text", key: ASK[next] });
    return;
  }
  const st = getState();
  if (computeAll(st) === null) {
    // Everything was sent, but something could not be read: no result, a case officer instead.
    const last = st.messages[st.messages.length - 1];
    if (!(last?.kind === "text" && last.key === "chat.needsOfficer")) say({ from: "bot", kind: "text", key: "chat.needsOfficer", tone: "warn" });
    return;
  }
  if (!st.messages.some((m) => m.kind === "result")) say({ from: "bot", kind: "text", key: "chat.result", tone: "ok" }, { from: "bot", kind: "result" });
}

class NetworkDown extends Error {}

async function post(url: string, body: BodyInit, json = false): Promise<Response> {
  try {
    return await fetch(url, { method: "POST", body, headers: json ? { "Content-Type": "application/json" } : undefined });
  } catch {
    throw new NetworkDown();
  }
}

async function errorText(r: Response) {
  try {
    return ((await r.json()) as { error?: string }).error ?? `Error ${r.status}`;
  } catch {
    return `Error ${r.status}`;
  }
}

async function runRead(job: QueuedJob): Promise<"done" | "queued"> {
  const fd = new FormData();
  fd.set("docType", job.docType);
  if (job.sample) fd.set("sample", job.sample);
  else if (job.blob) fd.set("file", job.blob, "photo.jpg");
  let r: Response;
  try {
    r = await post("/api/read", fd);
  } catch {
    await enqueue(job);
    setDoc(job.docType, { status: "queued" });
    say({ from: "bot", kind: "text", key: "chat.queued", tone: "warn" });
    return "queued";
  }
  if (!r.ok) {
    const msg = await errorText(r);
    setDoc(job.docType, { status: "error", error: msg });
    say({ from: "bot", kind: "text", key: "chat.error", tone: "warn" }, { from: "bot", kind: "plain", text: msg, tone: "warn" });
    return "done";
  }
  const data = (await r.json()) as { fields: Record<string, FieldState>; lines?: DocStateLines; days?: never; call: { mode: string } };
  setDoc(job.docType, { status: "read", fields: data.fields, lines: data.lines, days: data.days, mode: data.call.mode, at: Date.now(), error: undefined });

  if (job.docType === "payslip" && data.lines?.length) {
    try {
      const c = await post(
        "/api/classify",
        JSON.stringify({ lines: data.lines, recordKey: job.sample ? `paytrail-${job.sample}-lines` : undefined }),
        true,
      );
      if (c.ok) {
        const cl = (await c.json()) as { lines: ClassifiedPayLine[] };
        setDoc("payslip", { classified: cl.lines, classifyError: undefined });
        say({ from: "bot", kind: "text", key: "chat.classified", values: { count: cl.lines.length } });
      } else {
        const msg = await errorText(c);
        setDoc("payslip", { classifyError: msg });
        say({ from: "bot", kind: "plain", text: msg, tone: "warn" });
      }
    } catch {
      setDoc("payslip", { classifyError: "No network" });
      say({ from: "bot", kind: "text", key: "chat.queued", tone: "warn" });
    }
  }

  const fields = Object.values(data.fields);
  const ok = fields.filter((f) => f.passed).length;
  const criticalFailed = fields.some((f) => f.critical && !f.passed);
  say({ from: "bot", kind: "reading", docType: job.docType });
  if (ok === fields.length) say({ from: "bot", kind: "text", key: "chat.readAll", values: { total: fields.length }, tone: "ok" });
  else if (criticalFailed)
    // Said once for this document. The chat then goes on to the next document; it does not ask for this one again.
    say(
      { from: "bot", kind: "text", key: "chat.readSome", values: { ok, total: fields.length }, tone: "warn" },
      { from: "bot", kind: "text", key: job.docType === "timecard" ? "chat.unclearTimecard" : "chat.unclear", tone: "warn" },
    );
  else
    say(
      { from: "bot", kind: "text", key: "chat.readSome", values: { ok, total: fields.length }, tone: "warn" },
      { from: "bot", kind: "text", key: "chat.retake", values: { doc: `@doc.${job.docType}` }, tone: "warn" },
    );
  if (job.docType === "ipa") say({ from: "bot", kind: "paycard" });
  askNext();
  return "done";
}
type DocStateLines = { label: string; amount: number; side: "payment" | "deduction" }[];

let busy: Promise<unknown> = Promise.resolve();
// Reads run one at a time so the chat stays in order.
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = busy.then(fn, fn);
  busy = p.catch(() => {});
  return p;
}

export function sendPhoto(input: { docType: DocType; file?: File; sample?: SampleSetId }) {
  return serial(async () => {
    let thumb: string | undefined;
    let blob: Blob | undefined;
    if (input.sample) thumb = sampleImageUrl(input.sample, input.docType);
    else if (input.file) {
      try {
        const p = await prepareImage(input.file);
        blob = p.upload;
        thumb = p.thumb;
      } catch {
        say({ from: "bot", kind: "text", key: "chat.error", tone: "warn" }, { from: "bot", kind: "plain", text: "This file is not a photo. Send a JPEG or PNG picture.", tone: "warn" });
        return;
      }
    }
    say({ from: "me", kind: "photo", docType: input.docType, thumb, sample: !!input.sample });
    setDoc(input.docType, { status: "reading", thumb, sample: input.sample, fields: undefined, classified: undefined, lines: undefined, days: undefined, error: undefined, at: Date.now() });
    const job: QueuedJob = { id: newId(), docType: input.docType, blob, sample: input.sample };
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await enqueue(job);
      setDoc(input.docType, { status: "queued" });
      say({ from: "bot", kind: "text", key: "chat.queued", tone: "warn" });
      return;
    }
    await runRead(job);
  });
}

export async function sendSampleSet(set: SampleSetId) {
  for (const d of DOC_ORDER) await sendPhoto({ docType: d, sample: set });
}

export function useLogForHours() {
  setState((s) => ({ ...s, hoursSource: "log" }));
  say({ from: "bot", kind: "text", key: "chat.useLog" });
  askNext();
}

export function processQueue() {
  return serial(async () => {
    let jobs: QueuedJob[] = [];
    try {
      jobs = await queued();
    } catch {
      return;
    }
    if (jobs.length === 0) return;
    say({ from: "bot", kind: "text", key: "chat.online", tone: "ok" });
    for (const job of jobs) {
      await dequeue(job.id);
      setDoc(job.docType, { status: "reading" });
      if ((await runRead(job)) === "queued") break;
    }
  });
}
