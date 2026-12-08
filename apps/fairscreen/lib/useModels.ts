"use client";
import { useEffect, useState } from "react";

export interface ModelInfo {
  mode: string;
  models: { small: string; mid: string; large: string };
  prices: Record<string, { input: number; output: number }>;
  maxCalls: number;
}

export function useModels(): ModelInfo | null {
  const [info, setInfo] = useState<ModelInfo | null>(null);
  useEffect(() => {
    fetch("/api/models", { cache: "no-store" })
      .then((r) => r.json())
      .then(setInfo)
      .catch(() => setInfo(null));
  }, []);
  return info;
}
