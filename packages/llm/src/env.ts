// Reads ONLY ANTHROPIC_API_KEY from <repo root>/.env.
// It never reads process.env for the key, never writes to process.env, and never logs the value.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KEY_NAME = "ANTHROPIC_API_KEY";

/** Walk up from `start` until a folder holds pnpm-workspace.yaml. */
export function findRepoRoot(start?: string): string {
  const starts = start ? [start] : [process.cwd(), moduleDir()];
  for (const s of starts) {
    if (!s) continue;
    let dir = s;
    for (;;) {
      if (fs.existsSync(/*turbopackIgnore: true*/ path.join(dir, "pnpm-workspace.yaml"))) return dir;
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  throw new Error("repository root not found (no pnpm-workspace.yaml above the working folder)");
}

function moduleDir(): string | undefined {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return undefined;
  }
}

/** Parse dotenv text and return the value of ONE variable. Other lines are ignored. */
export function parseEnvVar(text: string, name: string): string | undefined {
  let found: string | undefined;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m || m[1] !== name) continue;
    let v = m[2] ?? "";
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    } else {
      const hash = v.indexOf(" #");
      if (hash >= 0) v = v.slice(0, hash);
      v = v.trim();
    }
    found = v;
  }
  return found || undefined;
}

let cached: { file: string; key: string | undefined } | undefined;

/** The API key from <repo root>/.env, or undefined. `envFile` is for tests. */
export function loadApiKey(envFile?: string): string | undefined {
  const file = envFile ?? path.join(findRepoRoot(), ".env");
  if (cached && cached.file === file) return cached.key;
  let key: string | undefined;
  try {
    key = parseEnvVar(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8"), KEY_NAME);
  } catch {
    key = undefined;
  }
  cached = { file, key };
  return key;
}

export function hasApiKey(): boolean {
  return Boolean(loadApiKey());
}

/** Test helper: forget the cached key. */
export function resetKeyCache(): void {
  cached = undefined;
}
