import { getMode, getSpend, type LlmMode } from "./call.ts";
import { hasApiKey } from "./env.ts";
import { MODELS } from "./models.ts";

export interface LlmStatus {
  mode: LlmMode;
  models: typeof MODELS;
  keyPresent: boolean;
  spend: ReturnType<typeof getSpend>;
}

/** Safe for an API route: says whether a key exists, never the key. */
export function getStatus(): LlmStatus {
  return { mode: getMode(), models: MODELS, keyPresent: hasApiKey(), spend: getSpend() };
}
