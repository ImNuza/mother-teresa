"use client";
// The worker's record. It lives only on this device (localStorage). Nothing here goes to a server store.
import { useSyncExternalStore } from "react";
import type { ClassifiedPayLine, DocType, FieldValue, PayLine, TimecardDay } from "@mt/schemas";
import type { Lang, UiKey } from "./i18n";
import type { SampleSetId } from "./samples";

export interface FieldState {
  value: FieldValue;
  confidence: number;
  passed: boolean;
  label: string;
  kind: string;
  critical: boolean;
  corrected?: boolean;
}

export interface DocState {
  docType: DocType;
  status: "reading" | "queued" | "read" | "error";
  thumb?: string;
  fields?: Record<string, FieldState>;
  lines?: PayLine[];
  days?: TimecardDay[];
  classified?: ClassifiedPayLine[];
  classifyError?: string;
  error?: string;
  sample?: SampleSetId;
  mode?: string;
  at: number;
}

export type DayKind = "work" | "rest_day" | "off";
export interface DayLog {
  type: DayKind;
  start?: string;
  end?: string;
}

export type Msg =
  | { id: string; from: "bot"; kind: "text"; key: UiKey; values?: Record<string, string | number>; tone?: "warn" | "ok" }
  | { id: string; from: "bot"; kind: "plain"; text: string; tone?: "warn" }
  | { id: string; from: "bot"; kind: "reading"; docType: DocType }
  | { id: string; from: "bot"; kind: "paycard" }
  | { id: string; from: "bot"; kind: "result" }
  | { id: string; from: "me"; kind: "photo"; docType: DocType; thumb?: string; sample?: boolean };

export interface State {
  lang: Lang;
  docs: Partial<Record<DocType, DocState>>;
  log: Record<string, DayLog>; // key "YYYY-MM-DD"
  hoursSource: "card" | "log";
  stillEmployed: boolean;
  messages: Msg[];
  calMonth?: string; // "YYYY-MM": the month the Hours calendar shows. Not used for the payday calculation.
}

const KEY = "paytrail.record.v1";
const fresh = (): State => ({ lang: "en", docs: {}, log: {}, hoursSource: "card", stillEmployed: true, messages: [] });

let state: State = fresh();
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...fresh(), ...(JSON.parse(raw) as Partial<State>) };
  } catch {
    state = fresh();
  }
  // A read that was cut off by a page reload is not running any more.
  for (const d of Object.values(state.docs)) if (d && d.status === "reading") d.status = "error";
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage full: drop thumbnails of uploaded photos and try again.
    const slim: State = { ...state, messages: state.messages.map((m) => (m.kind === "photo" && !m.sample ? { ...m, thumb: undefined } : m)) };
    try {
      localStorage.setItem(KEY, JSON.stringify(slim));
    } catch {}
  }
}

export function getState(): State {
  load();
  return state;
}

export function setState(fn: (s: State) => State) {
  load();
  state = fn(state);
  save();
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const serverState = fresh();
export function useStore(): State {
  return useSyncExternalStore(subscribe, getState, () => serverState);
}

let n = 0;
export const newId = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

// Messages carry keys and values, not finished text, so a language switch re-renders the whole chat.
type NewMsg = Msg extends infer M ? (M extends Msg ? Omit<M, "id"> : never) : never;
export function say(...msgs: NewMsg[]) {
  setState((s) => ({ ...s, messages: [...s.messages, ...msgs.map((m) => ({ ...m, id: newId() }) as Msg)] }));
}

export function setDoc(docType: DocType, patch: Partial<DocState>) {
  setState((s) => {
    const prev = s.docs[docType];
    const next: DocState = { ...(prev ?? { docType, status: "reading", at: Date.now() }), ...patch, docType };
    return { ...s, docs: { ...s.docs, [docType]: next } };
  });
}

// The fix-it step: a hand correction counts as confirmed.
export function fixField(docType: DocType, name: string, value: FieldValue) {
  setState((s) => {
    const d = s.docs[docType];
    if (!d?.fields?.[name]) return s;
    const f = d.fields[name];
    return {
      ...s,
      docs: { ...s.docs, [docType]: { ...d, fields: { ...d.fields, [name]: { ...f, value, passed: true, corrected: true } } } },
    };
  });
}

export function logDay(date: string, entry: DayLog | null) {
  setState((s) => {
    const log = { ...s.log };
    if (entry) log[date] = entry;
    else delete log[date];
    return { ...s, log };
  });
}

export function resetRecord() {
  const lang = state.lang;
  setState(() => ({ ...fresh(), lang }));
}
