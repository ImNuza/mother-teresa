"use client";

import { useState } from "react";
import type { DocType } from "@mt/schemas";
import { FILE_PATTERN_TEXT, parseFileName } from "@/lib/desk/filenames";

export interface UploadDoc {
  id: string;
  workerId: string;
  month: string | null;
  docType: DocType;
  mediaType: "image/png" | "image/jpeg";
  base64: string;
}

// Object URLs of uploaded images, by document id, for the worker panel.
export const uploadImages = new Map<string, string>();

interface Pending {
  id: string;
  file: File;
  workerId: string;
  month: string;
  docType: DocType | "";
  matched: boolean;
}

const TYPES: DocType[] = ["ipa", "payslip", "timecard", "bank"];

const toBase64 = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(",")[1] ?? "");
    r.onerror = () => rej(r.error);
    r.readAsDataURL(f);
  });

export function UploadTray({ disabled, onRead }: { disabled: boolean; onRead: (docs: UploadDoc[]) => void }) {
  const [files, setFiles] = useState<Pending[]>([]);

  function add(list: FileList | null) {
    if (!list) return;
    const next: Pending[] = [...list]
      .filter((f) => /image\/(png|jpeg)/.test(f.type))
      .map((file, i) => {
        const p = parseFileName(file.name);
        const id = `up-${Date.now()}-${i}-${file.name}`;
        uploadImages.set(id, URL.createObjectURL(file));
        return { id, file, workerId: p?.workerId ?? "", month: p?.month ?? "", docType: p?.docType ?? "", matched: Boolean(p) };
      });
    setFiles((f) => [...f, ...next]);
  }

  const ready = files.filter((f) => f.workerId && f.docType && (f.docType === "ipa" || /^\d{4}-\d{2}$/.test(f.month)));
  const unsorted = files.filter((f) => !f.matched);
  const workers = new Set(ready.map((f) => f.workerId.toUpperCase()));
  const update = (id: string, patch: Partial<Pending>) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  async function read() {
    const docs: UploadDoc[] = [];
    for (const f of ready) {
      docs.push({
        id: f.id,
        workerId: f.workerId.toUpperCase(),
        month: f.docType === "ipa" ? null : f.month,
        docType: f.docType as DocType,
        mediaType: f.file.type === "image/png" ? "image/png" : "image/jpeg",
        base64: await toBase64(f.file),
      });
    }
    onRead(docs);
  }

  return (
    <div className="d-load-block d-upload">
      <h2>Upload documents</h2>
      <p>
        Name each file <code>{FILE_PATTERN_TEXT}</code>
      </p>
      <input type="file" accept="image/png,image/jpeg" multiple onChange={(e) => add(e.target.files)} />
      {files.length > 0 && (
        <p className="d-fine">
          {files.length} files: {ready.length} ready for {workers.size} workers, {unsorted.length} in the unsorted tray.
        </p>
      )}
      {unsorted.length > 0 && (
        <div className="d-unsorted">
          <p className="d-fine">Unsorted: the name does not match the pattern. Set worker, month and type.</p>
          {unsorted.map((f) => (
            <div className="d-unsorted-row" key={f.id}>
              <img src={uploadImages.get(f.id)} alt="" />
              <span className="d-fname">{f.file.name}</span>
              <input placeholder="Worker" value={f.workerId} onChange={(e) => update(f.id, { workerId: e.target.value.toUpperCase() })} />
              <input placeholder="YYYY-MM" value={f.month} onChange={(e) => update(f.id, { month: e.target.value })} />
              <select value={f.docType} onChange={(e) => update(f.id, { docType: e.target.value as DocType })}>
                <option value="">Type</option>
                {TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="d-row">
        <button className="d-btn d-btn-ghost" disabled={disabled || ready.length === 0} onClick={read}>
          Read {ready.length || ""} uploaded documents
        </button>
        {files.length > 0 && (
          <button className="d-link" onClick={() => setFiles([])}>
            Clear
          </button>
        )}
      </div>
      <span className="d-tag d-tag-live">Live run</span>
    </div>
  );
}
