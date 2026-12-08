// Money and date helpers. Dates are "YYYY-MM-DD" strings, handled in UTC so that time zones cannot shift a day.

export const round2 = (x: number): number => Math.round((x + Math.sign(x) * Number.EPSILON) * 100) / 100;

export const money = (x: number): string => {
  const v = round2(x);
  const sign = v < 0 ? "-" : "";
  const abs = Math.abs(v)
    .toFixed(2)
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${sign}S$${abs}`;
};

// Rate with 4 decimals, for formula text only.
export const rate4 = (x: number): string => `S$${x.toFixed(4)}`;

export const num = (x: number): string => (Number.isInteger(x) ? String(x) : String(Math.round(x * 100) / 100));

const DAY_MS = 86_400_000;

export const parseDate = (s: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`Bad date "${s}". Use YYYY-MM-DD.`);
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
};

export const formatDate = (t: number): string => new Date(t).toISOString().slice(0, 10);

export const addDays = (s: string, n: number): string => formatDate(parseDate(s) + n * DAY_MS);

// Calendar months; the day is clamped to the last day of the target month (31 Aug + 6 months = 28 or 29 Feb).
export const addMonths = (s: string, n: number): string => {
  const t = new Date(parseDate(s));
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth() + n;
  const d = t.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return formatDate(Date.UTC(y, m, Math.min(d, last)));
};

// b - a in whole days.
export const daysBetween = (a: string, b: string): number => Math.round((parseDate(b) - parseDate(a)) / DAY_MS);

// Monday of the ISO week of the date, as a key.
export const weekKey = (s: string): string => {
  const t = parseDate(s);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday = 0
  return formatDate(t - dow * DAY_MS);
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export const monthName = (s: string): string => {
  const t = new Date(parseDate(s));
  return `${MONTHS[t.getUTCMonth()]} ${t.getUTCFullYear()}`;
};

export const parseTime = (s: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) throw new Error(`Bad time "${s}". Use HH:MM.`);
  return Number(m[1]) * 60 + Number(m[2]);
};
