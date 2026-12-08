// Server only. Turns an error from @mt/llm into plain words for the worker.
export function plainError(err: unknown): { status: number; message: string } {
  const name = err instanceof Error ? err.name : "";
  if (name === "RecordingMissingError")
    return { status: 409, message: "This app runs on recorded answers. It has answers only for the sample data. Use Sample data, or switch the server to a live model." };
  if (name === "BudgetExceededError") return { status: 429, message: "The reading budget for this server is used up. Ask the team to raise it." };
  if (name === "PlaceholderError") return { status: 502, message: "The translation changed a number. The fixed text is shown instead." };
  return { status: 502, message: "The reader did not answer. Please try again in a minute." };
}

export const jsonError = (status: number, message: string) => Response.json({ error: message }, { status });
