export interface WordPart {
  text: string;
  changed: boolean;
}

export interface DiffRow {
  kind: "same" | "changed" | "added" | "removed";
  left: string | null; // line in a
  right: string | null; // line in b
  leftNo: number | null; // 0-based line index in a
  rightNo: number | null; // 0-based line index in b
  leftParts?: WordPart[]; // only for "changed"
  rightParts?: WordPart[];
}

type Op = { t: "eq" | "del" | "ins"; i: number; j: number };

// Longest common subsequence on two token arrays. Returns edit operations in order.
function lcsOps<T>(a: T[], b: T[]): Op[] {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) ops.push({ t: "eq", i: i++, j: j++ });
    else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ t: "del", i: i++, j });
    else ops.push({ t: "ins", i, j: j++ });
  }
  while (i < n) ops.push({ t: "del", i: i++, j });
  while (j < m) ops.push({ t: "ins", i, j: j++ });
  return ops;
}

export function diffWords(a: string, b: string): { left: WordPart[]; right: WordPart[] } {
  const ta = a.split(/(\s+)/).filter((s) => s !== "");
  const tb = b.split(/(\s+)/).filter((s) => s !== "");
  const left: WordPart[] = [];
  const right: WordPart[] = [];
  const push = (arr: WordPart[], text: string, changed: boolean) => {
    const last = arr[arr.length - 1];
    if (last && last.changed === changed) last.text += text;
    else arr.push({ text, changed });
  };
  for (const op of lcsOps(ta, tb)) {
    if (op.t === "eq") {
      push(left, ta[op.i], false);
      push(right, tb[op.j], false);
    } else if (op.t === "del") push(left, ta[op.i], true);
    else push(right, tb[op.j], true);
  }
  return { left, right };
}

// Line-level diff for a side-by-side viewer. Removed and added lines that sit next to each
// other are paired into "changed" rows, with word-level marks inside each pair.
export function diffLines(a: string, b: string): DiffRow[] {
  const la = a.split("\n");
  const lb = b.split("\n");
  const ops = lcsOps(la, lb);
  const rows: DiffRow[] = [];
  let k = 0;
  while (k < ops.length) {
    const op = ops[k];
    if (op.t === "eq") {
      rows.push({ kind: "same", left: la[op.i], right: lb[op.j], leftNo: op.i, rightNo: op.j });
      k++;
      continue;
    }
    const dels: number[] = [];
    const inss: number[] = [];
    while (k < ops.length && ops[k].t !== "eq") {
      if (ops[k].t === "del") dels.push(ops[k].i);
      else inss.push(ops[k].j);
      k++;
    }
    const pairs = Math.min(dels.length, inss.length);
    for (let p = 0; p < pairs; p++) {
      const w = diffWords(la[dels[p]], lb[inss[p]]);
      rows.push({
        kind: "changed",
        left: la[dels[p]],
        right: lb[inss[p]],
        leftNo: dels[p],
        rightNo: inss[p],
        leftParts: w.left,
        rightParts: w.right,
      });
    }
    for (let p = pairs; p < dels.length; p++) rows.push({ kind: "removed", left: la[dels[p]], right: null, leftNo: dels[p], rightNo: null });
    for (let p = pairs; p < inss.length; p++) rows.push({ kind: "added", left: null, right: lb[inss[p]], leftNo: null, rightNo: inss[p] });
  }
  return rows;
}

export function changedRows(rows: DiffRow[]): DiffRow[] {
  return rows.filter((r) => r.kind !== "same");
}
