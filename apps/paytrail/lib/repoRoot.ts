// Server only. The repository root: the nearest folder above the working folder with pnpm-workspace.yaml.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

let cached: string | null = null;

export function repoRoot(): string {
  if (cached) return cached;
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return (cached = dir);
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return (cached = join(process.cwd(), "..", ".."));
}
