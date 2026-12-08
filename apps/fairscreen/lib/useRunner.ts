"use client";
import { useCallback, useRef, useState } from "react";
import { pendingJobs } from "./analysis";
import { saveRun } from "./store";
import type { CallResultRow, Run, StreamEvent } from "./types";

export interface LiveState {
  active: boolean;
  total: number;
  done: number;
  failed: number;
  startedAt: number;
  label: string;
  message?: string;
}

// Streams one batch of calls from /api/run into the run, and saves it to IndexedDB as it goes.
export function useRunner(run: Run | null, setRun: (updater: (r: Run | null) => Run | null) => void) {
  const [live, setLive] = useState<LiveState | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef<Run | null>(run);
  runRef.current = run;

  const start = useCallback(
    async (base: Run, conditionIds: string[], label: string) => {
      const jobs = pendingJobs(base, conditionIds);
      if (jobs.length === 0) return;
      const taskIds = new Set(jobs.map((j) => j.taskId));
      const tasks = base.tasks.filter((t) => taskIds.has(t.id));
      const condIds = new Set(tasks.map((t) => t.conditionId));
      const body = {
        conditions: base.conditions.filter((c) => condIds.has(c.id)).map((c) => ({ id: c.id, prompt: c.prompt, jobAd: c.jobAd })),
        tasks: tasks.map((t) => ({ id: t.id, conditionId: t.conditionId, model: t.model, cvText: t.cvText })),
        jobs: jobs.map((j) => [j.taskId, j.rep]),
      };
      const ac = new AbortController();
      abortRef.current = ac;
      let current: Run = { ...base, status: "running", results: base.results.filter((r) => r.score !== null || !taskIds.has(r.taskId)) };
      setRun(() => current);
      setLive({ active: true, total: jobs.length, done: 0, failed: 0, startedAt: Date.now(), label });
      let buffer: CallResultRow[] = [];
      let sinceSave = 0;
      const flush = () => {
        if (buffer.length === 0) return;
        current = { ...current, results: [...current.results, ...buffer] };
        buffer = [];
        setRun(() => current);
        if (++sinceSave >= 4) {
          sinceSave = 0;
          void saveRun(current);
        }
      };
      const timer = setInterval(flush, 400);
      let endStatus: Run["status"] = "done";
      let message: string | undefined;
      try {
        const res = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: ac.signal });
        if (!res.ok || !res.body) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(err.error ?? `The server answered ${res.status}.`);
        }
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let text = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          text += dec.decode(value, { stream: true });
          let nl: number;
          while ((nl = text.indexOf("\n")) >= 0) {
            const line = text.slice(0, nl).trim();
            text = text.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line) as StreamEvent;
            if (ev.type === "result") {
              const { type: _t, ...row } = ev;
              buffer.push(row);
              setLive((l) => (l ? { ...l, done: l.done + 1, failed: l.failed + (row.score === null ? 1 : 0) } : l));
            } else if (ev.type === "fatal") {
              endStatus = "error";
              message = ev.message;
            }
          }
        }
      } catch (e) {
        if (ac.signal.aborted) {
          endStatus = "stopped";
          message = "Stopped. The calls that finished are kept. Press Continue to make the rest.";
        } else {
          endStatus = "error";
          message = e instanceof Error ? e.message : "The run failed.";
        }
      } finally {
        clearInterval(timer);
        flush();
        current = { ...current, status: endStatus, errorMessage: endStatus === "error" ? message : undefined };
        setRun(() => current);
        await saveRun(current);
        setLive((l) => (l ? { ...l, active: false, message } : l));
        abortRef.current = null;
      }
    },
    [setRun],
  );

  const stop = useCallback(() => abortRef.current?.abort(), []);
  return { live, start, stop };
}
