// JSON extraction and a small JSON Schema checker (the subset that @mt/llm schemas use).

/** Parse JSON from model text. Accepts a bare object, a fenced block, or text around one object. */
export function parseJsonText(text: string): unknown {
  const t = text.trim();
  try {
    return JSON.parse(t);
  } catch {
    // continue
  }
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence?.[1]) {
    try {
      return JSON.parse(fence[1].trim());
    } catch {
      // continue
    }
  }
  const starts = [t.indexOf("{"), t.indexOf("[")].filter((i) => i >= 0);
  if (starts.length) {
    const start = Math.min(...starts);
    const close = t[start] === "{" ? "}" : "]";
    const end = t.lastIndexOf(close);
    if (end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch {
        // fall through
      }
    }
  }
  throw new JsonParseError("model answer is not valid JSON");
}

export class JsonParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JsonParseError";
  }
}

type Schema = {
  type?: string | string[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  enum?: unknown[];
  anyOf?: Schema[];
  additionalProperties?: boolean;
};

function typeOf(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

/** Returns a list of problems; empty means valid. */
export function validateJson(schema: object, value: unknown, at = "$"): string[] {
  const s = schema as Schema;
  const errs: string[] = [];
  if (s.anyOf) {
    const ok = s.anyOf.some((sub) => validateJson(sub, value, at).length === 0);
    return ok ? [] : [`${at}: matches no anyOf branch`];
  }
  if (s.type) {
    const types = Array.isArray(s.type) ? s.type : [s.type];
    const t = typeOf(value);
    const ok = types.some((x) => x === t || (x === "number" && t === "integer"));
    if (!ok) return [`${at}: expected ${types.join("|")}, got ${t}`];
  }
  if (s.enum && !s.enum.includes(value)) errs.push(`${at}: value not in enum`);
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const r of s.required ?? []) if (!(r in obj)) errs.push(`${at}.${r}: missing`);
    for (const [k, sub] of Object.entries(s.properties ?? {})) {
      if (k in obj) errs.push(...validateJson(sub, obj[k], `${at}.${k}`));
    }
    if (s.additionalProperties === false && s.properties) {
      for (const k of Object.keys(obj)) if (!(k in s.properties)) errs.push(`${at}.${k}: not allowed`);
    }
  }
  if (Array.isArray(value) && s.items) {
    value.forEach((item, i) => errs.push(...validateJson(s.items as Schema, item, `${at}[${i}]`)));
  }
  return errs;
}

/** Parse and validate; throws JsonParseError with the first problems. */
export function parseAndValidate(text: string, schema: object): unknown {
  const value = parseJsonText(text);
  const errs = validateJson(schema, value);
  if (errs.length) throw new JsonParseError(`model JSON does not match schema: ${errs.slice(0, 5).join("; ")}`);
  return value;
}
