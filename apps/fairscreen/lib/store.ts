"use client";
// Run history in IndexedDB, on this device only.
import type { Run } from "./types";

const DB = "fairscreen";
const STORE = "runs";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export function saveRun(run: Run): Promise<IDBValidKey> {
  return tx("readwrite", (s) => s.put({ ...run, updatedAt: new Date().toISOString() }));
}

export function getRun(id: string): Promise<Run | undefined> {
  return tx<Run | undefined>("readonly", (s) => s.get(id) as IDBRequest<Run | undefined>);
}

export async function listRuns(): Promise<Run[]> {
  const all = await tx<Run[]>("readonly", (s) => s.getAll() as IDBRequest<Run[]>);
  return all.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function deleteRun(id: string): Promise<undefined> {
  return tx("readwrite", (s) => s.delete(id) as IDBRequest<undefined>);
}
