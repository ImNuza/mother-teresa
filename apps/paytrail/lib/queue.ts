"use client";
// Photos that wait for the network. Stored in IndexedDB on this device only.
import type { DocType } from "@mt/schemas";
import type { SampleSetId } from "./samples";

export interface QueuedJob {
  id: string;
  docType: DocType;
  blob?: Blob;
  sample?: SampleSetId;
}

const DB = "paytrail";
const STORE = "queue";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const req = fn(db.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}

export const enqueue = (job: QueuedJob) => tx("readwrite", (s) => s.put(job));
export const queued = () => tx<QueuedJob[]>("readonly", (s) => s.getAll() as IDBRequest<QueuedJob[]>);
export const dequeue = (id: string) => tx("readwrite", (s) => s.delete(id));
export const clearQueue = () => tx("readwrite", (s) => s.clear());
