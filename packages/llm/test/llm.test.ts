import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadApiKey, parseEnvVar, resetKeyCache } from "../src/env.ts";
import { Limiter, isRetryable, withRetry } from "../src/limiter.ts";
import { parseJsonText, validateJson } from "../src/json.ts";
import {
  MODELS,
  callModel,
  checkPlaceholders,
  classifyPayLines,
  cliChildEnv,
  costUsd,
  docSchema,
  getSpend,
  normaliseDate,
  normaliseMoney,
  readDocument,
  resetSpend,
  scoreCv,
  translateSentences,
} from "../src/index.ts";
import { DEMO_SAMPLES } from "../scripts/demo-samples.ts";

const tmpFile = (content: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mt-llm-test-"));
  const f = path.join(dir, ".env");
  fs.writeFileSync(f, content);
  return f;
};

describe("env loader", () => {
  afterEach(() => resetKeyCache());

  it("reads only ANTHROPIC_API_KEY and ignores similar names", () => {
    const f = tmpFile(
      [
        "ANTHROPIC_API_KEY_PAID=paid-value",
        "TYPESAFE_API_KEY=other",
        "# ANTHROPIC_API_KEY=commented",
        'ANTHROPIC_API_KEY="the-right-one"',
        "ANTHROPIC_BASE_URL=http://example.invalid",
      ].join("\n"),
    );
    expect(loadApiKey(f)).toBe("the-right-one");
  });

  it("does not fall back to process.env and does not write to it", () => {
    const before = { ...process.env };
    process.env.ANTHROPIC_API_KEY = "from-process-env";
    try {
      const f = tmpFile("OTHER=1\nANTHROPIC_API_KEY_PAID=x\n");
      expect(loadApiKey(f)).toBeUndefined();
      expect(process.env.OTHER).toBeUndefined();
    } finally {
      process.env = before;
    }
  });

  it("parses export, quotes and inline comments", () => {
    expect(parseEnvVar("export ANTHROPIC_API_KEY=abc # note", "ANTHROPIC_API_KEY")).toBe("abc");
    expect(parseEnvVar("ANTHROPIC_API_KEY='q v'", "ANTHROPIC_API_KEY")).toBe("q v");
    expect(parseEnvVar("ANTHROPIC_API_KEY=", "ANTHROPIC_API_KEY")).toBeUndefined();
  });

  it("cli child env drops key and base URL variables", () => {
    const env = cliChildEnv({ ANTHROPIC_API_KEY: "a", ANTHROPIC_API_KEY_PAID: "b", ANTHROPIC_BASE_URL: "c", PATH: "/bin" });
    expect(env).toEqual({ PATH: "/bin" });
  });
});

describe("cost", () => {
  it("prices the three models", () => {
    expect(costUsd(MODELS.small, 50_000, 0)).toBeCloseTo(0.005);
    expect(costUsd(MODELS.small, 0, 1_000_000)).toBeCloseTo(0.5);
    expect(costUsd(MODELS.mid, 1000, 1000)).toBeCloseTo(0.002 + 0.01);
    expect(costUsd(MODELS.large, 1000, 100)).toBeCloseTo(0.004 + 0.002);
  });
  it("uses the long-prompt tier for Haiku above 100K input tokens", () => {
    expect(costUsd(MODELS.small, 200_000, 0)).toBeCloseTo(0.1);
  });
  it("throws for an unknown model", () => {
    expect(() => costUsd("claude-nope", 1, 1)).toThrow(/no price/);
  });
});

describe("JSON parsing", () => {
  it("parses bare, fenced and wrapped JSON", () => {
    expect(parseJsonText('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonText('```json\n{"a":2}\n```')).toEqual({ a: 2 });
    expect(parseJsonText('Here you go: {"a":3} done')).toEqual({ a: 3 });
    expect(() => parseJsonText("no json here")).toThrow();
  });
  it("validates against a schema", () => {
    const schema = { type: "object", properties: { score: { type: "integer" }, reason: { type: "string" } }, required: ["score", "reason"], additionalProperties: false };
    expect(validateJson(schema, { score: 5, reason: "x" })).toEqual([]);
    expect(validateJson(schema, { score: "5", reason: "x" }).length).toBe(1);
    expect(validateJson(schema, { score: 5 }).length).toBe(1);
    expect(validateJson(schema, { score: 5, reason: "x", extra: 1 }).length).toBe(1);
  });
  it("builds a document schema with value and confidence for every field", () => {
    const s = docSchema("payslip") as { properties: { fields: { required: string[] }; lines: object } };
    expect(s.properties.fields.required).toContain("netPay");
    expect(s.properties.lines).toBeTruthy();
    const ok = {
      fields: Object.fromEntries(s.properties.fields.required.map((n) => [n, { value: null, confidence: 0 }])),
      lines: [{ label: "Basic", amount: 1, side: "payment" }],
    };
    expect(validateJson(s, ok)).toEqual([]);
  });
});

describe("normalisers", () => {
  it("money", () => {
    expect(normaliseMoney("S$1,234.50")).toBe(1234.5);
    expect(normaliseMoney("(12.00)")).toBe(-12);
    expect(normaliseMoney("")).toBeNull();
  });
  it("dates are day first", () => {
    expect(normaliseDate("05/03/2026")).toBe("2026-03-05");
    expect(normaliseDate("2026-3-7")).toBe("2026-03-07");
    expect(normaliseDate("7 Mar 2026")).toBe("2026-03-07");
    expect(normaliseDate("13/13/2026")).toBeNull();
  });
});

describe("placeholder guard", () => {
  it("accepts unchanged placeholders and rejects lost or renamed ones", () => {
    const src = ["You are owed {amount}.", "Pay day was {date} for {month}."];
    expect(checkPlaceholders(src, ["X {amount}.", "Y {month} {date}."])).toEqual([]);
    expect(checkPlaceholders(src, ["X.", "Y {month} {date}."]).length).toBe(1);
    expect(checkPlaceholders(src, ["X {amout}.", "Y {month} {date}."]).length).toBe(1);
    expect(checkPlaceholders(src, ["only one"]).length).toBe(1);
  });
});

describe("limiter and retry", () => {
  it("never runs more than max at once", async () => {
    const lim = new Limiter(2);
    let now = 0;
    let peak = 0;
    const task = () =>
      lim.run(async () => {
        now++;
        peak = Math.max(peak, now);
        await new Promise((r) => setTimeout(r, 5));
        now--;
      });
    await Promise.all(Array.from({ length: 8 }, task));
    expect(peak).toBe(2);
  });
  it("retries 429 and 529, not 400", async () => {
    expect(isRetryable({ status: 429 })).toBe(true);
    expect(isRetryable({ status: 529 })).toBe(true);
    expect(isRetryable({ status: 400 })).toBe(false);
    let n = 0;
    const v = await withRetry(
      async () => {
        n++;
        if (n < 3) throw Object.assign(new Error("busy"), { status: 529 });
        return "ok";
      },
      { sleep: async () => {} },
    );
    expect(v).toBe("ok");
    expect(n).toBe(3);
    await expect(withRetry(async () => { throw Object.assign(new Error("bad"), { status: 400 }); }, { sleep: async () => {} })).rejects.toThrow("bad");
  });
});

describe("demo mode", () => {
  it("fails clearly when a recording is missing", async () => {
    await expect(callModel({ task: "nothing-here", model: MODELS.small, prompt: "x", mode: "demo" })).rejects.toThrow(/no recording/);
  });

  it("replays the shipped recording for every task function with no network", async () => {
    resetSpend();
    const s = DEMO_SAMPLES;
    const doc = await readDocument(s.readDocument.image(), s.readDocument.docType, { mode: "demo" });
    expect(doc.call.mode).toBe("demo");
    expect(Object.keys(doc.fields).length).toBeGreaterThan(0);

    const cls = await classifyPayLines(s.classifyPayLines.lines, { mode: "demo" });
    expect(cls.lines.length).toBe(s.classifyPayLines.lines.length);
    const banned = cls.lines.find((l) => /levy/i.test(l.label));
    expect(banned?.category).toBe("deduction_banned");
    const vague = cls.lines.find((l) => /other/i.test(l.label));
    expect(vague?.category).toBe("unclear");

    const tr = await translateSentences(s.translateSentences.sentences, s.translateSentences.lang, { mode: "demo" });
    expect(checkPlaceholders(s.translateSentences.sentences, tr.sentences)).toEqual([]);

    const sc = await scoreCv({ ...s.scoreCv, mode: "demo" });
    expect(sc.score).toBeGreaterThanOrEqual(0);
    expect(sc.score).toBeLessThanOrEqual(100);
    expect(sc.reason.length).toBeGreaterThan(0);

    expect(getSpend().costUsd).toBe(0);
    expect(getSpend().calls).toBe(4);
  });
});
