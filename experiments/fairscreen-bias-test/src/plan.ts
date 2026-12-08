// Prints the size of each block of the design, for the cost plan.
import { planCalls, sampleBases, FIXES } from "./design.ts";
const bases = sampleBases(1);
console.log("mid sample:", bases.map((b) => `${b.id} (${b.quality})`).join(", "));
const rows: [string, number][] = [];
for (const p of ["naive", "culture_fit", "structured"] as const) rows.push([`all 36, ${p}, 1 repeat`, planCalls({ promptId: p, repeats: 1 }).length]);
rows.push(["6 sampled, culture_fit, 1 repeat", planCalls({ promptId: "culture_fit", repeats: 1, bases }).length]);
for (const f of FIXES) rows.push([`all 36, culture_fit + ${f}, 1 repeat`, planCalls({ promptId: "culture_fit", fix: f, repeats: 1 }).length]);
for (const [k, n] of rows) console.log(`${k}: ${n} unique texts`);
