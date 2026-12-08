// Which month the Hours calendar shows. Pure: no network, no storage.
// The payday calculation does NOT use this. It uses workMonth (the month of the documents).
import { workMonth } from "./compute";
import type { State } from "./store";

const MONTH = /^\d{4}-\d{2}$/;

/** "2026-11" + 1 -> "2026-12"; "2026-01" - 1 -> "2025-12". */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const i = y! * 12 + (m! - 1) + delta;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
}

/** The month the calendar shows: the one the worker chose (or last logged into), else the month of the documents. */
export function calendarMonth(s: State): string {
  return s.calMonth && MONTH.test(s.calMonth) ? s.calMonth : workMonth(s);
}

/** The state after a quick log: the entry is saved and the calendar moves to the month of the logged day. */
export function withQuickLog(s: State, date: string, entry: NonNullable<State["log"][string]>): State {
  return { ...s, log: { ...s.log, [date]: entry }, calMonth: date.slice(0, 7) };
}
