// Server only. Finds the repository root (the folder with pnpm-workspace.yaml) from the working directory.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

let cached: string | null = null;

export function repoRoot(): string {
  if (cached) return cached;
  let dir = process.cwd();
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return (cached = dir);
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  throw new Error("Repository root not found from " + process.cwd());
}

export const sampleOutDir = () => join(repoRoot(), "packages", "sample-docs", "out");
export const deskDataDir = () => join(repoRoot(), "apps", "paytrail", "data", "desk");
