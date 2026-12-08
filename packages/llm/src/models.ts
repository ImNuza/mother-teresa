// Model ids and prices from the claude-api skill (model table cached 2026-11-03).
// Prices are US$ per million tokens, Anthropic first-party API.

export const MODELS = {
  small: "claude-haiku-5-5",
  mid: "claude-sonnet-5-5",
  large: "claude-opus-5-5",
} as const;

export interface Price {
  input: number;
  output: number;
  // Haiku 5.5 has a higher tier above 100K prompt tokens.
  longInput?: number;
  longOutput?: number;
  longThreshold?: number;
}

export const PRICES: Record<string, Price> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, longInput: 0.5, longOutput: 2.5, longThreshold: 100_000 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-4-6": { input: 3, output: 15 },
  "claude-haiku-4-5": { input: 1, output: 5 },
  "claude-fable-5-2": { input: 8, output: 40 },
};

/** Cost in US$ for one call. Unknown models throw, so a typo cannot hide spend. */
export function costUsd(model: string, inputTokens: number, outputTokens: number): number {
  const p = PRICES[model];
  if (!p) throw new Error(`no price for model "${model}"; add it to PRICES in @mt/llm`);
  const long = p.longThreshold !== undefined && inputTokens > p.longThreshold;
  const inRate = long ? (p.longInput ?? p.input) : p.input;
  const outRate = long ? (p.longOutput ?? p.output) : p.output;
  return (inputTokens * inRate + outputTokens * outRate) / 1_000_000;
}
