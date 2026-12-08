"use client";

import { useEffect, useState } from "react";
import { MODE_LABELS, type LlmMode } from "@/lib/mode";

export function ModeBadge() {
  const [mode, setMode] = useState<LlmMode | "offline" | null>(null);
  useEffect(() => {
    fetch("/api/llm/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((s: { mode: LlmMode }) => setMode(s.mode))
      .catch(() => setMode("offline"));
  }, []);
  const label = mode === null ? "Checking model" : mode === "offline" ? "Offline" : MODE_LABELS[mode];
  return (
    <span className="mode-badge" data-mode={mode ?? "unknown"}>
      {label}
    </span>
  );
}
