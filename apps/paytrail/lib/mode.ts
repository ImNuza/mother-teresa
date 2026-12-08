export type LlmMode = "api" | "cli" | "demo";

export const MODE_LABELS: Record<LlmMode, string> = {
  api: "Live model (api)",
  cli: "Subscription (cli)",
  demo: "Recorded answers (demo)",
};
