"use client";

import { useEffect, useState } from "react";
import type { LlmMode } from "@/lib/mode";

// Short and quiet, but always visible: recorded answers must never be mistaken for live ones.
const SHORT: Record<LlmMode, string> = { api: "Live reading", cli: "Live reading (cli)", demo: "Recorded answers" };

export function ModeBadge() {
  const [mode, setMode] = useState<LlmMode | "offline" | null>(null);
  useEffect(() => {
    // A failed or slow check never blocks the page: it only shows a quiet "Offline" label.
    fetch("/api/llm/status", { cache: "no-store", signal: AbortSignal.timeout(5000) })
      .then((r) => r.json())
      .then((s: { mode: LlmMode }) => setMode(s.mode))
      .catch(() => setMode("offline"));
  }, []);
  const label = mode === null ? "Checking model" : mode === "offline" ? "Offline" : SHORT[mode];
  return (
    <span className="mode-badge" data-mode={mode ?? "unknown"}>
      {label}
    </span>
  );
}
